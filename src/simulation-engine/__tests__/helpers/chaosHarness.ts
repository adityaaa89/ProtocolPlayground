import { SeededRng } from '../../SeededRng';
import { SimulationEngine } from '../../SimulationEngine';
import type { DeviceType, FaultTrace, VirtualNode } from '../../../types/simulation';

export type ChaosProfile =
  | 'mesh_churn'
  | 'ring_partition_heal'
  | 'star_dynamic_nodes';

export interface ChaosInvariantViolation {
  seed: number;
  profile: ChaosProfile;
  step: number;
  simTimeMs: number;
  invariant: string;
  details: string;
  actions: string[];
}

export interface ChaosScenarioReport {
  seed: number;
  profile: ChaosProfile;
  finalSimTimeMs: number;
  stepsExecuted: number;
  eventsEmitted: number;
  maxQueueDepth: number;
  splitBrainObservations: number;
  splitBrainWhileHealthy: number;
  violations: ChaosInvariantViolation[];
  actions: string[];
}

const MAX_QUEUE_DEPTH_BOUND = 2000;
const MAX_TOTAL_EVENTS_BOUND = 25000;

function isServerDevice(deviceType: DeviceType): boolean {
  return deviceType !== 'client' && deviceType !== 'request_generator';
}

function getOnlineServerComponents(engine: SimulationEngine): VirtualNode[][] {
  const snap = engine.getSnapshot();
  // Packets route across any online node via enabled links (including client/request_generator bridges).
  const onlineNodes = snap.nodes.filter((n) => n.status === 'online');
  const byId = new Map(onlineNodes.map((n) => [n.id, n]));
  const adj = new Map<string, Set<string>>();
  for (const n of onlineNodes) {
    adj.set(n.id, new Set());
  }
  for (const link of snap.links) {
    if (!link.enabled) continue;
    if (byId.has(link.sourceId) && byId.has(link.targetId)) {
      adj.get(link.sourceId)!.add(link.targetId);
      adj.get(link.targetId)!.add(link.sourceId);
    }
  }

  const visited = new Set<string>();
  const components: VirtualNode[][] = [];
  for (const node of onlineNodes) {
    if (visited.has(node.id)) continue;
    const serversInComp: VirtualNode[] = [];
    const stack = [node.id];
    visited.add(node.id);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      const curNode = byId.get(cur);
      if (curNode && isServerDevice(curNode.deviceType)) {
        serversInComp.push(curNode);
      }
      for (const nxt of adj.get(cur) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          stack.push(nxt);
        }
      }
    }
    if (serversInComp.length > 0) {
      components.push(serversInComp);
    }
  }
  return components;
}

