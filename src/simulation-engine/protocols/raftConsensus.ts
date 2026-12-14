import type {
  InFlightMessage,
  RaftLogEntry,
  RaftNodeState,
  VirtualNode,
} from '../../types/simulation';
import {
  isServerDevice,
  type ProtocolDriver,
  type ProtocolHost,
} from './ProtocolDriver';

export type RaftTimerKind = 'RAFT_ELECTION_TIMEOUT' | 'RAFT_HEARTBEAT_SEND';

interface RequestVotePayload {
  term: number;
  candidateId: string;
  lastLogIndex: number;
  lastLogTerm: number;
}

interface RequestVoteResponsePayload {
  term: number;
  voteGranted: boolean;
  voterId: string;
}

interface AppendEntriesPayload {
  term: number;
  leaderId: string;
  prevLogIndex: number;
  prevLogTerm: number;
  entries: RaftLogEntry[];
  leaderCommit: number;
}

interface AppendEntriesResponsePayload {
  term: number;
  success: boolean;
  responderId: string;
  matchIndex: number;
  conflictIndex?: number;
  entriesCount: number;
}

function createInitialRaftState(electionTimeoutMs: number): RaftNodeState {
  return {
    currentTerm: 0,
    votedFor: null,
    commitIndex: 0,
    lastApplied: 0,
    electionTimeoutMs,
    votesGranted: [],
    log: [],
    nextIndex: {},
    matchIndex: {},
  };
}

/**
 * Genuine discrete-event Raft consensus driver.
 * All election timeouts, heartbeats, log replication, quorum commits, and log
 * reconciliation operate purely via EventQueue timers and SimulationEngine links.
 */
export class RaftProtocolDriver implements ProtocolDriver {
  readonly id = 'raft' as const;
  private readonly host: ProtocolHost;
  private readonly electionTimerTokens = new Map<string, number>();
  private readonly heartbeatTimerTokens = new Map<string, number>();
  private tokenCounter = 1;

  constructor(host: ProtocolHost) {
    this.host = host;
  }

  private rollElectionTimeoutMs(): number {
    const cfg = this.host.getConfig();
    const minMs = Math.max(200, cfg.raftElectionTimeoutMinMs);
    const maxMs = Math.max(minMs, cfg.raftElectionTimeoutMaxMs);
    const span = maxMs - minMs;
    return minMs + Math.floor(this.host.nextRandom() * (span + 1));
  }

  private ensureRaftState(node: VirtualNode): RaftNodeState {
    if (!node.raft) {
      node.raft = createInitialRaftState(this.rollElectionTimeoutMs());
    }
    return node.raft;
  }

  private getServerNodes(): VirtualNode[] {
    return this.host.getAllNodes().filter((n) => isServerDevice(n));
  }

  private getMajorityQuorum(): number {
    const totalServers = this.getServerNodes().length;
    return Math.floor(totalServers / 2) + 1;
  }

  private clearTimersForNode(nodeId: string): void {
    this.electionTimerTokens.delete(nodeId);
    this.heartbeatTimerTokens.delete(nodeId);
    this.host.cancelNodeTimers(nodeId, [
      'RAFT_ELECTION_TIMEOUT',
      'RAFT_HEARTBEAT_SEND',
    ]);
  }

  private scheduleElectionTimeout(node: VirtualNode, reroll = false): void {
    if (node.status !== 'online' || !isServerDevice(node)) return;
    const raft = this.ensureRaftState(node);
    if (reroll || raft.electionTimeoutMs <= 0) {
      raft.electionTimeoutMs = this.rollElectionTimeoutMs();
    }
    const token = this.tokenCounter++;
    this.electionTimerTokens.set(node.id, token);
    this.host.cancelNodeTimers(node.id, ['RAFT_ELECTION_TIMEOUT']);
    this.host.scheduleTimer(
      raft.electionTimeoutMs,
      'RAFT_ELECTION_TIMEOUT',
      node.id,
      raft.currentTerm,
      token
    );
  }

  private scheduleHeartbeatSend(node: VirtualNode): void {
    if (node.status !== 'online' || node.role !== 'leader') return;
    const raft = this.ensureRaftState(node);
    const token = this.tokenCounter++;
    this.heartbeatTimerTokens.set(node.id, token);
    this.host.cancelNodeTimers(node.id, ['RAFT_HEARTBEAT_SEND']);
    this.host.scheduleTimer(
      Math.max(50, this.host.getConfig().raftHeartbeatIntervalMs),
      'RAFT_HEARTBEAT_SEND',
      node.id,
      raft.currentTerm,
      token
    );
  }

