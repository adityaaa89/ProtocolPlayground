import type {
  EventCategory,
  EventSeverity,
  InFlightMessage,
  MessageKind,
  ProtocolConfig,
  SimulationEventType,
  VirtualNode,
} from '../../types/simulation';
import {
  isServerDevice,
  type ProtocolDriver,
  type ProtocolHost,
} from './ProtocolDriver';

export type BullyTimerKind =
  | 'ELECTION_TIMEOUT'
  | 'COORDINATOR_TIMEOUT'
  | 'HEARTBEAT_SEND'
  | 'HEARTBEAT_TIMEOUT';

export interface BullyHost {
  getNow(): number;
  getConfig(): ProtocolConfig;
  getNode(id: string): VirtualNode | undefined;
  getAllNodes(): VirtualNode[];
  sendMessage(
    originId: string,
    destinationId: string,
    kind: MessageKind,
    payload?: Record<string, unknown>
  ): boolean;
  scheduleTimer(
    delayMs: number,
    timerKind: BullyTimerKind,
    nodeId: string,
    epoch: number
  ): void;
  cancelNodeTimers(nodeId: string, kinds?: BullyTimerKind[]): void;
  logEvent(
    type: SimulationEventType,
    category: EventCategory,
    severity: EventSeverity,
    summary: string,
    actorId?: string,
    targetId?: string,
    data?: Record<string, unknown>
  ): void;
  recordElectionStart(nodeId: string): void;
  recordLeaderElected(leaderId: string): void;
}

const HEARTBEAT_DRIFT_EPSILON_MS = 1e-3;

export function startBullyElection(host: BullyHost, nodeId: string, reason?: string): void {
  const node = host.getNode(nodeId);
  if (!node || node.status !== 'online' || !isServerDevice(node)) return;
  if (node.electionState === 'awaiting_ok') return;

  node.electionEpoch += 1;
  node.role = 'candidate';
  node.electionState = 'awaiting_ok';
  node.leaderId = null;

  host.cancelNodeTimers(node.id, [
    'ELECTION_TIMEOUT',
    'COORDINATOR_TIMEOUT',
    'HEARTBEAT_SEND',
    'HEARTBEAT_TIMEOUT',
  ]);

  host.recordElectionStart(node.id);
  const suffix = reason ? ` (${reason})` : '';
  host.logEvent(
    'ELECTION_STARTED',
    'election',
    'info',
    `${node.label} (P${node.priority}) started Bully election${suffix}`,
    node.id,
    undefined,
    { epoch: node.electionEpoch }
  );

  const higherNodes = host
    .getAllNodes()
    .filter(
      (other) =>
        isServerDevice(other) && other.id !== node.id && other.priority > node.priority
    );

  if (higherNodes.length === 0) {
    becomeLeader(host, node);
    return;
  }

  for (const target of higherNodes) {
    host.sendMessage(node.id, target.id, 'ELECTION', {
      epoch: node.electionEpoch,
      senderPriority: node.priority,
    });
  }

  host.scheduleTimer(
    host.getConfig().electionTimeoutMs,
    'ELECTION_TIMEOUT',
    node.id,
    node.electionEpoch
  );
}

function becomeLeader(host: BullyHost, node: VirtualNode): void {
  if (node.status !== 'online') return;

  node.role = 'leader';
  node.leaderId = node.id;
  node.electionState = 'idle';
  node.lastHeartbeatAt = host.getNow();

  host.cancelNodeTimers(node.id, [
    'ELECTION_TIMEOUT',
    'COORDINATOR_TIMEOUT',
    'HEARTBEAT_TIMEOUT',
    'HEARTBEAT_SEND',
  ]);

  host.recordLeaderElected(node.id);
  host.logEvent(
    'LEADER_ELECTED',
    'election',
    'success',
    `${node.label} (P${node.priority}) elected LEADER`,
    node.id,
    undefined,
    { priority: node.priority }
  );

  const peers = host
    .getAllNodes()
    .filter((other) => isServerDevice(other) && other.id !== node.id);
  for (const peer of peers) {
    host.sendMessage(node.id, peer.id, 'COORDINATOR', {
      leaderId: node.id,
      leaderPriority: node.priority,
      epoch: node.electionEpoch,
    });
  }

  host.scheduleTimer(
    host.getConfig().heartbeatIntervalMs,
    'HEARTBEAT_SEND',
    node.id,
    node.electionEpoch
  );
}