export function runBullyChaosScenario(
  seed: number,
  profile: ChaosProfile,
  steps = 30
): ChaosScenarioReport {
  const rng = new SeededRng(seed ^ 0x9e3779b9);
  const engine = new SimulationEngine(seed);
  const presetId =
    profile === 'mesh_churn'
      ? 'mesh'
      : profile === 'ring_partition_heal'
      ? 'ring'
      : 'star';
  engine.loadPreset(presetId);
  engine.start();

  const actions: string[] = [`loadPreset(${presetId}, seed=${seed})`];
  const violations: ChaosInvariantViolation[] = [];
  const deletedNodesAtSeq = new Map<string, number>();
  const knownNodeIds = new Set<string>(
    engine.getSnapshot().nodes.map((n) => n.id)
  );
  const lastCrashedRecvCount = new Map<string, number>();

  let lastExactTime = engine.getExactSimTimeMs();
  let lastEventSeq = 0;
  let lastEventTime = 0;
  let totalEventsObserved = 0;
  let maxQueueDepth = 0;
  let splitBrainObservations = 0;
  let splitBrainWhileHealthy = 0;
  let addedCounter = 0;

  const recordViolation = (
    step: number,
    invariant: string,
    details: string
  ): void => {
    violations.push({
      seed,
      profile,
      step,
      simTimeMs: Math.round(engine.getExactSimTimeMs()),
      invariant,
      details,
      actions: [...actions],
    });
  };

  const checkStepInvariants = (step: number): void => {
    const snap = engine.getSnapshot();
    const queueState = engine.inspectQueueState();
    const exactNow = engine.getExactSimTimeMs();

    maxQueueDepth = Math.max(maxQueueDepth, queueState.activeCount);

    // 1. Time monotonicity
    if (exactNow < lastExactTime) {
      recordViolation(
        step,
        'monotonic_time',
        `Exact simTimeMs moved backwards: ${lastExactTime} -> ${exactNow}`
      );
    }
    lastExactTime = exactNow;

    // 2. Event queue validity & boundedness
    if (!queueState.heapValid) {
      recordViolation(
        step,
        'valid_event_queue',
        `Min-heap invalid: ${queueState.heapError ?? 'unknown'}`
      );
    }
    if (queueState.activeCount !== snap.queuedEventCount) {
      recordViolation(
        step,
        'valid_event_queue',
        `activeCount (${queueState.activeCount}) !== queuedEventCount (${snap.queuedEventCount})`
      );
    }
    if (snap.inFlightMessages.length !== snap.metrics.inFlightCount) {
      recordViolation(
        step,
        'valid_event_queue',
        `inFlightMessages.length (${snap.inFlightMessages.length}) !== metrics.inFlightCount (${snap.metrics.inFlightCount})`
      );
    }
    if (queueState.activeCount > MAX_QUEUE_DEPTH_BOUND) {
      recordViolation(
        step,
        'bounded_event_generation',
        `Queue depth ${queueState.activeCount} exceeded bound ${MAX_QUEUE_DEPTH_BOUND}`
      );
    }
    for (const item of queueState.pendingItems) {
      if (item.simTimeMs < exactNow - 1e-6) {
        recordViolation(
          step,
          'monotonic_time',
          `Pending queue item (${item.type}) has stale simTimeMs=${item.simTimeMs} < clock=${exactNow}`
        );
        break;
      }
      if (item.type === 'DELIVER_HOP' && item.message) {
        const m = item.message;
        if (
          deletedNodesAtSeq.has(m.originId) ||
          deletedNodesAtSeq.has(m.destinationId) ||
          deletedNodesAtSeq.has(m.sourceId) ||
          deletedNodesAtSeq.has(m.targetId)
        ) {
          recordViolation(
            step,
            'deleted_nodes_silent',
            `Queued DELIVER_HOP references deleted node (${m.originId} -> ${m.destinationId} via ${m.sourceId}->${m.targetId})`
          );
          break;
        }
      }
      if (item.type === 'PROTOCOL_TIMER' && item.nodeId && deletedNodesAtSeq.has(item.nodeId)) {
        recordViolation(
          step,
          'deleted_nodes_silent',
          `Queued PROTOCOL_TIMER references deleted node ${item.nodeId}`
        );
        break;
      }
    }

    // 3. Unique node IDs, unique link IDs, unique priorities
    const seenNodeIds = new Set<string>();
    const seenPriorities = new Set<number>();
    for (const node of snap.nodes) {
      knownNodeIds.add(node.id);
      if (seenNodeIds.has(node.id)) {
        recordViolation(step, 'unique_node_ids', `Duplicate node id "${node.id}"`);
      }
      seenNodeIds.add(node.id);

      if (seenPriorities.has(node.priority)) {
        recordViolation(
          step,
          'unique_node_priorities',
          `Duplicate node priority ${node.priority} on "${node.id}"`
        );
      }
      seenPriorities.add(node.priority);

      if (!isServerDevice(node.deviceType) && (node.role === 'leader' || node.role === 'candidate')) {
        recordViolation(
          step,
          'bully_non_server_exclusion',
          `Non-server device "${node.id}" (${node.deviceType}) held role "${node.role}"`
        );
      }

      if (node.status === 'crashed') {
        if (node.role === 'leader' || node.leaderId !== null) {
          recordViolation(
            step,
            'crashed_node_safety',
            `Crashed node "${node.id}" has role=${node.role}, leaderId=${node.leaderId}`
          );
        }
        const prevRecv = lastCrashedRecvCount.get(node.id);
        if (prevRecv !== undefined && node.messagesReceived > prevRecv) {
          recordViolation(
            step,
            'crashed_node_safety',
            `Crashed node "${node.id}" received message(s): ${prevRecv} -> ${node.messagesReceived}`
          );
        }
        lastCrashedRecvCount.set(node.id, node.messagesReceived);
      } else {
        lastCrashedRecvCount.delete(node.id);
      }
    }

    const seenLinkIds = new Set<string>();
    for (const link of snap.links) {
      if (seenLinkIds.has(link.id)) {
        recordViolation(step, 'unique_link_ids', `Duplicate link id "${link.id}"`);
      }
      seenLinkIds.add(link.id);
      if (deletedNodesAtSeq.has(link.sourceId) || deletedNodesAtSeq.has(link.targetId)) {
        recordViolation(
          step,
          'deleted_nodes_silent',
          `Link "${link.id}" still connected to deleted node`
        );
      }
    }

    for (const msg of snap.inFlightMessages) {
      if (
        deletedNodesAtSeq.has(msg.originId) ||
        deletedNodesAtSeq.has(msg.destinationId) ||
        deletedNodesAtSeq.has(msg.sourceId) ||
        deletedNodesAtSeq.has(msg.targetId)
      ) {
        recordViolation(
          step,
          'deleted_nodes_silent',
          `In-flight message "${msg.id}" references deleted node`
        );
      }
    }

    // 4. Event ordering & node reference checks on newly emitted events
    const newEvents = snap.events.filter((ev) => ev.sequence > lastEventSeq);
    totalEventsObserved += newEvents.length;
    if (totalEventsObserved > MAX_TOTAL_EVENTS_BOUND) {
      recordViolation(
        step,
        'bounded_event_generation',
        `Total events (${totalEventsObserved}) exceeded bound ${MAX_TOTAL_EVENTS_BOUND}`
      );
    }

    for (const ev of newEvents) {
      if (ev.sequence <= lastEventSeq) {
        recordViolation(
          step,
          'monotonic_event_sequence',
          `Event sequence regressed: ${lastEventSeq} -> ${ev.sequence}`
        );
      }
      if (ev.simTimeMs < lastEventTime) {
        recordViolation(
          step,
          'monotonic_time',
          `Event time moved backwards at seq ${ev.sequence}: ${lastEventTime} -> ${ev.simTimeMs}`
        );
      }
      lastEventSeq = ev.sequence;
      lastEventTime = ev.simTimeMs;

      if (ev.actorId) {
        const deletedAt = deletedNodesAtSeq.get(ev.actorId);
        if (!knownNodeIds.has(ev.actorId)) {
          recordViolation(
            step,
            'valid_event_node_references',
            `Event seq=${ev.sequence} (${ev.type}) references unknown actorId="${ev.actorId}"`
          );
        } else if (deletedAt !== undefined && ev.sequence > deletedAt) {
          recordViolation(
            step,
            'deleted_nodes_silent',
            `Event seq=${ev.sequence} (${ev.type}) references deleted actorId="${ev.actorId}" (deleted at seq=${deletedAt})`
          );
        }
      }
      if (ev.targetId) {
        const deletedAt = deletedNodesAtSeq.get(ev.targetId);
        if (!knownNodeIds.has(ev.targetId)) {
          recordViolation(
            step,
            'valid_event_node_references',
            `Event seq=${ev.sequence} (${ev.type}) references unknown targetId="${ev.targetId}"`
          );
        } else if (deletedAt !== undefined && ev.sequence > deletedAt) {
          recordViolation(
            step,
            'deleted_nodes_silent',
            `Event seq=${ev.sequence} (${ev.type}) references deleted targetId="${ev.targetId}" (deleted at seq=${deletedAt})`
          );
        }
      }
    }

    // 5. Split-brain detection (Bully protocol observation)
    const activeLeaders = snap.nodes.filter(
      (n) => n.status === 'online' && isServerDevice(n.deviceType) && n.role === 'leader'
    );
    if (activeLeaders.length > 1) {
      splitBrainObservations += 1;
      const isHealthyNetwork = snap.links.every(
        (l) => l.enabled && l.dropProbability === 0 && l.latencyMs < 400
      );
      if (isHealthyNetwork) {
        splitBrainWhileHealthy += 1;
      }
    }
  };

  // Trigger initial Bully election deterministically
  engine.triggerElection('n1');
  actions.push('triggerElection(n1)');
  checkStepInvariants(0);

  for (let step = 1; step <= steps; step++) {
    const snap = engine.getSnapshot();
    const nodes = snap.nodes;
    const links = snap.links;

    const roll = rng.next();
    if (roll < 0.2 && nodes.length > 0) {
      // Crash a random online node
      const online = nodes.filter((n) => n.status === 'online');
      if (online.length > 1) {
        const target = online[Math.floor(rng.next() * online.length)];
        engine.crashNode(target.id);
        actions.push(`t=${Math.round(engine.getExactSimTimeMs())} crashNode(${target.id})`);
      }
    } else if (roll < 0.38 && nodes.length > 0) {
      // Restart a crashed node
      const crashed = nodes.filter((n) => n.status === 'crashed');
      if (crashed.length > 0) {
        const target = crashed[Math.floor(rng.next() * crashed.length)];
        engine.restartNode(target.id);
        actions.push(`t=${Math.round(engine.getExactSimTimeMs())} restartNode(${target.id})`);
      }
    } else if (roll < 0.52) {
      // Partition or disconnect random link
      if (profile === 'ring_partition_heal' && rng.next() < 0.55) {
        engine.partitionNetwork();
        actions.push(`t=${Math.round(engine.getExactSimTimeMs())} partitionNetwork()`);
      } else if (links.length > 0) {
        const enabled = links.filter((l) => l.enabled);
        if (enabled.length > 0) {
          const link = enabled[Math.floor(rng.next() * enabled.length)];
          engine.updateLink(link.id, { enabled: false });
          actions.push(`t=${Math.round(engine.getExactSimTimeMs())} disconnect(${link.id})`);
        }
      }
    } else if (roll < 0.68) {
      // Restore link or heal partition
      if (profile === 'ring_partition_heal' && rng.next() < 0.55) {
        engine.healPartition();
        actions.push(`t=${Math.round(engine.getExactSimTimeMs())} healPartition()`);
      } else {
        const disabled = links.filter((l) => !l.enabled);
        if (disabled.length > 0) {
          const link = disabled[Math.floor(rng.next() * disabled.length)];
          engine.updateLink(link.id, { enabled: true });
          actions.push(`t=${Math.round(engine.getExactSimTimeMs())} reconnect(${link.id})`);
        }
      }
    } else if (roll < 0.8 && links.length > 0) {
      // Packet loss & latency mutation
      const link = links[Math.floor(rng.next() * links.length)];
      const nextDrop = Math.round(rng.next() * 55) / 100; // 0.00..0.55
      const nextLatency = 40 + Math.floor(rng.next() * 860); // 40..900ms
      engine.updateLink(link.id, {
        dropProbability: nextDrop,
        latencyMs: nextLatency,
      });
      actions.push(
        `t=${Math.round(engine.getExactSimTimeMs())} updateLink(${link.id}, loss=${nextDrop}, lat=${nextLatency})`
      );
    } else if (roll < 0.9 && profile === 'star_dynamic_nodes') {
      // Dynamic node add / delete while preserving at least 3 nodes
      if (nodes.length > 4 && rng.next() < 0.45) {
        const removable = nodes.filter((n) => n.id !== 'n1');
        if (removable.length > 0) {
          const victim = removable[Math.floor(rng.next() * removable.length)];
          engine.removeNode(victim.id);
          const curEvents = engine.getSnapshot().events;
          const lastSeqNow = curEvents[curEvents.length - 1]?.sequence ?? lastEventSeq;
          deletedNodesAtSeq.set(victim.id, lastSeqNow);
          actions.push(`t=${Math.round(engine.getExactSimTimeMs())} removeNode(${victim.id})`);
        }
      } else if (nodes.length < 8) {
        addedCounter += 1;
        const deviceTypes: DeviceType[] = [
          'app_server',
          'db_server',
          'replica_server',
          'client',
        ];
        const dt = deviceTypes[Math.floor(rng.next() * deviceTypes.length)];
        const created = engine.addNode({
          id: `chaos_${addedCounter}`,
          deviceType: dt,
        });
        knownNodeIds.add(created.id);
        const anchor = nodes[Math.floor(rng.next() * nodes.length)];
        if (anchor) {
          engine.addLink(created.id, anchor.id, 100);
        }
        actions.push(`t=${Math.round(engine.getExactSimTimeMs())} addNode(${created.id},${dt})`);
      }
    } else if (nodes.length >= 2) {
      // Traffic or manual election trigger
      const online = nodes.filter((n) => n.status === 'online');
      if (online.length >= 2 && rng.next() < 0.65) {
        const a = online[Math.floor(rng.next() * online.length)];
        const b = online[Math.floor(rng.next() * online.length)];
        if (a.id !== b.id) {
          const kind = rng.next() < 0.5 ? 'PING' : 'DATA';
          engine.sendMessage(a.id, b.id, kind, kind === 'DATA' ? { text: `c-${step}` } : undefined);
          actions.push(
            `t=${Math.round(engine.getExactSimTimeMs())} sendMessage(${a.id}->${b.id},${kind})`
          );
        }
      } else if (online.length >= 1) {
        const initiator = online.find((n) => isServerDevice(n.deviceType));
        if (initiator) {
          engine.triggerElection(initiator.id);
          actions.push(`t=${Math.round(engine.getExactSimTimeMs())} triggerElection(${initiator.id})`);
        }
      }
    }

    const advanceDelta = 250 + Math.floor(rng.next() * 550);
    engine.advanceBy(advanceDelta);
    checkStepInvariants(step);
  }

  // Recovery & Bully convergence verification under Bully's implemented assumptions:
  // Restore enabled links, zero packet loss, bounded link latency (< electionTimeoutMs / 2),
  // ensure servers are online, then advance past coordinator + heartbeat timeouts.
  const preHealSnap = engine.getSnapshot();
  for (const n of preHealSnap.nodes) {
    if (n.status === 'crashed') {
      engine.restartNode(n.id);
    }
  }
  for (const l of preHealSnap.links) {
    engine.updateLink(l.id, { enabled: true, dropProbability: 0, latencyMs: 100 });
  }
  actions.push('recovery: restart crashed, enable links, loss=0, latency=100ms');

  engine.advanceBy(8000);
  checkStepInvariants(steps + 1);

  // Per-connected-component Bully leader uniqueness & priority dominance check
  const components = getOnlineServerComponents(engine);
  for (const comp of components) {
    const highest = [...comp].sort((a, b) => b.priority - a.priority)[0];
    const compLeaders = comp.filter((n) => n.role === 'leader');
    if (compLeaders.length !== 1) {
      const compDump = comp
        .map((n) => `${n.id}(P${n.priority},${n.role},${n.electionState},ldr=${n.leaderId ?? 'null'})`)
        .join('; ');
      recordViolation(
        steps + 1,
        'bully_post_heal_single_leader',
        `Expected 1 leader in connected component [${comp.map((n) => n.id).join(',')}], found ${compLeaders.length} (${compLeaders.map((n) => n.id).join(',')}) :: [${compDump}]`
      );
    } else if (compLeaders[0].id !== highest.id) {
      recordViolation(
        steps + 1,
        'bully_highest_priority_leader',
        `Expected highest-priority leader "${highest.id}" (P${highest.priority}), got "${compLeaders[0].id}" (P${compLeaders[0].priority})`
      );
    } else {
      for (const member of comp) {
        if (member.id !== highest.id && (member.role !== 'follower' || member.leaderId !== highest.id)) {
          recordViolation(
            steps + 1,
            'bully_follower_agreement',
            `Node "${member.id}" role=${member.role}, leaderId=${member.leaderId} (expected follower of ${highest.id})`
          );
        }
      }
    }
  }

  return {
    seed,
    profile,
    finalSimTimeMs: Math.round(engine.getExactSimTimeMs()),
    stepsExecuted: steps,
    eventsEmitted: totalEventsObserved,
    maxQueueDepth,
    splitBrainObservations,
    splitBrainWhileHealthy,
    violations,
    actions,
  };
}