  private stepDownToFollower(
    node: VirtualNode,
    newTerm: number,
    leaderId: string | null,
    resetVote: boolean,
    resetTimer = false
  ): void {
    const raft = this.ensureRaftState(node);
    const wasLeader = node.role === 'leader';
    const termAdvanced = newTerm > raft.currentTerm;
    if (termAdvanced) {
      raft.currentTerm = newTerm;
      node.electionEpoch = newTerm;
    }
    if (resetVote || termAdvanced) {
      raft.votedFor = null;
      raft.votesGranted = [];
    }
    node.role = 'follower';
    node.leaderId = leaderId;
    node.electionState = 'idle';

    if (wasLeader) {
      this.heartbeatTimerTokens.delete(node.id);
      this.host.cancelNodeTimers(node.id, ['RAFT_HEARTBEAT_SEND']);
      raft.nextIndex = {};
      raft.matchIndex = {};
    }

    if (resetTimer || wasLeader || !this.electionTimerTokens.has(node.id)) {
      this.scheduleElectionTimeout(node, false);
    }
  }

  private startElection(node: VirtualNode, reason: string): void {
    if (node.status !== 'online' || !isServerDevice(node)) return;
    const raft = this.ensureRaftState(node);

    raft.currentTerm += 1;
    raft.votedFor = node.id;
    raft.votesGranted = [node.id];
    raft.nextIndex = {};
    raft.matchIndex = {};

    node.role = 'candidate';
    node.leaderId = null;
    node.electionEpoch = raft.currentTerm;
    node.electionState = 'awaiting_ok';

    this.heartbeatTimerTokens.delete(node.id);
    this.host.cancelNodeTimers(node.id, ['RAFT_HEARTBEAT_SEND']);

    const servers = this.getServerNodes();
    const quorum = this.getMajorityQuorum();

    this.host.recordElectionStart(node.id);
    this.host.logEvent(
      'ELECTION_STARTED',
      'election',
      'info',
      `${node.label} started Raft election for term ${raft.currentTerm} (${reason})`,
      node.id,
      undefined,
      { term: raft.currentTerm, quorum, clusterSize: servers.length }
    );

    if (raft.votesGranted.length >= quorum) {
      this.becomeLeader(node);
      return;
    }

    const lastLogIndex = raft.log.length;
    const lastLogTerm = lastLogIndex > 0 ? raft.log[lastLogIndex - 1].term : 0;

    for (const peer of servers) {
      if (peer.id === node.id) continue;
      const payload: RequestVotePayload = {
        term: raft.currentTerm,
        candidateId: node.id,
        lastLogIndex,
        lastLogTerm,
      };
      this.host.sendMessage(
        node.id,
        peer.id,
        'REQUEST_VOTE',
        payload as unknown as Record<string, unknown>
      );
    }

    this.scheduleElectionTimeout(node, true);
  }

  private becomeLeader(node: VirtualNode): void {
    if (node.status !== 'online' || !isServerDevice(node)) return;
    const raft = this.ensureRaftState(node);

    node.role = 'leader';
    node.leaderId = node.id;
    node.electionState = 'idle';
    node.lastHeartbeatAt = this.host.getNow();

    this.electionTimerTokens.delete(node.id);
    this.host.cancelNodeTimers(node.id, ['RAFT_ELECTION_TIMEOUT']);

    const servers = this.getServerNodes();
    const quorum = this.getMajorityQuorum();
    const nextIdx = raft.log.length + 1;
    raft.nextIndex = {};
    raft.matchIndex = {};
    for (const peer of servers) {
      if (peer.id === node.id) continue;
      raft.nextIndex[peer.id] = nextIdx;
      raft.matchIndex[peer.id] = 0;
    }

    this.host.recordLeaderElected(node.id);
    this.host.logEvent(
      'LEADER_ELECTED',
      'election',
      'success',
      `${node.label} elected Raft LEADER for term ${raft.currentTerm} (${raft.votesGranted.length}/${servers.length} votes)`,
      node.id,
      undefined,
      {
        term: raft.currentTerm,
        votes: raft.votesGranted.length,
        quorum,
        clusterSize: servers.length,
        votesGrantedBy: [...raft.votesGranted],
      }
    );

    this.broadcastAppendEntries(node, true);
    this.scheduleHeartbeatSend(node);
  }