export function handleBullyMessage(host: BullyHost, msg: InFlightMessage): void {
  const receiver = host.getNode(msg.destinationId);
  const sender = host.getNode(msg.originId);
  if (!receiver || receiver.status !== 'online') return;

  switch (msg.kind) {
    case 'ELECTION': {
      host.sendMessage(receiver.id, msg.originId, 'OK', {
        epoch: msg.payload?.epoch ?? receiver.electionEpoch,
      });

      if (receiver.role === 'leader') {
        host.sendMessage(receiver.id, msg.originId, 'COORDINATOR', {
          leaderId: receiver.id,
          leaderPriority: receiver.priority,
          epoch: receiver.electionEpoch,
        });
      } else if (receiver.electionState === 'idle') {
        startBullyElection(host, receiver.id, `challenged by ${sender?.label ?? msg.originId}`);
      }
      break;
    }

    case 'OK': {
      if (receiver.electionState === 'awaiting_ok') {
        receiver.electionState = 'awaiting_coordinator';
        receiver.role = 'follower';
        host.cancelNodeTimers(receiver.id, ['ELECTION_TIMEOUT']);
        host.scheduleTimer(
          host.getConfig().coordinatorTimeoutMs,
          'COORDINATOR_TIMEOUT',
          receiver.id,
          receiver.electionEpoch
        );
      }
      break;
    }

    case 'COORDINATOR': {
      const announcedPriority =
        typeof msg.payload?.leaderPriority === 'number'
          ? msg.payload.leaderPriority
          : sender?.priority ?? 0;

      if (receiver.priority > announcedPriority && msg.originId !== receiver.id) {
        startBullyElection(
          host,
          receiver.id,
          `outranks ${sender?.label ?? msg.originId}`
        );
        return;
      }

      receiver.role = 'follower';
      receiver.leaderId = msg.originId;
      receiver.electionState = 'idle';
      receiver.lastHeartbeatAt = host.getNow();

      host.cancelNodeTimers(receiver.id, [
        'ELECTION_TIMEOUT',
        'COORDINATOR_TIMEOUT',
        'HEARTBEAT_SEND',
        'HEARTBEAT_TIMEOUT',
      ]);

      host.scheduleTimer(
        host.getConfig().heartbeatTimeoutMs,
        'HEARTBEAT_TIMEOUT',
        receiver.id,
        receiver.electionEpoch
      );
      break;
    }

    case 'HEARTBEAT': {
      if (receiver.role === 'leader' && receiver.priority > (sender?.priority ?? 0)) {
        startBullyElection(host, receiver.id, 'split-brain heartbeat detected');
        return;
      }

      if (receiver.leaderId !== msg.originId && receiver.priority < (sender?.priority ?? Infinity)) {
        receiver.role = 'follower';
        receiver.leaderId = msg.originId;
        receiver.electionState = 'idle';
      }

      receiver.lastHeartbeatAt = host.getNow();
      host.cancelNodeTimers(receiver.id, ['HEARTBEAT_TIMEOUT']);
      host.scheduleTimer(
        host.getConfig().heartbeatTimeoutMs,
        'HEARTBEAT_TIMEOUT',
        receiver.id,
        receiver.electionEpoch
      );
      break;
    }

    default:
      break;
  }
}

export function handleBullyTimer(
  host: BullyHost,
  timerKind: BullyTimerKind,
  nodeId: string,
  epoch: number
): void {
  const node = host.getNode(nodeId);
  if (!node || node.status !== 'online') return;

  switch (timerKind) {
    case 'ELECTION_TIMEOUT': {
      if (node.electionState === 'awaiting_ok' && node.electionEpoch === epoch) {
        becomeLeader(host, node);
      }
      break;
    }

    case 'COORDINATOR_TIMEOUT': {
      if (node.electionState === 'awaiting_coordinator' && node.electionEpoch === epoch) {
        node.electionState = 'idle';
        startBullyElection(host, node.id, 'coordinator announcement timed out');
      }
      break;
    }

    case 'HEARTBEAT_SEND': {
      if (node.role === 'leader') {
        const peers = host
    .getAllNodes()
    .filter((other) => isServerDevice(other) && other.id !== node.id);
        for (const peer of peers) {
          host.sendMessage(node.id, peer.id, 'HEARTBEAT', {
            leaderId: node.id,
            leaderPriority: node.priority,
          });
        }
        host.scheduleTimer(
          host.getConfig().heartbeatIntervalMs,
          'HEARTBEAT_SEND',
          node.id,
          node.electionEpoch
        );
      }
      break;
    }

    case 'HEARTBEAT_TIMEOUT': {
      if (node.role !== 'follower' || !node.leaderId) return;
      if (node.electionEpoch !== epoch) return;
      const elapsed = host.getNow() - (node.lastHeartbeatAt ?? 0);
      const remaining = host.getConfig().heartbeatTimeoutMs - elapsed;
      if (remaining <= HEARTBEAT_DRIFT_EPSILON_MS) {
        const missedLeader = host.getNode(node.leaderId);
        host.logEvent(
          'LEADER_TIMEOUT',
          'election',
          'warn',
          `${node.label} detected leader timeout (${missedLeader?.label ?? node.leaderId})`,
          node.id,
          node.leaderId
        );
        startBullyElection(host, node.id, 'leader heartbeat timeout');
      } else {
        // Reschedule strictly forward (>= 1ms) so remaining decreases monotonically and cannot loop
        host.scheduleTimer(
          Math.max(1, remaining),
          'HEARTBEAT_TIMEOUT',
          node.id,
          epoch
        );
      }
      break;
    }
  }
}