/** Exports a deterministic FaultTrace from a seed's scenario for reproduction. */
export function buildReproTraceFromChaos(
  seed: number,
  profile: ChaosProfile
): FaultTrace {
  const rng = new SeededRng(seed ^ 0x9e3779b9);
  const engine = new SimulationEngine(seed);
  const presetId =
    profile === 'mesh_churn'
      ? 'mesh'
      : profile === 'ring_partition_heal'
      ? 'ring'
      : 'star';
  engine.loadPreset(presetId);
  engine.start();
  engine.triggerElection('n1');

  for (let step = 1; step <= 10; step++) {
    const nodes = engine.getSnapshot().nodes;
    const links = engine.getSnapshot().links;
    const roll = rng.next();
    if (roll < 0.25) {
      const online = nodes.filter((n) => n.status === 'online');
      if (online.length > 1) {
        engine.crashNode(online[Math.floor(rng.next() * online.length)].id);
      }
    } else if (roll < 0.5) {
      const crashed = nodes.filter((n) => n.status === 'crashed');
      if (crashed.length > 0) {
        engine.restartNode(crashed[Math.floor(rng.next() * crashed.length)].id);
      }
    } else if (links.length > 0) {
      const link = links[Math.floor(rng.next() * links.length)];
      engine.updateLink(link.id, {
        dropProbability: Math.round(rng.next() * 40) / 100,
        latencyMs: 60 + Math.floor(rng.next() * 300),
      });
    }
    engine.advanceBy(400);
  }
  return engine.exportFaultTrace('bully', presetId);
}