  private sendAppendEntriesToPeer(
    leader: VirtualNode,
    peerId: string,
    preferSilentHeartbeat: boolean
  ): void {
    if (leader.status !== 'online' || leader.role !== 'leader') return;
    const raft = this.ensureRaftState(leader);

    const peerNextIndex = raft.nextIndex[peerId] ?? raft.log.length + 1;
    const clampedNext = Math.max(1, Math.min(raft.log.length + 1, peerNextIndex));
    raft.nextIndex[peerId] = clampedNext;

    const prevLogIndex = clampedNext - 1;
    const prevLogTerm =
      prevLogIndex > 0 ? raft.log[prevLogIndex - 1]?.term ?? 0 : 0;
    const entries = raft.log
      .slice(prevLogIndex)
      .map((entry) => ({ ...entry }));

    const payload: AppendEntriesPayload = {
      term: raft.currentTerm,
      leaderId: leader.id,
      prevLogIndex,
      prevLogTerm,
      entries,
      leaderCommit: raft.commitIndex,
    };

    const silentLog = preferSilentHeartbeat && entries.length === 0;
    this.host.sendMessage(
      leader.id,
      peerId,
      'APPEND_ENTRIES',
      payload as unknown as Record<string, unknown>,
      { silentLog }
    );
  }

  private broadcastAppendEntries(
    leader: VirtualNode,
    preferSilentHeartbeat: boolean
  ): void {
    for (const peer of this.getServerNodes()) {
      if (peer.id === leader.id) continue;
      this.sendAppendEntriesToPeer(leader, peer.id, preferSilentHeartbeat);
    }
  }

  private advanceLeaderCommitIndex(leader: VirtualNode): void {
    const raft = this.ensureRaftState(leader);
    const peers = this.getServerNodes().filter((p) => p.id !== leader.id);
    const clusterSize = peers.length + 1;
    const quorum = Math.floor(clusterSize / 2) + 1;

    let newCommitIndex = raft.commitIndex;
    for (let n = raft.log.length; n > raft.commitIndex; n--) {
      const entry = raft.log[n - 1];
      // Raft §5.4.2: a leader only directly commits entries from its current term.
      if (!entry || entry.term !== raft.currentTerm) continue;
      let replicas = 1;
      for (const peer of peers) {
        if ((raft.matchIndex[peer.id] ?? 0) >= n) {
          replicas += 1;
        }
      }
      if (replicas >= quorum) {
        newCommitIndex = n;
        break;
      }
    }

    if (newCommitIndex > raft.commitIndex) {
      raft.commitIndex = newCommitIndex;
      raft.lastApplied = newCommitIndex;
      const committedEntry = raft.log[newCommitIndex - 1];
      this.host.logEvent(
        'ENTRY_COMMITTED',
        'election',
        'success',
        `${leader.label} committed log #${newCommitIndex} (term ${raft.currentTerm}): "${committedEntry?.command ?? ''}"`,
        leader.id,
        undefined,
        {
          commitIndex: newCommitIndex,
          term: raft.currentTerm,
          command: committedEntry?.command,
        }
      );
      // Propagate updated leaderCommit to followers cleanly
      this.broadcastAppendEntries(leader, true);
    }
  }

  // --- ProtocolDriver Lifecycle ---

  onReset(): void {
    this.electionTimerTokens.clear();
    this.heartbeatTimerTokens.clear();
    for (const node of this.host.getAllNodes()) {
      node.role = 'follower';
      node.leaderId = null;
      node.electionEpoch = 0;
      node.electionState = 'idle';
      node.lastHeartbeatAt = null;
      if (isServerDevice(node)) {
        node.raft = createInitialRaftState(this.rollElectionTimeoutMs());
      } else {
        node.raft = undefined;
      }
    }
  }

  onSimulationStart(): void {
    for (const node of this.getServerNodes()) {
      if (node.status !== 'online') continue;
      const raft = this.ensureRaftState(node);
      if (node.role === 'leader') {
        if (!this.heartbeatTimerTokens.has(node.id)) {
          this.scheduleHeartbeatSend(node);
        }
      } else if (!this.electionTimerTokens.has(node.id)) {
        raft.electionTimeoutMs = this.rollElectionTimeoutMs();
        this.scheduleElectionTimeout(node);
      }
    }
  }

