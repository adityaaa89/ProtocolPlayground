import type {
  DeviceType,
  EventCategory,
  EventSeverity,
  FaultTrace,
  FaultTraceAction,
  FaultTraceActionInput,
  FaultTraceInitialConfig,
  InFlightMessage,
  MessageKind,
  NetworkLink,
  NodePosition,
  ProtocolAlgorithmId,
  ProtocolConfig,
  ProtocolValidationState,
  RaftNodeState,
  SimulationEvent,
  SimulationEventType,
  SimulationMetrics,
  SimulationPreset,
  SimulationRunStatus,
  SimulationSnapshot,
  VirtualNode,
} from '../types/simulation';
import { EventQueue, type ScheduledItem } from './EventQueue';
import { SeededRng } from './SeededRng';
import {
  SIMULATION_ENGINE_VERSION,
  TRACE_FORMAT_VERSION,
  validateAndParseFaultTrace,
} from './faultTrace';
import { SIMULATION_PRESETS } from './presets';
import type { ProtocolDriver, ProtocolHost } from './protocols/ProtocolDriver';
import { BullyProtocolDriver } from './protocols/bullyElection';
import { RaftProtocolDriver } from './protocols/raftConsensus';

type EngineTask =
  | { type: 'DELIVER_HOP'; message: InFlightMessage; silentLog?: boolean }
  | {
      type: 'PROTOCOL_TIMER';
      timerKind: string;
      nodeId: string;
      epoch: number;
      token?: number;
    }
  | { type: 'TRACE_ACTION'; action: FaultTraceAction };

const DEFAULT_PROTOCOL_CONFIG: ProtocolConfig = {
  heartbeatIntervalMs: 800,
  heartbeatTimeoutMs: 2200,
  electionTimeoutMs: 1000,
  coordinatorTimeoutMs: 1600,
  raftHeartbeatIntervalMs: 250,
  raftElectionTimeoutMinMs: 900,
  raftElectionTimeoutMaxMs: 1600,
};

const MAX_EVENT_LOG_SIZE = 1000;
const MAX_MILESTONE_LOG_SIZE = 500;

const VALID_DEVICE_TYPES = new Set<DeviceType>([
  'app_server',
  'db_server',
  'replica_server',
  'client',
  'request_generator',
]);

function createEmptyProtocolState(): ProtocolValidationState {
  return {
    electionMessagesDelivered: 0,
    manualMessagesSentOrDelivered: 0,
    droppedDueToLossCount: 0,
    droppedSinceLastPartition: 0,
    hasPartitioned: false,
    hasHealedPartition: false,
    lastCrashNodeId: null,
    lastRestartNodeId: null,
    lastCrashSequence: null,
    lastRestartSequence: null,
    leaderElectedAfterLastCrash: false,
    leaderElectedAfterLastRestart: false,
    deliveredByActor: {},
    deliveredToTarget: {},
    deliveredByPairAndKind: {},
    multiHopDeliveredPairs: {},
  };
}

export class SimulationEngine implements ProtocolHost {
  private protocolId: ProtocolAlgorithmId = 'bully';
  private driver: ProtocolDriver;
  private simTimeMs = 0;
  private runStatus: SimulationRunStatus = 'ready';
  private seed: number;
  private rng: SeededRng;
  private queue = new EventQueue<EngineTask>();
  private nodes = new Map<string, VirtualNode>();
  private links = new Map<string, NetworkLink>();
  private inFlight = new Map<string, InFlightMessage>();
  private nodeTimers = new Map<
    string,
    Array<{ kind: string; item: ScheduledItem<EngineTask> }>
  >();
  private events: SimulationEvent[] = [];
  private milestoneEvents: SimulationEvent[] = [];
  private protocolState: ProtocolValidationState = createEmptyProtocolState();
  private protocolConfig: ProtocolConfig = { ...DEFAULT_PROTOCOL_CONFIG };

  private cachedNodeCopies = new Map<string, VirtualNode>();
  private cachedNodesList: VirtualNode[] = [];
  private cachedLinkCopies = new Map<string, NetworkLink>();
  private cachedLinksList: NetworkLink[] = [];
  private eventsDirty = true;
  private cachedEvents: SimulationEvent[] = [];
  private milestonesDirty = true;
  private cachedMilestoneEvents: SimulationEvent[] = [];

  private initialTraceConfig: FaultTraceInitialConfig = { nodes: [], links: [] };
  private recordedTraceActions: FaultTraceAction[] = [];
  private traceActionSeq = 1;
  private isReplayingTrace = false;
  private activeReplayTrace: FaultTrace | null = null;

  private eventSeq = 1;
  private msgSeq = 1;
  private nodeCounter = 1;
  private linkCounter = 1;

  private activeElectionStartMs: number | null = null;
  private previousLeaderId: string | null = null;

  private metrics: SimulationMetrics = {
    messagesSent: 0,
    messagesDelivered: 0,
    messagesDropped: 0,
    inFlightCount: 0,
    electionsStarted: 0,
    electionsCompleted: 0,
    lastElectionDurationMs: null,
    leaderChanges: 0,
    crashesCount: 0,
    currentLeaderId: null,
  };

  constructor(seed = 42, algorithm: ProtocolAlgorithmId = 'bully') {
    this.seed = seed >>> 0;
    this.rng = new SeededRng(this.seed);
    this.protocolId = algorithm;
    this.driver =
      algorithm === 'raft'
        ? new RaftProtocolDriver(this)
        : new BullyProtocolDriver(this);
  }

  getAlgorithm(): ProtocolAlgorithmId {
    return this.protocolId;
  }

  setAlgorithm(algorithm: ProtocolAlgorithmId): void {
    if (this.protocolId === algorithm) return;
    this.protocolId = algorithm;
    this.driver =
      algorithm === 'raft'
        ? new RaftProtocolDriver(this)
        : new BullyProtocolDriver(this);
    this.reset();
    this.logEvent(
      'TOPOLOGY_CHANGED',
      'system',
      'info',
      `Switched active protocol to ${algorithm.toUpperCase()}`
    );
  }

  /** Updates the deterministic PRNG seed for subsequent simulation runs. */
  setSeed(seed: number): void {
    const normalized =
      Number.isFinite(seed) && seed >= 0 ? (Math.trunc(seed) >>> 0) : 42;
    this.seed = normalized;
    this.rng.reset(this.seed);
  }

  nextRandom(): number {
    return this.rng.next();
  }

  getRunStatus(): SimulationRunStatus {
    return this.runStatus;
  }

  getMetrics(): Readonly<SimulationMetrics> {
    return this.metrics;
  }

  // --- Lifecycle Controls: Start, Pause, Step, Reset ---

  start(): void {
    if (this.runStatus === 'running') return;
    this.runStatus = 'running';
    this.logEvent('SIMULATION_STATE', 'system', 'info', 'Simulation started');
    this.driver.onSimulationStart();
  }

  pause(): void {
    if (this.runStatus === 'paused') return;
    this.runStatus = 'paused';
    this.logEvent('SIMULATION_STATE', 'system', 'info', 'Simulation paused');
  }

  step(): boolean {
    this.runStatus = 'paused';
    const item = this.queue.pop();
    if (!item) return false;
    this.simTimeMs = Math.max(this.simTimeMs, item.simTimeMs);
    this.executeTask(item.payload);
    return true;
  }