// --- Raft Safety Invariant Verifier (contract ready for future Raft engine integration) ---

export interface RaftLogEntry {
  index: number;
  term: number;
  command: string;
}

export interface RaftCommitObservation {
  simTimeMs: number;
  nodeId: string;
  entries: RaftLogEntry[];
}

export interface RaftElectionGrant {
  simTimeMs: number;
  term: number;
  candidateId: string;
  clusterSize: number;
  votesGrantedBy: string[];
  committedLeader: boolean;
}

export interface RaftHistoryTrace {
  seed: number;
  commitObservations: RaftCommitObservation[];
  elections: RaftElectionGrant[];
}

export interface RaftInvariantError {
  seed: number;
  invariant:
    | 'raft_committed_entries_not_contradicted'
    | 'raft_election_quorum_required'
    | 'raft_single_committed_leader_per_term';
  details: string;
}

export function checkRaftHistoryInvariants(
  trace: RaftHistoryTrace
): RaftInvariantError[] {
  const errors: RaftInvariantError[] = [];

  // 1. Committed entries are not contradicted across nodes or over time
  const committedAtIndex = new Map<number, { term: number; command: string; nodeId: string }>();
  for (const obs of trace.commitObservations) {
    for (const entry of obs.entries) {
      const existing = committedAtIndex.get(entry.index);
      if (
        existing &&
        (existing.term !== entry.term || existing.command !== entry.command)
      ) {
        errors.push({
          seed: trace.seed,
          invariant: 'raft_committed_entries_not_contradicted',
          details: `Index ${entry.index} committed on ${existing.nodeId} as (term=${existing.term}, cmd="${existing.command}") contradicted on ${obs.nodeId} as (term=${entry.term}, cmd="${entry.command}")`,
        });
      } else if (!existing) {
        committedAtIndex.set(entry.index, {
          term: entry.term,
          command: entry.command,
          nodeId: obs.nodeId,
        });
      }
    }
  }

  // 2. Elections require strict majority quorum &
  // 3. Same term does not produce conflicting committed leadership
  const committedLeaderByTerm = new Map<number, string>();
  for (const el of trace.elections) {
    const requiredQuorum = Math.floor(el.clusterSize / 2) + 1;
    const uniqueVoters = new Set(el.votesGrantedBy);
    if (el.committedLeader && uniqueVoters.size < requiredQuorum) {
      errors.push({
        seed: trace.seed,
        invariant: 'raft_election_quorum_required',
        details: `Candidate "${el.candidateId}" committed leadership in term ${el.term} with ${uniqueVoters.size}/${el.clusterSize} votes (requires ${requiredQuorum})`,
      });
    }
    if (el.committedLeader) {
      const prevLeader = committedLeaderByTerm.get(el.term);
      if (prevLeader && prevLeader !== el.candidateId) {
        errors.push({
          seed: trace.seed,
          invariant: 'raft_single_committed_leader_per_term',
          details: `Term ${el.term} produced conflicting committed leaders "${prevLeader}" and "${el.candidateId}"`,
        });
      } else {
        committedLeaderByTerm.set(el.term, el.candidateId);
      }
    }
  }

  return errors;
}