export class BullyProtocolDriver implements ProtocolDriver {
  readonly id = 'bully' as const;
  private readonly host: ProtocolHost;

  constructor(host: ProtocolHost) {
    this.host = host;
  }

  onReset(): void {
    for (const node of this.host.getAllNodes()) {
      node.role = 'follower';
      node.leaderId = null;
      node.electionEpoch = 0;
      node.electionState = 'idle';
      node.lastHeartbeatAt = null;
      node.raft = undefined;
    }
  }

  onSimulationStart(): void {
    // Bully starts elections on explicit trigger, crash/heartbeat timeout, or restart.
  }

  onNodeAdded(node: VirtualNode): void {
    node.raft = undefined;
  }

  onNodeRemoved(
    _removedNode: VirtualNode,
    affectedFollowers: VirtualNode[],
    deletedWasLeader: boolean
  ): void {
    if (
      (deletedWasLeader || affectedFollowers.length > 0) &&
      this.host.getMetrics().electionsStarted > 0
    ) {
      const candidates =
        affectedFollowers.length > 0
          ? affectedFollowers
          : this.host
              .getAllNodes()
              .filter((n) => n.status === 'online' && isServerDevice(n));
      for (const candidate of candidates) {
        startBullyElection(this.host, candidate.id, 'leader removed');
      }
    }
  }

  onLinkConnected(
    src: VirtualNode | undefined,
    dst: VirtualNode | undefined
  ): void {
    if (this.host.getMetrics().electionsStarted === 0) return;
    for (const endpoint of [src, dst]) {
      if (
        endpoint &&
        endpoint.status === 'online' &&
        isServerDevice(endpoint) &&
        endpoint.role === 'follower' &&
        endpoint.leaderId === null &&
        endpoint.electionState === 'idle'
      ) {
        startBullyElection(this.host, endpoint.id, 'link connected');
      }
    }
  }

  onNodeCrashed(_node: VirtualNode, _wasLeader: boolean): void {
    // Remaining peers detect missing heartbeats on timeout.
  }

  onNodeRestarted(node: VirtualNode): void {
    const clusterHadElectionOrActive =
      this.host.getMetrics().electionsStarted > 0 ||
      this.host
        .getAllNodes()
        .some(
          (n) =>
            n.id !== node.id &&
            isServerDevice(n) &&
            (n.leaderId !== null || n.role === 'leader' || n.role === 'candidate')
        );
    if (clusterHadElectionOrActive && isServerDevice(node)) {
      startBullyElection(this.host, node.id, 'restarted');
    }
  }

  onTriggerElection(nodeId?: string): void {
    if (nodeId) {
      startBullyElection(this.host, nodeId, 'manual trigger');
      return;
    }

    const onlineServers = this.host
      .getAllNodes()
      .filter((n) => n.status === 'online' && isServerDevice(n))
      .sort((a, b) => a.priority - b.priority);

    if (onlineServers.length === 0) {
      this.host.logEvent(
        'SIMULATION_STATE',
        'system',
        'warn',
        'Cannot start election: no online server nodes'
      );
      return;
    }
    startBullyElection(this.host, onlineServers[0].id, 'manual trigger');
  }

  onProtocolMessage(msg: InFlightMessage): void {
    handleBullyMessage(this.host, msg);
  }

  onTimer(timerKind: string, nodeId: string, epochOrTerm: number): void {
    handleBullyTimer(this.host, timerKind as BullyTimerKind, nodeId, epochOrTerm);
  }
}