  reset(): void {
    this.simTimeMs = 0;
    this.runStatus = 'ready';
    this.rng.reset(this.seed);
    this.queue.clear();
    this.inFlight.clear();
    this.nodeTimers.clear();
    this.events = [];
    this.milestoneEvents = [];
    this.cachedNodeCopies.clear();
    this.cachedNodesList = [];
    this.cachedLinkCopies.clear();
    this.cachedLinksList = [];
    this.eventsDirty = true;
    this.cachedEvents = [];
    this.milestonesDirty = true;
    this.cachedMilestoneEvents = [];
    this.protocolState = createEmptyProtocolState();
    this.eventSeq = 1;
    this.msgSeq = 1;
    this.activeElectionStartMs = null;
    this.previousLeaderId = null;
    this.isReplayingTrace = false;
    this.activeReplayTrace = null;
    this.recordedTraceActions = [];
    this.traceActionSeq = 1;
    this.initialTraceConfig = { nodes: [], links: [] };

    for (const node of this.nodes.values()) {
      node.status = 'online';
      node.messagesSent = 0;
      node.messagesReceived = 0;
    }
    this.driver.onReset();

    this.metrics = {
      messagesSent: 0,
      messagesDelivered: 0,
      messagesDropped: 0,
      inFlightCount: 0,
      electionsStarted: 0,
      electionsCompleted: 0,
      lastElectionDurationMs: null,
      leaderChanges: 0,
      crashesCount: 0,
      currentLeaderId: null,
    };

    this.logEvent(
      'SIMULATION_STATE',
      'system',
      'info',
      'Simulation reset (topology preserved)'
    );
    this.captureInitialTraceConfig();
  }

  private captureInitialTraceConfig(presetId?: string): void {
    this.initialTraceConfig = {
      ...(presetId ? { presetId } : {}),
      nodes: Array.from(this.nodes.values()).map((n) => ({
        id: n.id,
        label: n.label,
        deviceType: n.deviceType,
        priority: n.priority,
        position: { ...n.position },
      })),
      links: Array.from(this.links.values()).map((l) => ({
        id: l.id,
        sourceId: l.sourceId,
        targetId: l.targetId,
        latencyMs: l.latencyMs,
        dropProbability: l.dropProbability,
        enabled: l.enabled,
      })),
    };
  }

  private maybeSyncInitialTraceConfig(): void {
    if (
      !this.isReplayingTrace &&
      this.simTimeMs === 0 &&
      this.recordedTraceActions.length === 0
    ) {
      this.captureInitialTraceConfig(this.initialTraceConfig.presetId);
    }
  }

  private recordTraceAction(action: FaultTraceActionInput): void {
    if (this.isReplayingTrace) return;
    this.recordedTraceActions.push({
      ...(action as FaultTraceAction),
      seq: this.traceActionSeq++,
      simTimeMs: this.simTimeMs,
    });
  }

  exportFaultTrace(
    algorithm: 'bully' | 'ring' | 'raft' = this.protocolId,
    presetId?: string
  ): FaultTrace {
    return {
      traceVersion: TRACE_FORMAT_VERSION,
      simulationVersion: SIMULATION_ENGINE_VERSION,
      seed: this.seed,
      algorithm,
      initialConfiguration: {
        ...(presetId ?? this.initialTraceConfig.presetId
          ? { presetId: presetId ?? this.initialTraceConfig.presetId }
          : {}),
        nodes: this.initialTraceConfig.nodes.map((n) => ({
          ...n,
          position: { ...n.position },
        })),
        links: this.initialTraceConfig.links.map((l) => ({ ...l })),
      },
      actions: this.recordedTraceActions.map((a) => ({ ...a })),
    };
  }

  loadFaultTrace(rawTrace: FaultTrace | string, autoStart = true): FaultTrace {
    const validated = validateAndParseFaultTrace(rawTrace);
    if (!validated.valid) {
      throw new Error(validated.errors.join(' '));
    }
    const trace = validated.trace;
    const engineAlgo: ProtocolAlgorithmId =
      trace.algorithm === 'raft' ? 'raft' : 'bully';
    this.protocolId = engineAlgo;
    this.driver =
      engineAlgo === 'raft'
        ? new RaftProtocolDriver(this)
        : new BullyProtocolDriver(this);
    this.setSeed(trace.seed);
    this.loadConfiguration(trace.initialConfiguration);
    this.initialTraceConfig = {
      ...(trace.initialConfiguration.presetId
        ? { presetId: trace.initialConfiguration.presetId }
        : {}),
      nodes: trace.initialConfiguration.nodes.map((n) => ({
        ...n,
        position: { ...n.position },
      })),
      links: trace.initialConfiguration.links.map((l) => ({ ...l })),
    };
    this.isReplayingTrace = true;
    this.activeReplayTrace = trace;
    this.recordedTraceActions = trace.actions.map((a) => ({ ...a }));
    this.traceActionSeq = trace.actions.length + 1;

    for (const action of trace.actions) {
      this.queue.push(action.simTimeMs, { type: 'TRACE_ACTION', action });
    }

    if (autoStart) {
      this.start();
    }
    return trace;
  }

  replayLoadedTrace(autoStart = true): FaultTrace {
    const trace = this.activeReplayTrace ?? this.exportFaultTrace();
    return this.loadFaultTrace(trace, autoStart);
  }

  advanceBy(deltaMs: number): void {
    if (this.runStatus !== 'running' || deltaMs <= 0) return;
    const targetTime = this.simTimeMs + deltaMs;

    while (true) {
      const next = this.queue.peek();
      if (!next || next.simTimeMs > targetTime) break;
      const item = this.queue.pop()!;
      this.simTimeMs = item.simTimeMs;
      this.executeTask(item.payload);
    }

    this.simTimeMs = targetTime;
  }

  // --- ProtocolHost interface ---

  getNow(): number {
    return this.simTimeMs;
  }

  /** Exact floating-point simulated clock for smooth packet interpolation. */
  getExactSimTimeMs(): number {
    return this.simTimeMs;
  }

  /** Read-only diagnostic inspection of internal EventQueue integrity and pending items. */
  inspectQueueState(): {
    heapValid: boolean;
    heapError?: string;
    activeCount: number;
    totalHeapCount: number;
    pendingItems: ReadonlyArray<{
      simTimeMs: number;
      sequence: number;
      type: EngineTask['type'];
      nodeId?: string;
      message?: InFlightMessage;
    }>;
  } {
    const check = this.queue.validateInvariant();
    const pendingItems = this.queue.getPendingItems().map((item) => {
      const payload = item.payload;
      if (payload.type === 'PROTOCOL_TIMER') {
        return {
          simTimeMs: item.simTimeMs,
          sequence: item.sequence,
          type: payload.type,
          nodeId: payload.nodeId,
        };
      }
      if (payload.type === 'DELIVER_HOP') {
        return {
          simTimeMs: item.simTimeMs,
          sequence: item.sequence,
          type: payload.type,
          message: payload.message,
        };
      }
      return {
        simTimeMs: item.simTimeMs,
        sequence: item.sequence,
        type: payload.type,
      };
    });
    return {
      heapValid: check.valid,
      heapError: check.reason,
      activeCount: check.activeCount,
      totalHeapCount: check.totalHeapCount,
      pendingItems,
    };
  }

  getConfig(): ProtocolConfig {
    return this.protocolConfig;
  }

  getNode(id: string): VirtualNode | undefined {
    return this.nodes.get(id);
  }

  getAllNodes(): VirtualNode[] {
    return Array.from(this.nodes.values());
  }

  scheduleTimer(
    delayMs: number,
    timerKind: string,
    nodeId: string,
    epochOrTerm: number,
    token?: number
  ): void {
    const item = this.queue.push(this.simTimeMs + Math.max(1, delayMs), {
      type: 'PROTOCOL_TIMER',
      timerKind,
      nodeId,
      epoch: epochOrTerm,
      token,
    });
    const list = this.nodeTimers.get(nodeId) ?? [];
    list.push({ kind: timerKind, item });
    this.nodeTimers.set(nodeId, list);
  }