/** Runs a live SimulationEngine('raft') chaos scenario and feeds real snapshots/events into Raft safety checks. */
export function runRaftChaosScenario(
  seed: number,
  steps = 30
): {
  seed: number;
  finalSimTimeMs: number;
  eventsEmitted: number;
  maxQueueDepth: number;
  violations: ChaosInvariantViolation[];
} {
  const rng = new SeededRng(seed ^ 0x517cc1b7);
  const engine = new SimulationEngine(seed, 'raft');
  engine.loadPreset('mesh');
  engine.start();

  const actions: string[] = [`loadPreset(mesh, raft, seed=${seed})`];
  const violations: ChaosInvariantViolation[] = [];
  const commitObservations: RaftCommitObservation[] = [];
  const electionGrants: RaftElectionGrant[] = [];
  const seenElectionSeqs = new Set<number>();

  let lastExactTime = engine.getExactSimTimeMs();
  let lastEventSeq = 0;
  let lastEventTime = 0;
  let maxQueueDepth = 0;

  const record = (step: number, invariant: string, details: string): void => {
    violations.push({
      seed,
      profile: 'mesh_churn',
      step,
      simTimeMs: Math.round(engine.getExactSimTimeMs()),
      invariant,
      details,
      actions: [...actions],
    });
  };

  const inspectStep = (step: number): void => {
    const snap = engine.getSnapshot();
    const qState = engine.inspectQueueState();
    const now = engine.getExactSimTimeMs();
    maxQueueDepth = Math.max(maxQueueDepth, qState.activeCount);

    if (now < lastExactTime) {
      record(step, 'monotonic_time', `Time regressed: ${lastExactTime} -> ${now}`);
    }
    lastExactTime = now;

    if (!qState.heapValid) {
      record(step, 'valid_event_queue', `Heap invalid: ${qState.heapError ?? 'unknown'}`);
    }
    if (qState.activeCount > MAX_QUEUE_DEPTH_BOUND) {
      record(step, 'bounded_event_generation', `Queue depth ${qState.activeCount} exceeded bound`);
    }

    for (const ev of snap.events) {
      if (ev.sequence > lastEventSeq) {
        if (ev.simTimeMs < lastEventTime) {
          record(step, 'monotonic_time', `Event time regressed: ${lastEventTime} -> ${ev.simTimeMs}`);
        }
        lastEventSeq = ev.sequence;
        lastEventTime = ev.simTimeMs;
      }

      if (ev.type === 'LEADER_ELECTED' && !seenElectionSeqs.has(ev.sequence)) {
        seenElectionSeqs.add(ev.sequence);
        const voters = Array.isArray(ev.data?.votesGrantedBy)
          ? (ev.data.votesGrantedBy as string[])
          : [];
        electionGrants.push({
          simTimeMs: ev.simTimeMs,
          term: Number(ev.data?.term ?? 0),
          candidateId: ev.actorId ?? '',
          clusterSize: Number(ev.data?.clusterSize ?? 5),
          votesGrantedBy: voters,
          committedLeader: true,
        });
      }
    }

    for (const node of snap.nodes) {
      if (!node.raft) continue;
      if (node.status === 'crashed' && node.role === 'leader') {
        record(step, 'crashed_node_safety', `Crashed node ${node.id} still leader`);
      }
      if (node.raft.commitIndex > node.raft.log.length) {
        record(
          step,
          'raft_commit_bounds',
          `${node.id} commitIndex (${node.raft.commitIndex}) > log.length (${node.raft.log.length})`
        );
      }
      if (node.raft.commitIndex > 0) {
        commitObservations.push({
          simTimeMs: snap.simTimeMs,
          nodeId: node.id,
          entries: node.raft.log.slice(0, node.raft.commitIndex),
        });
      }
    }
  };

  // Let initial election establish leader cleanly
  engine.advanceBy(2200);
  inspectStep(0);

  let writeCounter = 0;
  for (let step = 1; step <= steps; step++) {
    const snap = engine.getSnapshot();
    const nodes = snap.nodes;
    const links = snap.links;
    const roll = rng.next();

    if (roll < 0.22) {
      // Submit client command to current leader (or random online server to test rejection)
      writeCounter += 1;
      const leader = nodes.find((n) => n.status === 'online' && n.role === 'leader');
      if (leader) {
        engine.submitRaftCommand(`SET k${writeCounter}=${seed}`, leader.id);
        actions.push(`t=${Math.round(engine.getExactSimTimeMs())} submitRaftCommand(k${writeCounter},${leader.id})`);
      }
    } else if (roll < 0.4) {
      const online = nodes.filter((n) => n.status === 'online');
      if (online.length > 2) {
        const victim = online[Math.floor(rng.next() * online.length)];
        engine.crashNode(victim.id);
        actions.push(`t=${Math.round(engine.getExactSimTimeMs())} crashNode(${victim.id})`);
      }
    } else if (roll < 0.58) {
      const crashed = nodes.filter((n) => n.status === 'crashed');
      if (crashed.length > 0) {
        const target = crashed[Math.floor(rng.next() * crashed.length)];
        engine.restartNode(target.id);
        actions.push(`t=${Math.round(engine.getExactSimTimeMs())} restartNode(${target.id})`);
      }
    } else if (roll < 0.72) {
      engine.partitionNetwork();
      actions.push(`t=${Math.round(engine.getExactSimTimeMs())} partitionNetwork()`);
    } else if (roll < 0.85) {
      engine.healPartition();
      actions.push(`t=${Math.round(engine.getExactSimTimeMs())} healPartition()`);
    } else if (links.length > 0) {
      const link = links[Math.floor(rng.next() * links.length)];
      const nextDrop = Math.round(rng.next() * 45) / 100;
      const nextLat = 40 + Math.floor(rng.next() * 460);
      engine.updateLink(link.id, { dropProbability: nextDrop, latencyMs: nextLat });
      actions.push(`t=${Math.round(engine.getExactSimTimeMs())} updateLink(${link.id})`);
    }

    engine.advanceBy(350 + Math.floor(rng.next() * 650));
    inspectStep(step);
  }

  // Full recovery & log reconciliation phase
  const preHeal = engine.getSnapshot();
  for (const n of preHeal.nodes) {
    if (n.status === 'crashed') engine.restartNode(n.id);
  }
  for (const l of preHeal.links) {
    engine.updateLink(l.id, { enabled: true, dropProbability: 0, latencyMs: 100 });
  }
  actions.push('recovery: restart all, heal all links, loss=0, latency=100ms');
  engine.advanceBy(5000);
  inspectStep(steps + 1);

  const safetyErrors = checkRaftHistoryInvariants({
    seed,
    commitObservations,
    elections: electionGrants,
  });
  for (const err of safetyErrors) {
    record(steps + 1, err.invariant, err.details);
  }

  const finalSnap = engine.getSnapshot();
  const activeLeaders = finalSnap.nodes.filter(
    (n) => n.status === 'online' && n.role === 'leader'
  );
  if (activeLeaders.length !== 1) {
    record(
      steps + 1,
      'raft_post_heal_single_leader',
      `Expected 1 Raft leader post-heal, found ${activeLeaders.length}`
    );
  } else {
    const leaderCommit = activeLeaders[0].raft?.commitIndex ?? 0;
    const expectedCommitted =
      activeLeaders[0].raft?.log.slice(0, leaderCommit) ?? [];
    for (const node of finalSnap.nodes) {
      const nodeCommitted =
        node.raft?.log.slice(0, expectedCommitted.length) ?? [];
      if (
        nodeCommitted.length !== expectedCommitted.length ||
        nodeCommitted.some(
          (e, i) =>
            e.term !== expectedCommitted[i].term ||
            e.command !== expectedCommitted[i].command
        )
      ) {
        record(
          steps + 1,
          'raft_post_heal_log_reconciliation',
          `Node ${node.id} committed prefix mismatch after heal`
        );
      }
    }
  }

  return {
    seed,
    finalSimTimeMs: Math.round(engine.getExactSimTimeMs()),
    eventsEmitted: finalSnap.events.length,
    maxQueueDepth,
    violations,
  };
}