  onNodeAdded(node: VirtualNode): void {
    if (!isServerDevice(node)) {
      node.raft = undefined;
      return;
    }
    node.raft = createInitialRaftState(this.rollElectionTimeoutMs());
    if (this.host.getRunStatus() === 'running' && node.status === 'online') {
      this.scheduleElectionTimeout(node);
    }
  }

  onNodeRemoved(
    removedNode: VirtualNode,
    _affectedFollowers: VirtualNode[],
    _deletedWasLeader: boolean
  ): void {
    this.clearTimersForNode(removedNode.id);
    for (const node of this.getServerNodes()) {
      if (!node.raft) continue;
      delete node.raft.nextIndex[removedNode.id];
      delete node.raft.matchIndex[removedNode.id];
      node.raft.votesGranted = node.raft.votesGranted.filter(
        (id) => id !== removedNode.id
      );
    }
  }

  onLinkConnected(
    _src: VirtualNode | undefined,
    _dst: VirtualNode | undefined
  ): void {
    // Raft leaders reconcile followers automatically via periodic AppendEntries.
  }

  onNodeCrashed(node: VirtualNode, _wasLeader: boolean): void {
    this.clearTimersForNode(node.id);
    if (node.raft) {
      node.raft.votesGranted = [];
      node.raft.nextIndex = {};
      node.raft.matchIndex = {};
    }
  }

  onNodeRestarted(node: VirtualNode): void {
    if (!isServerDevice(node)) {
      node.raft = undefined;
      return;
    }
    const raft = this.ensureRaftState(node);
    node.role = 'follower';
    node.leaderId = null;
    node.electionEpoch = raft.currentTerm;
    node.electionState = 'idle';
    raft.votesGranted = [];
    raft.nextIndex = {};
    raft.matchIndex = {};
    if (this.host.getRunStatus() === 'running') {
      this.scheduleElectionTimeout(node);
    }
  }

  onTriggerElection(nodeId?: string): void {
    const servers = this.getServerNodes().filter((n) => n.status === 'online');
    if (servers.length === 0) {
      this.host.logEvent(
        'SIMULATION_STATE',
        'system',
        'warn',
        'Cannot start Raft election: no online server nodes'
      );
      return;
    }

    let target = nodeId ? this.host.getNode(nodeId) : undefined;
    if (!target) {
      target =
        servers.find((n) => n.role === 'follower') ??
        servers.find((n) => n.role !== 'leader') ??
        servers[0];
    }
    if (!target || target.status !== 'online' || !isServerDevice(target)) {
      return;
    }
    this.startElection(target, 'manual trigger');
  }

  submitClientCommand(command: string, targetNodeId?: string): boolean {
    const cleanCmd = command.trim();
    if (!cleanCmd) return false;

    const leader = targetNodeId
      ? this.host.getNode(targetNodeId)
      : this.getServerNodes().find(
          (n) => n.status === 'online' && n.role === 'leader'
        );

    if (
      !leader ||
      leader.status !== 'online' ||
      !isServerDevice(leader) ||
      leader.role !== 'leader'
    ) {
      const hint = leader?.leaderId
        ? ` (current leader: ${this.host.getNode(leader.leaderId)?.label ?? leader.leaderId})`
        : '';
      this.host.logEvent(
        'SIMULATION_STATE',
        'system',
        'warn',
        `Rejected write "${cleanCmd}": ${leader?.label ?? 'no node'} is not Raft leader${hint}`,
        leader?.id
      );
      return false;
    }

    const raft = this.ensureRaftState(leader);
    const entry: RaftLogEntry = {
      index: raft.log.length + 1,
      term: raft.currentTerm,
      command: cleanCmd,
    };
    raft.log.push(entry);

    this.host.logEvent(
      'LOG_REPLICATED',
      'message',
      'info',
      `${leader.label} appended log #${entry.index} (term ${entry.term}): "${entry.command}"`,
      leader.id,
      undefined,
      { index: entry.index, term: entry.term, command: entry.command }
    );

    if (this.getMajorityQuorum() <= 1) {
      this.advanceLeaderCommitIndex(leader);
    } else {
      this.broadcastAppendEntries(leader, false);
    }
    return true;
  }