  cancelNodeTimers(nodeId: string, kinds?: string[]): void {
    const list = this.nodeTimers.get(nodeId);
    if (!list) return;
    const remaining: typeof list = [];
    for (const entry of list) {
      if (!kinds || kinds.includes(entry.kind)) {
        entry.item.cancelled = true;
      } else if (!entry.item.cancelled) {
        remaining.push(entry);
      }
    }
    this.nodeTimers.set(nodeId, remaining);
  }

  recordElectionStart(_nodeId: string): void {
    this.metrics.electionsStarted += 1;
    if (this.activeElectionStartMs === null) {
      this.activeElectionStartMs = this.simTimeMs;
    }
  }

  recordLeaderElected(leaderId: string): void {
    this.metrics.electionsCompleted += 1;
    if (this.activeElectionStartMs !== null) {
      this.metrics.lastElectionDurationMs = Math.max(
        0,
        Math.round(this.simTimeMs - this.activeElectionStartMs)
      );
      this.activeElectionStartMs = null;
    }
    if (this.previousLeaderId !== leaderId) {
      this.metrics.leaderChanges += 1;
      this.previousLeaderId = leaderId;
    }
    this.metrics.currentLeaderId = leaderId;
    if (this.protocolState.lastCrashSequence !== null) {
      this.protocolState.leaderElectedAfterLastCrash = true;
    }
    if (this.protocolState.lastRestartSequence !== null) {
      this.protocolState.leaderElectedAfterLastRestart = true;
    }
  }

  logEvent(
    type: SimulationEventType,
    category: EventCategory,
    severity: EventSeverity,
    summary: string,
    actorId?: string,
    targetId?: string,
    data?: Record<string, unknown>
  ): void {
    const ev: SimulationEvent = {
      sequence: this.eventSeq++,
      simTimeMs: Math.round(this.simTimeMs),
      type,
      category,
      severity,
      actorId,
      targetId,
      summary,
      data,
    };
    this.events.push(ev);
    if (this.events.length > MAX_EVENT_LOG_SIZE) {
      this.events.shift();
    }
    this.eventsDirty = true;

    const isMilestone =
      type === 'NODE_CRASHED' ||
      type === 'NODE_RESTARTED' ||
      type === 'ELECTION_STARTED' ||
      type === 'LEADER_ELECTED' ||
      type === 'LEADER_TIMEOUT' ||
      (type === 'TOPOLOGY_CHANGED' &&
        (summary.includes('Network partitioned') || summary.includes('partition healed')));
    if (isMilestone) {
      this.milestoneEvents.push(ev);
      if (this.milestoneEvents.length > MAX_MILESTONE_LOG_SIZE) {
        this.milestoneEvents.shift();
      }
      this.milestonesDirty = true;
    }
  }

  // --- Preset Loading ---

  loadPreset(presetId: string): void {
    const preset =
      SIMULATION_PRESETS.find((p) => p.id === presetId) ?? SIMULATION_PRESETS[0];
    this.resetWithPreset(preset);
  }

  resetWithPreset(preset: SimulationPreset): void {
    this.clearAll();
    for (const n of preset.nodes) {
      this.nodes.set(n.id, {
        id: n.id,
        label: n.label,
        deviceType: 'app_server',
        priority: n.priority,
        status: 'online',
        role: 'follower',
        leaderId: null,
        electionEpoch: 0,
        electionState: 'idle',
        lastHeartbeatAt: null,
        position: { ...n.position },
        messagesSent: 0,
        messagesReceived: 0,
      });
    }
    this.nodeCounter = preset.nodes.length + 1;

    for (const l of preset.links) {
      this.links.set(l.id, {
        id: l.id,
        sourceId: l.sourceId,
        targetId: l.targetId,
        latencyMs: l.latencyMs,
        dropProbability: l.dropProbability ?? 0,
        enabled: true,
      });
    }
    this.linkCounter = preset.links.length + 1;
    this.driver.onReset();

    this.logEvent(
      'TOPOLOGY_CHANGED',
      'system',
      'info',
      `Loaded "${preset.name}" (${preset.nodes.length} nodes, ${preset.links.length} links)`
    );
    this.captureInitialTraceConfig(preset.id);
  }

  /** Restores a previously saved network configuration cleanly with strict schema & bounds validation. */
  loadConfiguration(config: {
    nodes: Array<Pick<VirtualNode, 'id' | 'label' | 'priority' | 'position'> & { deviceType?: DeviceType }>;
    links: Array<Pick<NetworkLink, 'id' | 'sourceId' | 'targetId' | 'latencyMs' | 'dropProbability' | 'enabled'>>;
  }): void {
    this.clearAll();
    const rawNodes = Array.isArray(config?.nodes) ? config.nodes : [];
    const rawLinks = Array.isArray(config?.links) ? config.links : [];

    let maxNodeNum = 0;
    for (const n of rawNodes) {
      if (!n || typeof n !== 'object' || typeof n.id !== 'string') continue;
      const id = n.id.trim();
      if (!id || this.nodes.has(id)) continue;

      const numMatch = /^n(\d+)$/.exec(id);
      if (numMatch) {
        maxNodeNum = Math.max(maxNodeNum, Number(numMatch[1]));
      }

      const deviceType: DeviceType =
        n.deviceType && VALID_DEVICE_TYPES.has(n.deviceType)
          ? n.deviceType
          : 'app_server';
      const priority = this.allocateUniquePriority(n.priority);
      const posValid =
        n.position &&
        typeof n.position === 'object' &&
        Number.isFinite(n.position.x) &&
        Number.isFinite(n.position.y);
      const position = posValid
        ? { x: n.position.x, y: n.position.y }
        : this.allocateNodePosition();
      const label =
        typeof n.label === 'string' && n.label.trim().length > 0
          ? n.label
          : this.defaultLabelForDevice(deviceType, this.nodes.size + 1);

      this.nodes.set(id, {
        id,
        label,
        deviceType,
        priority,
        status: 'online',
        role: 'follower',
        leaderId: null,
        electionEpoch: 0,
        electionState: 'idle',
        lastHeartbeatAt: null,
        position,
        messagesSent: 0,
        messagesReceived: 0,
      });
    }
    this.nodeCounter = Math.max(1, maxNodeNum + 1);

    let maxLinkNum = 0;
    for (const l of rawLinks) {
      if (!l || typeof l !== 'object') continue;
      if (typeof l.sourceId !== 'string' || typeof l.targetId !== 'string') continue;
      const sourceId = l.sourceId.trim();
      const targetId = l.targetId.trim();
      if (!sourceId || !targetId || sourceId === targetId) continue;
      if (!this.nodes.has(sourceId) || !this.nodes.has(targetId)) continue;
      if (this.findDirectLink(sourceId, targetId)) continue;

      const rawId = typeof l.id === 'string' ? l.id.trim() : '';
      let linkId = rawId;
      if (!linkId || this.links.has(linkId)) {
        do {
          linkId = `l${++maxLinkNum}-${sourceId}-${targetId}`;
        } while (this.links.has(linkId));
      } else {
        const linkMatch = /^l(\d+)(?:-|$)/.exec(linkId);
        if (linkMatch) {
          maxLinkNum = Math.max(maxLinkNum, Number(linkMatch[1]));
        }
      }

      const rawLatency = Number(l.latencyMs);
      const latencyMs = Number.isFinite(rawLatency)
        ? Math.max(10, Math.min(5000, Math.round(rawLatency)))
        : 120;
      const rawDrop = Number(l.dropProbability);
      const dropProbability = Number.isFinite(rawDrop)
        ? Math.min(1, Math.max(0, rawDrop))
        : 0;
      const enabled = typeof l.enabled === 'boolean' ? l.enabled : true;

      this.links.set(linkId, {
        id: linkId,
        sourceId,
        targetId,
        latencyMs,
        dropProbability,
        enabled,
      });
    }
    this.linkCounter = Math.max(1, maxLinkNum + 1);
    this.driver.onReset();

    this.logEvent(
      'TOPOLOGY_CHANGED',
      'system',
      'info',
      `Loaded saved configuration (${this.nodes.size} devices, ${this.links.size} links)`
    );
    this.captureInitialTraceConfig();
  }

  /** Clears all nodes, links, events, and runtime state to start a blank network. */
  clearNetwork(): void {
    this.clearAll();
    this.captureInitialTraceConfig('custom');
    this.logEvent(
      'TOPOLOGY_CHANGED',
      'system',
      'info',
      'Cleared network canvas (0 nodes, 0 links)'
    );
  }

  private clearAll(): void {
    this.simTimeMs = 0;
    this.runStatus = 'ready';
    this.rng.reset(this.seed);
    this.queue.clear();
    this.nodes.clear();
    this.links.clear();
    this.inFlight.clear();
    this.nodeTimers.clear();
    this.events = [];
    this.milestoneEvents = [];
    this.cachedNodeCopies.clear();
    this.cachedNodesList = [];
    this.cachedLinkCopies.clear();
    this.cachedLinksList = [];
    this.eventsDirty = true;
    this.cachedEvents = [];
    this.milestonesDirty = true;
    this.cachedMilestoneEvents = [];
    this.protocolState = createEmptyProtocolState();
    this.eventSeq = 1;
    this.msgSeq = 1;
    this.nodeCounter = 1;
    this.linkCounter = 1;
    this.activeElectionStartMs = null;
    this.previousLeaderId = null;
    this.isReplayingTrace = false;
    this.activeReplayTrace = null;
    this.recordedTraceActions = [];
    this.traceActionSeq = 1;
    this.initialTraceConfig = { nodes: [], links: [] };
    this.metrics = {
      messagesSent: 0,
      messagesDelivered: 0,
      messagesDropped: 0,
      inFlightCount: 0,
      electionsStarted: 0,
      electionsCompleted: 0,
      lastElectionDurationMs: null,
      leaderChanges: 0,
      crashesCount: 0,
      currentLeaderId: null,
    };
  }

  // --- Topology Mutations ---

  private allocateUniquePriority(preferred?: number, excludeNodeId?: string): number {
    const used = new Set<number>();
    for (const n of this.nodes.values()) {
      if (n.id !== excludeNodeId) {
        used.add(n.priority);
      }
    }
    if (preferred !== undefined && Number.isFinite(preferred)) {
      let candidate = Math.max(1, Math.round(preferred));
      while (used.has(candidate)) {
        candidate += 1;
      }
      return candidate;
    }
    const maxPriority = Array.from(used).reduce((max, p) => Math.max(max, p), 0);
    return maxPriority + 10;
  }

  private allocateNodePosition(): NodePosition {
    const existing = Array.from(this.nodes.values());
    for (let slot = 0; slot < 30; slot++) {
      const col = slot % 3;
      const row = Math.floor(slot / 3);
      const candidate = { x: 110 + col * 210, y: 80 + row * 140 };
      const overlaps = existing.some(
        (n) =>
          Math.abs(n.position.x - candidate.x) < 120 &&
          Math.abs(n.position.y - candidate.y) < 75
      );
      if (!overlaps) {
        return candidate;
      }
    }
    const idx = existing.length;
    return { x: 110 + ((idx * 60) % 420), y: 80 + ((idx * 45) % 280) };
  }

  private defaultLabelForDevice(deviceType: DeviceType, idx: number): string {
    switch (deviceType) {
      case 'db_server':
        return `DB-${idx}`;
      case 'replica_server':
        return `Replica-${idx}`;
      case 'client':
        return `Client-${idx}`;
      case 'request_generator':
        return `ReqGen-${idx}`;
      case 'app_server':
      default:
        return `App-${idx}`;
    }
  }

  addNode(opts?: {
    id?: string;
    label?: string;
    deviceType?: DeviceType;
    priority?: number;
    position?: NodePosition;
  }): VirtualNode {
    let idx = this.nodeCounter++;
    let id = opts?.id?.trim();
    if (!id || this.nodes.has(id)) {
      while (this.nodes.has(`n${idx}`)) {
        idx = this.nodeCounter++;
      }
      id = `n${idx}`;
    }
    const deviceType: DeviceType = opts?.deviceType ?? 'app_server';
    const priority = this.allocateUniquePriority(opts?.priority);
    const node: VirtualNode = {
      id,
      label: opts?.label ?? this.defaultLabelForDevice(deviceType, idx),
      deviceType,
      priority,
      status: 'online',
      role: 'follower',
      leaderId: null,
      electionEpoch: 0,
      electionState: 'idle',
      lastHeartbeatAt: null,
      position: opts?.position ?? this.allocateNodePosition(),
      messagesSent: 0,
      messagesReceived: 0,
    };
    this.nodes.set(id, node);
    this.driver.onNodeAdded(node);
    this.maybeSyncInitialTraceConfig();
    this.logEvent(
      'TOPOLOGY_CHANGED',
      'system',
      'info',
      `Added ${node.label} (${deviceType.replace('_', ' ')})`,
      id
    );
    return node;
  }

  removeNode(nodeId: string): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    this.cancelNodeTimers(nodeId);
    this.nodeTimers.delete(nodeId);
    this.nodes.delete(nodeId);
    this.cachedNodeCopies.delete(nodeId);

    for (const [linkId, link] of this.links.entries()) {
      if (link.sourceId === nodeId || link.targetId === nodeId) {
        this.links.delete(linkId);
        this.cachedLinkCopies.delete(linkId);
      }
    }

    for (const [msgId, msg] of this.inFlight.entries()) {
      if (
        msg.sourceId === nodeId ||
        msg.targetId === nodeId ||
        msg.originId === nodeId ||
        msg.destinationId === nodeId
      ) {
        this.inFlight.delete(msgId);
      }
    }

    this.queue.cancelWhere((task) => {
      if (task.type === 'PROTOCOL_TIMER') {
        return task.nodeId === nodeId;
      }
      if (task.type === 'TRACE_ACTION') {
        return false;
      }
      const m = task.message;
      return (
        m.originId === nodeId ||
        m.destinationId === nodeId ||
        m.sourceId === nodeId ||
        m.targetId === nodeId
      );
    });

    const deletedWasLeader =
      node.role === 'leader' || this.metrics.currentLeaderId === nodeId;
    const affectedFollowers: VirtualNode[] = [];
    for (const remainingNode of this.nodes.values()) {
      if (remainingNode.leaderId === nodeId) {
        remainingNode.leaderId = null;
        if (
          remainingNode.status === 'online' &&
          remainingNode.deviceType !== 'client' &&
          remainingNode.deviceType !== 'request_generator'
        ) {
          affectedFollowers.push(remainingNode);
        }
      }
    }

    if (this.metrics.currentLeaderId === nodeId) {
      this.metrics.currentLeaderId = null;
    }
    if (this.previousLeaderId === nodeId) {
      this.previousLeaderId = null;
    }