  onProtocolMessage(msg: InFlightMessage): void {
    const receiver = this.host.getNode(msg.destinationId);
    if (!receiver || receiver.status !== 'online' || !isServerDevice(receiver)) {
      return;
    }
    const raft = this.ensureRaftState(receiver);

    switch (msg.kind) {
      case 'REQUEST_VOTE': {
        const payload = msg.payload as unknown as RequestVotePayload;
        if (!payload || typeof payload.term !== 'number') return;

        if (payload.term > raft.currentTerm) {
          this.stepDownToFollower(receiver, payload.term, null, true);
        }

        const myLastIndex = raft.log.length;
        const myLastTerm =
          myLastIndex > 0 ? raft.log[myLastIndex - 1].term : 0;
        const candidateUpToDate =
          payload.lastLogTerm > myLastTerm ||
          (payload.lastLogTerm === myLastTerm &&
            payload.lastLogIndex >= myLastIndex);

        const canVote =
          payload.term === raft.currentTerm &&
          candidateUpToDate &&
          (raft.votedFor === null || raft.votedFor === payload.candidateId);

        if (canVote) {
          raft.votedFor = payload.candidateId;
          this.scheduleElectionTimeout(receiver);
        }

        const resp: RequestVoteResponsePayload = {
          term: raft.currentTerm,
          voteGranted: canVote,
          voterId: receiver.id,
        };
        this.host.sendMessage(
          receiver.id,
          msg.originId,
          'REQUEST_VOTE_RESPONSE',
          resp as unknown as Record<string, unknown>
        );
        break;
      }

      case 'REQUEST_VOTE_RESPONSE': {
        const payload = msg.payload as unknown as RequestVoteResponsePayload;
        if (!payload || typeof payload.term !== 'number') return;

        if (payload.term > raft.currentTerm) {
          this.stepDownToFollower(receiver, payload.term, null, true);
          return;
        }
        if (receiver.role !== 'candidate' || payload.term !== raft.currentTerm) {
          return;
        }
        if (
          payload.voteGranted &&
          !raft.votesGranted.includes(payload.voterId)
        ) {
          raft.votesGranted.push(payload.voterId);
          if (raft.votesGranted.length >= this.getMajorityQuorum()) {
            this.becomeLeader(receiver);
          }
        }
        break;
      }

      case 'APPEND_ENTRIES': {
        const payload = msg.payload as unknown as AppendEntriesPayload;
        if (!payload || typeof payload.term !== 'number') return;

        const entriesCount = Array.isArray(payload.entries)
          ? payload.entries.length
          : 0;

        if (payload.term < raft.currentTerm) {
          const resp: AppendEntriesResponsePayload = {
            term: raft.currentTerm,
            success: false,
            responderId: receiver.id,
            matchIndex: 0,
            entriesCount,
          };
          this.host.sendMessage(
            receiver.id,
            msg.originId,
            'APPEND_ENTRIES_RESPONSE',
            resp as unknown as Record<string, unknown>,
            { silentLog: entriesCount === 0 }
          );
          return;
        }

        this.stepDownToFollower(
          receiver,
          payload.term,
          payload.leaderId,
          payload.term > raft.currentTerm,
          true
        );
        receiver.lastHeartbeatAt = this.host.getNow();

        // Log consistency check at prevLogIndex / prevLogTerm
        if (payload.prevLogIndex > 0) {
          const prevEntry = raft.log[payload.prevLogIndex - 1];
          if (!prevEntry || prevEntry.term !== payload.prevLogTerm) {
            const resp: AppendEntriesResponsePayload = {
              term: raft.currentTerm,
              success: false,
              responderId: receiver.id,
              matchIndex: 0,
              conflictIndex: Math.min(payload.prevLogIndex, raft.log.length + 1),
              entriesCount,
            };
            this.host.sendMessage(
              receiver.id,
              msg.originId,
              'APPEND_ENTRIES_RESPONSE',
              resp as unknown as Record<string, unknown>,
              { silentLog: false }
            );
            return;
          }
        }

        // Conflict resolution + append new entries
        const incoming = Array.isArray(payload.entries) ? payload.entries : [];
        let appendedOrReplaced = false;
        for (const entry of incoming) {
          const existing = raft.log[entry.index - 1];
          if (existing && existing.term !== entry.term) {
            raft.log = raft.log.slice(0, entry.index - 1);
            appendedOrReplaced = true;
          }
          if (raft.log.length < entry.index) {
            raft.log.push({
              index: entry.index,
              term: entry.term,
              command: entry.command,
            });
            appendedOrReplaced = true;
          }
        }

        if (appendedOrReplaced && incoming.length > 0) {
          this.host.logEvent(
            'LOG_REPLICATED',
            'message',
            'info',
            `${receiver.label} replicated log through #${raft.log.length} (term ${raft.currentTerm})`,
            receiver.id,
            payload.leaderId,
            { lastLogIndex: raft.log.length, term: raft.currentTerm }
          );
        }

        if (payload.leaderCommit > raft.commitIndex) {
          const prevCommit = raft.commitIndex;
          raft.commitIndex = Math.min(payload.leaderCommit, raft.log.length);
          raft.lastApplied = raft.commitIndex;
          if (raft.commitIndex > prevCommit) {
            this.host.logEvent(
              'ENTRY_COMMITTED',
              'election',
              'success',
              `${receiver.label} committed log through #${raft.commitIndex} (term ${raft.currentTerm})`,
              receiver.id,
              payload.leaderId,
              { commitIndex: raft.commitIndex, term: raft.currentTerm }
            );
          }
        }

        const resp: AppendEntriesResponsePayload = {
          term: raft.currentTerm,
          success: true,
          responderId: receiver.id,
          matchIndex: payload.prevLogIndex + incoming.length,
          entriesCount,
        };
        this.host.sendMessage(
          receiver.id,
          msg.originId,
          'APPEND_ENTRIES_RESPONSE',
          resp as unknown as Record<string, unknown>,
          { silentLog: entriesCount === 0 }
        );
        break;
      }

      case 'APPEND_ENTRIES_RESPONSE': {
        const payload = msg.payload as unknown as AppendEntriesResponsePayload;
        if (!payload || typeof payload.term !== 'number') return;

        if (payload.term > raft.currentTerm) {
          this.stepDownToFollower(receiver, payload.term, null, true);
          return;
        }
        if (receiver.role !== 'leader' || payload.term !== raft.currentTerm) {
          return;
        }

        const peerId = payload.responderId || msg.originId;
        if (raft.nextIndex[peerId] === undefined) {
          raft.nextIndex[peerId] = raft.log.length + 1;
        }
        if (raft.matchIndex[peerId] === undefined) {
          raft.matchIndex[peerId] = 0;
        }

        if (payload.success) {
          raft.matchIndex[peerId] = Math.max(
            raft.matchIndex[peerId],
            payload.matchIndex
          );
          raft.nextIndex[peerId] = Math.max(
            raft.nextIndex[peerId],
            payload.matchIndex + 1
          );
          this.advanceLeaderCommitIndex(receiver);
        } else {
          const curNext = raft.nextIndex[peerId];
          const conflictBound =
            typeof payload.conflictIndex === 'number' && payload.conflictIndex >= 1
              ? Math.min(curNext - 1, payload.conflictIndex)
              : curNext - 1;
          raft.nextIndex[peerId] = Math.max(1, conflictBound);
          this.sendAppendEntriesToPeer(receiver, peerId, false);
        }
        break;
      }

      default:
        break;
    }
  }