    this.maybeSyncInitialTraceConfig();
    this.logEvent('TOPOLOGY_CHANGED', 'system', 'warn', `Removed ${node.label}`, nodeId);
    this.driver.onNodeRemoved(node, affectedFollowers, deletedWasLeader);
  }

  updateNodePosition(nodeId: string, position: NodePosition): void {
    const node = this.nodes.get(nodeId);
    if (node) {
      node.position = { ...position };
    }
  }

  updateNodeConfig(
    nodeId: string,
    patch: { label?: string; priority?: number }
  ): boolean {
    const node = this.nodes.get(nodeId);
    if (!node) return false;
    if (patch.label !== undefined) {
      node.label = patch.label;
    }
    if (patch.priority !== undefined && Number.isFinite(patch.priority)) {
      const nextPriority = Math.max(1, Math.round(patch.priority));
      const conflict = Array.from(this.nodes.values()).some(
        (other) => other.id !== nodeId && other.priority === nextPriority
      );
      if (conflict) {
        return false;
      }
      node.priority = nextPriority;
    }
    this.maybeSyncInitialTraceConfig();
    return true;
  }

  addLink(
    sourceId: string,
    targetId: string,
    latencyMs = 120,
    dropProbability = 0
  ): NetworkLink | null {
    if (sourceId === targetId) return null;
    if (!this.nodes.has(sourceId) || !this.nodes.has(targetId)) return null;

    const existing = this.findDirectLink(sourceId, targetId);
    if (existing) return existing;

    let id = `l${this.linkCounter++}-${sourceId}-${targetId}`;
    while (this.links.has(id)) {
      id = `l${this.linkCounter++}-${sourceId}-${targetId}`;
    }
    const safeLatency = Number.isFinite(latencyMs)
      ? Math.max(10, Math.min(5000, Math.round(latencyMs)))
      : 120;
    const safeDrop = Number.isFinite(dropProbability)
      ? Math.min(1, Math.max(0, dropProbability))
      : 0;
    const link: NetworkLink = {
      id,
      sourceId,
      targetId,
      latencyMs: safeLatency,
      dropProbability: safeDrop,
      enabled: true,
    };
    this.links.set(id, link);
    this.maybeSyncInitialTraceConfig();

    const src = this.nodes.get(sourceId);
    const dst = this.nodes.get(targetId);
    this.logEvent(
      'TOPOLOGY_CHANGED',
      'system',
      'info',
      `Connected ${src?.label ?? sourceId} <-> ${dst?.label ?? targetId} (${link.latencyMs}ms)`,
      sourceId,
      targetId
    );
    this.driver.onLinkConnected(src, dst);
    return link;
  }

  removeLink(linkId: string): void {
    const link = this.links.get(linkId);
    if (!link) return;
    this.links.delete(linkId);
    this.cachedLinkCopies.delete(linkId);
    this.maybeSyncInitialTraceConfig();
    const src = this.nodes.get(link.sourceId);
    const dst = this.nodes.get(link.targetId);
    this.logEvent(
      'TOPOLOGY_CHANGED',
      'system',
      'warn',
      `Disconnected ${src?.label ?? link.sourceId} <-> ${dst?.label ?? link.targetId}`,
      link.sourceId,
      link.targetId
    );
  }

  updateLink(
    linkId: string,
    patch: { latencyMs?: number; dropProbability?: number; enabled?: boolean }
  ): void {
    const link = this.links.get(linkId);
    if (!link) return;
    const prevEnabled = link.enabled;
    const prevLatency = link.latencyMs;
    const prevDrop = link.dropProbability;

    if (patch.latencyMs !== undefined && Number.isFinite(patch.latencyMs)) {
      const nextLatency = Math.max(10, Math.min(5000, Math.round(patch.latencyMs)));
      if (nextLatency !== prevLatency) {
        link.latencyMs = nextLatency;
        this.recordTraceAction({
          type: 'CHANGE_LATENCY',
          linkId,
          latencyMs: nextLatency,
        });
      }
    }
    if (patch.dropProbability !== undefined && Number.isFinite(patch.dropProbability)) {
      const nextDrop = Math.min(1, Math.max(0, patch.dropProbability));
      if (nextDrop !== prevDrop) {
        link.dropProbability = nextDrop;
        this.recordTraceAction({
          type: 'CHANGE_PACKET_LOSS',
          linkId,
          dropProbability: nextDrop,
        });
      }
    }
    if (patch.enabled !== undefined && patch.enabled !== prevEnabled) {
      link.enabled = patch.enabled;
      this.recordTraceAction({
        type: patch.enabled ? 'RECONNECT_LINK' : 'DISCONNECT_LINK',
        linkId,
      });
      const src = this.nodes.get(link.sourceId)?.label ?? link.sourceId;
      const dst = this.nodes.get(link.targetId)?.label ?? link.targetId;
      this.logEvent(
        'TOPOLOGY_CHANGED',
        'fault',
        link.enabled ? 'success' : 'warn',
        `Link ${src} <-> ${dst} ${link.enabled ? 'RECONNECTED' : 'DISCONNECTED'}`,
        link.sourceId,
        link.targetId
      );
    }
  }

  // --- Faults & Protocol Actions ---

  crashNode(nodeId: string): void {
    const node = this.nodes.get(nodeId);
    if (!node || node.status === 'crashed') return;

    this.recordTraceAction({ type: 'CRASH_NODE', nodeId });

    const wasLeader = node.role === 'leader';
    node.status = 'crashed';
    node.role = 'follower';
    node.leaderId = null;
    node.electionState = 'idle';
    this.cancelNodeTimers(nodeId);

    this.metrics.crashesCount += 1;
    if (this.metrics.currentLeaderId === nodeId) {
      this.metrics.currentLeaderId = null;
    }

    this.protocolState.lastCrashNodeId = nodeId;
    this.protocolState.lastCrashSequence = this.eventSeq;
    this.protocolState.leaderElectedAfterLastCrash = false;

    this.logEvent(
      'NODE_CRASHED',
      'fault',
      'error',
      `${node.label} CRASHED${wasLeader ? ' (was LEADER)' : ''}`,
      nodeId
    );
    this.driver.onNodeCrashed(node, wasLeader);
  }

  restartNode(nodeId: string): void {
    const node = this.nodes.get(nodeId);
    if (!node || node.status === 'online') return;

    this.recordTraceAction({ type: 'RESTART_NODE', nodeId });

    node.status = 'online';
    node.role = 'follower';
    node.leaderId = null;
    node.electionState = 'idle';
    node.lastHeartbeatAt = null;

    this.protocolState.lastRestartNodeId = nodeId;
    this.protocolState.lastRestartSequence = this.eventSeq;
    this.protocolState.leaderElectedAfterLastRestart = false;

    this.logEvent('NODE_RESTARTED', 'fault', 'success', `${node.label} RESTARTED`, nodeId);
    this.driver.onNodeRestarted(node);
  }

  /** Splits devices left/right by canvas X position and severs cross-group links. */
  partitionNetwork(): number {
    const allNodes = Array.from(this.nodes.values());
    if (allNodes.length < 2 || this.links.size === 0) {
      this.logEvent(
        'TOPOLOGY_CHANGED',
        'fault',
        'warn',
        'Cannot partition: add at least 2 connected devices'
      );
      return 0;
    }

    const sorted = [...allNodes].sort((a, b) => a.position.x - b.position.x);
    const splitIdx = Math.ceil(sorted.length / 2);
    const groupA = new Set(sorted.slice(0, splitIdx).map((n) => n.id));

    let severed = 0;
    for (const link of this.links.values()) {
      const aInA = groupA.has(link.sourceId);
      const bInA = groupA.has(link.targetId);
      if (aInA !== bInA && link.enabled) {
        link.enabled = false;
        this.recordTraceAction({ type: 'DISCONNECT_LINK', linkId: link.id });
        severed += 1;
      }
    }

    if (severed > 0) {
      this.protocolState.hasPartitioned = true;
      this.protocolState.droppedSinceLastPartition = 0;
    }

    this.logEvent(
      'TOPOLOGY_CHANGED',
      'fault',
      severed > 0 ? 'warn' : 'info',
      severed > 0
        ? `Network partitioned (${groupA.size} | ${sorted.length - groupA.size}) — ${severed} link(s) severed`
        : 'Network already partitioned across left/right groups'
    );
    return severed;
  }

  /** Re-enables all disconnected links to heal network partitions. */
  healPartition(): number {
    let restored = 0;
    for (const link of this.links.values()) {
      if (!link.enabled) {
        link.enabled = true;
        this.recordTraceAction({ type: 'RECONNECT_LINK', linkId: link.id });
        restored += 1;
      }
    }
    if (restored > 0) {
      this.protocolState.hasHealedPartition = true;
    }
    this.logEvent(
      'TOPOLOGY_CHANGED',
      'fault',
      'success',
      restored > 0
        ? `Network partition healed (${restored} link(s) reconnected)`
        : 'All links are already connected'
    );
    return restored;
  }

  triggerElection(nodeId?: string): void {
    this.recordTraceAction({
      type: 'TRIGGER_ELECTION',
      ...(nodeId ? { nodeId } : {}),
    });
    this.driver.onTriggerElection(nodeId);
  }

  /** Submits a replicated command/write under Raft consensus. */
  submitRaftCommand(command: string, targetNodeId?: string): boolean {
    const clean = command.trim();
    if (!clean) return false;
    this.recordTraceAction({
      type: 'SUBMIT_RAFT_COMMAND',
      command: clean,
      ...(targetNodeId ? { targetNodeId } : {}),
    });
    if (this.driver.submitClientCommand) {
      return this.driver.submitClientCommand(clean, targetNodeId);
    }
    this.logEvent(
      'SIMULATION_STATE',
      'system',
      'warn',
      `Command "${clean}" ignored: active protocol (${this.protocolId}) does not implement replicated logs`
    );
    return false;
  }

  // --- Message Sending & Delivery ---

  sendMessage(
    originId: string,
    destinationId: string,
    kind: MessageKind,
    payload?: Record<string, unknown>,
    opts?: { silentLog?: boolean }
  ): boolean {
    if (kind === 'PING' || kind === 'DATA') {
      this.recordTraceAction({
        type: 'SEND_MESSAGE',
        originId,
        destinationId,
        kind,
        ...(payload ? { payload: { ...payload } } : {}),
      });
    }
    const origin = this.nodes.get(originId);
    const dest = this.nodes.get(destinationId);

    // 1. Validate sender & receiver exist
    if (!origin || !dest || originId === destinationId) {
      return false;
    }

    const quiet = kind === 'HEARTBEAT' || opts?.silentLog === true;

    // 2. Check both nodes are online
    if (origin.status !== 'online') {
      this.metrics.messagesDropped += 1;
      if (this.protocolState.hasPartitioned && this.hasAnyDisabledLink()) {
        this.protocolState.droppedSinceLastPartition += 1;
      }
      if (!quiet) {
        this.logEvent(
          'MESSAGE_DROPPED',
          'message',
          'warn',
          `${kind} from ${origin.label} dropped (sender crashed)`,
          originId,
          destinationId,
          { reason: 'sender crashed', kind }
        );
      }
      return false;
    }

    if (dest.status !== 'online') {
      this.metrics.messagesDropped += 1;
      if (this.protocolState.hasPartitioned && this.hasAnyDisabledLink()) {
        this.protocolState.droppedSinceLastPartition += 1;
      }
      if (!quiet) {
        this.logEvent(
          'MESSAGE_DROPPED',
          'message',
          'warn',
          `${kind} ${origin.label} -> ${dest.label} dropped (receiver crashed)`,
          originId,
          destinationId,
          { reason: 'receiver crashed', kind }
        );
      }
      return false;
    }

    // 3. Check valid connection exists (prefer direct enabled link, otherwise shortest enabled path)
    const direct = this.findDirectLink(originId, destinationId);
    const nextHop =
      direct && direct.enabled
        ? { nextNodeId: destinationId, link: direct }
        : this.findNextHop(originId, destinationId);

    if (!nextHop) {
      this.metrics.messagesDropped += 1;
      if (this.protocolState.hasPartitioned && this.hasAnyDisabledLink()) {
        this.protocolState.droppedSinceLastPartition += 1;
      }
      if (!quiet) {
        const reason =
          direct && !direct.enabled ? 'link disconnected' : 'no active connection';
        this.logEvent(
          'MESSAGE_DROPPED',
          'message',
          'warn',
          `${kind} ${origin.label} -> ${dest.label} dropped (${reason})`,
          originId,
          destinationId,
          { reason, kind, linkId: direct?.id }
        );
      }
      return false;
    }

    origin.messagesSent += 1;
    this.metrics.messagesSent += 1;

    // 4. Schedule delivery based on link latency
    return this.dispatchHop(
      originId,
      destinationId,
      originId,
      nextHop.nextNodeId,
      nextHop.link,
      kind,
      payload,
      true,
      0,
      quiet
    );
  }

  private hasAnyDisabledLink(): boolean {
    for (const link of this.links.values()) {
      if (!link.enabled) return true;
    }
    return false;
  }

  private dispatchHop(
    originId: string,
    destinationId: string,
    hopSourceId: string,
    hopTargetId: string,
    link: NetworkLink,
    kind: MessageKind,
    payload: Record<string, unknown> | undefined,
    isInitialHop: boolean,
    priorHops = 0,
    silentLog = false
  ): boolean {
    const quiet = silentLog || kind === 'HEARTBEAT';
    const nextHops = priorHops + 1;
    const maxHops = Math.max(16, this.nodes.size * 2);
    if (nextHops > maxHops) {
      this.metrics.messagesDropped += 1;
      if (!quiet) {
        this.logEvent(
          'MESSAGE_DROPPED',
          'message',
          'warn',
          `${kind} dropped (hop limit exceeded)`,
          originId,
          destinationId,
          { reason: 'hop limit exceeded', linkId: link.id, kind }
        );
      }
      return false;
    }

    if (link.dropProbability > 0 && this.rng.next() < link.dropProbability) {
      this.metrics.messagesDropped += 1;
      this.protocolState.droppedDueToLossCount += 1;
      if (this.protocolState.hasPartitioned && this.hasAnyDisabledLink()) {
        this.protocolState.droppedSinceLastPartition += 1;
      }
      const src = this.nodes.get(hopSourceId);
      const dst = this.nodes.get(hopTargetId);
      const lossPct = Math.round(link.dropProbability * 100);
      this.logEvent(
        'MESSAGE_DROPPED',
        'message',
        'warn',
        `${kind} dropped on link ${src?.label ?? hopSourceId} -> ${dst?.label ?? hopTargetId} (${lossPct}% packet loss)`,
        originId,
        destinationId,
        { reason: `packet loss (${lossPct}%)`, linkId: link.id, kind }
      );
      return false;
    }

    const effectiveLatencyMs = Number.isFinite(link.latencyMs)
      ? Math.max(10, link.latencyMs)
      : 120;

    const seq = this.msgSeq++;
    const msg: InFlightMessage = {
      id: `m-${seq}`,
      originId,
      destinationId,
      sourceId: hopSourceId,
      targetId: hopTargetId,
      linkId: link.id,
      kind,
      payload,
      sentAt: this.simTimeMs,
      deliverAt: this.simTimeMs + effectiveLatencyMs,
      sequence: seq,
      hops: nextHops,
    };

    this.inFlight.set(msg.id, msg);
    this.queue.push(msg.deliverAt, {
      type: 'DELIVER_HOP',
      message: msg,
      silentLog: quiet,
    });

    if (isInitialHop && !quiet) {
      const origin = this.nodes.get(originId);
      const dest = this.nodes.get(destinationId);
      const cat: EventCategory =
        kind === 'ELECTION' ||
        kind === 'OK' ||
        kind === 'COORDINATOR' ||
        kind === 'REQUEST_VOTE' ||
        kind === 'REQUEST_VOTE_RESPONSE' ||
        kind === 'APPEND_ENTRIES' ||
        kind === 'APPEND_ENTRIES_RESPONSE'
          ? 'election'
          : 'message';
      if (cat === 'message') {
        this.protocolState.manualMessagesSentOrDelivered += 1;
      }
      this.logEvent(
        'MESSAGE_SENT',
        cat,
        'info',
        `${origin?.label ?? originId} sent ${kind} -> ${dest?.label ?? destinationId} (+${effectiveLatencyMs}ms)`,
        originId,
        destinationId
      );
    }

    return true;
  }

  private handleDeliverHop(msg: InFlightMessage, silentLog = false): void {
    const quiet = silentLog || msg.kind === 'HEARTBEAT';
    this.inFlight.delete(msg.id);

    // Prevent stale queued events from referencing nodes deleted mid-flight
    if (
      !this.nodes.has(msg.originId) ||
      !this.nodes.has(msg.destinationId) ||
      !this.nodes.has(msg.sourceId) ||
      !this.nodes.has(msg.targetId)
    ) {
      return;
    }

    const hopLink = this.links.get(msg.linkId);
    if (!hopLink || !hopLink.enabled) {
      this.metrics.messagesDropped += 1;
      if (this.protocolState.hasPartitioned && this.hasAnyDisabledLink()) {
        this.protocolState.droppedSinceLastPartition += 1;
      }
      if (!quiet) {
        this.logEvent(
          'MESSAGE_DROPPED',
          'message',
          'warn',
          `${msg.kind} dropped in transit (link disconnected)`,
          msg.originId,
          msg.destinationId,
          { reason: 'link disconnected', linkId: msg.linkId, kind: msg.kind }
        );
      }
      return;
    }

    const hopTarget = this.nodes.get(msg.targetId);
    if (!hopTarget || hopTarget.status !== 'online') {
      this.metrics.messagesDropped += 1;
      if (!quiet) {
        this.logEvent(
          'MESSAGE_DROPPED',
          'message',
          'warn',
          `${msg.kind} lost in transit (${hopTarget?.label ?? msg.targetId} crashed)`,
          msg.originId,
          msg.destinationId,
          { reason: 'target crashed in transit', linkId: msg.linkId, kind: msg.kind }
        );
      }
      return;
    }

    // Intermediate hop forwarding
    if (msg.targetId !== msg.destinationId) {
      const nextHop = this.findNextHop(msg.targetId, msg.destinationId);
      if (!nextHop) {
        this.metrics.messagesDropped += 1;
        if (!quiet) {
          this.logEvent(
            'MESSAGE_DROPPED',
            'message',
            'warn',
            `${msg.kind} dropped at ${hopTarget.label} (no onward route)`,
            msg.originId,
            msg.destinationId,
            { reason: 'no onward route', linkId: msg.linkId, kind: msg.kind }
          );
        }
        return;
      }
      this.dispatchHop(
        msg.originId,
        msg.destinationId,
        msg.targetId,
        nextHop.nextNodeId,
        nextHop.link,
        msg.kind,
        msg.payload,
        false,
        msg.hops ?? 1,
        quiet
      );
      return;
    }

    // 5. Final delivery -> generate message-delivered event
    hopTarget.messagesReceived += 1;
    this.metrics.messagesDelivered += 1;
    const origin = this.nodes.get(msg.originId);
    const originLabel = origin?.label ?? msg.originId;

    this.protocolState.deliveredByActor[msg.originId] =
      (this.protocolState.deliveredByActor[msg.originId] ?? 0) + 1;
    this.protocolState.deliveredToTarget[hopTarget.id] =
      (this.protocolState.deliveredToTarget[hopTarget.id] ?? 0) + 1;
    const pairKey = `${msg.originId}->${hopTarget.id}:${msg.kind}`;
    this.protocolState.deliveredByPairAndKind[pairKey] =
      (this.protocolState.deliveredByPairAndKind[pairKey] ?? 0) + 1;
    if ((msg.hops ?? 1) >= 2) {
      this.protocolState.multiHopDeliveredPairs[pairKey] =
        (this.protocolState.multiHopDeliveredPairs[pairKey] ?? 0) + 1;
    }

    if (!quiet) {
      const isElectionKind =
        msg.kind === 'ELECTION' ||
        msg.kind === 'OK' ||
        msg.kind === 'COORDINATOR' ||
        msg.kind === 'REQUEST_VOTE' ||
        msg.kind === 'REQUEST_VOTE_RESPONSE' ||
        msg.kind === 'APPEND_ENTRIES' ||
        msg.kind === 'APPEND_ENTRIES_RESPONSE';
      const cat: EventCategory = isElectionKind ? 'election' : 'message';
      if (isElectionKind) {
        this.protocolState.electionMessagesDelivered += 1;
      } else {
        this.protocolState.manualMessagesSentOrDelivered += 1;
      }
      const detail =
        msg.kind === 'DATA' && typeof msg.payload?.text === 'string'
          ? ` ("${msg.payload.text}")`
          : '';
      this.logEvent(
        'MESSAGE_DELIVERED',
        cat,
        'success',
        `${msg.kind} delivered: ${originLabel} -> ${hopTarget.label}${detail}`,
        msg.originId,
        hopTarget.id,
        { messageId: msg.id, kind: msg.kind }
      );
    }

    if (msg.kind === 'PING') {
      this.sendMessage(hopTarget.id, msg.originId, 'PONG');
      return;
    }

    if (msg.kind === 'PONG') {
      return;
    }

    if (msg.kind === 'DATA') {
      if (this.driver.submitClientCommand) {
        const rawCmd =
          typeof msg.payload?.command === 'string'
            ? msg.payload.command
            : typeof msg.payload?.text === 'string'
            ? msg.payload.text
            : '';
        if (rawCmd.trim()) {
          this.driver.submitClientCommand(rawCmd, hopTarget.id);
        }
      }
      return;
    }

    this.driver.onProtocolMessage(msg);
  }

  private findDirectLink(a: string, b: string): NetworkLink | undefined {
    for (const link of this.links.values()) {
      if (
        (link.sourceId === a && link.targetId === b) ||
        (link.sourceId === b && link.targetId === a)
      ) {
        return link;
      }
    }
    return undefined;
  }

  private findNextHop(
    fromId: string,
    toId: string
  ): { nextNodeId: string; link: NetworkLink } | null {
    if (fromId === toId) return null;

    const dist = new Map<string, number>();
    const prev = new Map<string, { nodeId: string; link: NetworkLink }>();
    const visited = new Set<string>();

    for (const id of this.nodes.keys()) {
      dist.set(id, Infinity);
    }
    dist.set(fromId, 0);

    while (visited.size < this.nodes.size) {
      let current: string | null = null;
      let bestDist = Infinity;
      for (const [id, d] of dist.entries()) {
        if (!visited.has(id) && d < bestDist) {
          bestDist = d;
          current = id;
        }
      }

      if (current === null || current === toId) break;
      visited.add(current);

      for (const link of this.links.values()) {
        if (!link.enabled) continue;
        const neighborId =
          link.sourceId === current
            ? link.targetId
            : link.targetId === current
              ? link.sourceId
              : null;
        if (!neighborId || visited.has(neighborId)) continue;

        const neighborNode = this.nodes.get(neighborId);
        if (!neighborNode || neighborNode.status !== 'online') continue;

        const alt = bestDist + link.latencyMs;
        if (alt < (dist.get(neighborId) ?? Infinity)) {
          dist.set(neighborId, alt);
          prev.set(neighborId, { nodeId: current, link });
        }
      }
    }

    if (!prev.has(toId)) return null;

    let cursor = toId;
    while (true) {
      const step = prev.get(cursor);
      if (!step) return null;
      if (step.nodeId === fromId) {
        return { nextNodeId: cursor, link: step.link };
      }
      cursor = step.nodeId;
    }
  }

  private executeTask(task: EngineTask): void {
    if (task.type === 'DELIVER_HOP') {
      this.handleDeliverHop(task.message, task.silentLog);
    } else if (task.type === 'PROTOCOL_TIMER') {
      this.driver.onTimer(task.timerKind, task.nodeId, task.epoch, task.token);
    } else if (task.type === 'TRACE_ACTION') {
      const act = task.action;
      switch (act.type) {
        case 'CRASH_NODE':
          this.crashNode(act.nodeId);
          break;
        case 'RESTART_NODE':
          this.restartNode(act.nodeId);
          break;
        case 'DISCONNECT_LINK':
          this.updateLink(act.linkId, { enabled: false });
          break;
        case 'RECONNECT_LINK':
          this.updateLink(act.linkId, { enabled: true });
          break;
        case 'CHANGE_PACKET_LOSS':
          this.updateLink(act.linkId, { dropProbability: act.dropProbability });
          break;
        case 'CHANGE_LATENCY':
          this.updateLink(act.linkId, { latencyMs: act.latencyMs });
          break;
        case 'TRIGGER_ELECTION':
          this.triggerElection(act.nodeId);
          break;
        case 'SEND_MESSAGE':
          this.sendMessage(act.originId, act.destinationId, act.kind, act.payload);
          break;
        case 'SUBMIT_RAFT_COMMAND':
          this.submitRaftCommand(act.command, act.targetNodeId);
          break;
      }
    }
  }

  private cloneRaftState(raft: RaftNodeState): RaftNodeState {
    return {
      currentTerm: raft.currentTerm,
      votedFor: raft.votedFor,
      commitIndex: raft.commitIndex,
      lastApplied: raft.lastApplied,
      electionTimeoutMs: raft.electionTimeoutMs,
      votesGranted: [...raft.votesGranted],
      log: raft.log.map((e) => ({ ...e })),
      nextIndex: { ...raft.nextIndex },
      matchIndex: { ...raft.matchIndex },
    };
  }

  private isRaftStateChanged(
    a: RaftNodeState | undefined,
    b: RaftNodeState | undefined
  ): boolean {
    if (!a && !b) return false;
    if (!a || !b) return true;
    if (
      a.currentTerm !== b.currentTerm ||
      a.votedFor !== b.votedFor ||
      a.commitIndex !== b.commitIndex ||
      a.lastApplied !== b.lastApplied ||
      a.electionTimeoutMs !== b.electionTimeoutMs ||
      a.votesGranted.length !== b.votesGranted.length ||
      a.log.length !== b.log.length
    ) {
      return true;
    }
    for (let i = 0; i < a.log.length; i++) {
      if (
        a.log[i].index !== b.log[i].index ||
        a.log[i].term !== b.log[i].term ||
        a.log[i].command !== b.log[i].command
      ) {
        return true;
      }
    }
    for (let i = 0; i < a.votesGranted.length; i++) {
      if (a.votesGranted[i] !== b.votesGranted[i]) return true;
    }
    return false;
  }

  // --- Immutable UI Snapshot ---

  getSnapshot(): SimulationSnapshot {
    const leaderNode = Array.from(this.nodes.values()).find(
      (n) => n.status === 'online' && n.role === 'leader'
    );
    this.metrics.currentLeaderId = leaderNode?.id ?? null;
    this.metrics.inFlightCount = this.inFlight.size;

    let nodesListChanged = this.cachedNodesList.length !== this.nodes.size;
    const nextNodes: VirtualNode[] = [];
    let nIdx = 0;
    for (const n of this.nodes.values()) {
      const prev = this.cachedNodeCopies.get(n.id);
      const changed =
        !prev ||
        prev.label !== n.label ||
        prev.deviceType !== n.deviceType ||
        prev.priority !== n.priority ||
        prev.status !== n.status ||
        prev.role !== n.role ||
        prev.leaderId !== n.leaderId ||
        prev.electionEpoch !== n.electionEpoch ||
        prev.electionState !== n.electionState ||
        prev.lastHeartbeatAt !== n.lastHeartbeatAt ||
        prev.position.x !== n.position.x ||
        prev.position.y !== n.position.y ||
        prev.messagesSent !== n.messagesSent ||
        prev.messagesReceived !== n.messagesReceived ||
        this.isRaftStateChanged(prev.raft, n.raft);

      const snapshotNode: VirtualNode = changed
        ? {
            ...n,
            position: { ...n.position },
            ...(n.raft ? { raft: this.cloneRaftState(n.raft) } : { raft: undefined }),
          }
        : prev;
      if (changed) {
        this.cachedNodeCopies.set(n.id, snapshotNode);
      }
      if (!nodesListChanged && this.cachedNodesList[nIdx] !== snapshotNode) {
        nodesListChanged = true;
      }
      nextNodes.push(snapshotNode);
      nIdx += 1;
    }
    if (nodesListChanged) {
      this.cachedNodesList = nextNodes;
    }

    let linksListChanged = this.cachedLinksList.length !== this.links.size;
    const nextLinks: NetworkLink[] = [];
    let lIdx = 0;
    for (const l of this.links.values()) {
      const prev = this.cachedLinkCopies.get(l.id);
      const changed =
        !prev ||
        prev.sourceId !== l.sourceId ||
        prev.targetId !== l.targetId ||
        prev.latencyMs !== l.latencyMs ||
        prev.dropProbability !== l.dropProbability ||
        prev.enabled !== l.enabled;

      const snapshotLink = changed ? { ...l } : prev;
      if (changed) {
        this.cachedLinkCopies.set(l.id, snapshotLink);
      }
      if (!linksListChanged && this.cachedLinksList[lIdx] !== snapshotLink) {
        linksListChanged = true;
      }
      nextLinks.push(snapshotLink);
      lIdx += 1;
    }
    if (linksListChanged) {
      this.cachedLinksList = nextLinks;
    }

    if (this.eventsDirty) {
      this.cachedEvents = [...this.events];
      this.eventsDirty = false;
    }
    if (this.milestonesDirty) {
      this.cachedMilestoneEvents = [...this.milestoneEvents];
      this.milestonesDirty = false;
    }

    return {
      algorithm: this.protocolId,
      simTimeMs: Math.round(this.simTimeMs),
      runStatus: this.runStatus,
      seed: this.seed,
      nodes: this.cachedNodesList,
      links: this.cachedLinksList,
      inFlightMessages: Array.from(this.inFlight.values()).map((m) => ({
        ...m,
      })),
      events: this.cachedEvents,
      milestoneEvents: this.cachedMilestoneEvents,
      protocolState: {
        ...this.protocolState,
        deliveredByActor: { ...this.protocolState.deliveredByActor },
        deliveredToTarget: { ...this.protocolState.deliveredToTarget },
        deliveredByPairAndKind: { ...this.protocolState.deliveredByPairAndKind },
        multiHopDeliveredPairs: { ...this.protocolState.multiHopDeliveredPairs },
      },
      metrics: { ...this.metrics },
      protocolConfig: { ...this.protocolConfig },
      queuedEventCount: this.queue.size,
    };
  }
}