  onTimer(
    timerKind: string,
    nodeId: string,
    epochOrTerm: number,
    token?: number
  ): void {
    const node = this.host.getNode(nodeId);
    if (!node || node.status !== 'online' || !isServerDevice(node)) return;
    const raft = this.ensureRaftState(node);

    if (timerKind === 'RAFT_ELECTION_TIMEOUT') {
      const expectedToken = this.electionTimerTokens.get(nodeId);
      if (token !== expectedToken) return;
      this.electionTimerTokens.delete(nodeId);
      if (node.role === 'leader') return;

      const reason =
        node.role === 'candidate'
          ? 'split vote / quorum timed out'
          : 'election timeout elapsed';
      this.host.logEvent(
        'LEADER_TIMEOUT',
        'election',
        'warn',
        `${node.label} election timeout elapsed (term ${raft.currentTerm})`,
        node.id
      );
      this.startElection(node, reason);
      return;
    }

    if (timerKind === 'RAFT_HEARTBEAT_SEND') {
      const expectedToken = this.heartbeatTimerTokens.get(nodeId);
      if (token !== undefined && token !== expectedToken) return;
      if (node.role !== 'leader' || raft.currentTerm !== epochOrTerm) return;

      this.broadcastAppendEntries(node, true);
      this.scheduleHeartbeatSend(node);
    }
  }
}
