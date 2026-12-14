export type NodeStatus = 'online' | 'crashed';

export type NodeRole = 'follower' | 'candidate' | 'leader';

export type DeviceType =
  | 'app_server'
  | 'db_server'
  | 'replica_server'
  | 'client'
  | 'request_generator';

export type SimulationRunStatus = 'ready' | 'running' | 'paused';

export type ProtocolAlgorithmId = 'bully' | 'raft';

export type MessageKind =
  | 'PING'
  | 'PONG'
  | 'DATA'
  | 'ELECTION'
  | 'OK'
  | 'COORDINATOR'
  | 'HEARTBEAT'
  | 'REQUEST_VOTE'
  | 'REQUEST_VOTE_RESPONSE'
  | 'APPEND_ENTRIES'
  | 'APPEND_ENTRIES_RESPONSE';

export interface RaftLogEntry {
  index: number;
  term: number;
  command: string;
}

export interface RaftNodeState {
  currentTerm: number;
  votedFor: string | null;
  commitIndex: number;
  lastApplied: number;
  electionTimeoutMs: number;
  votesGranted: string[];
  log: RaftLogEntry[];
  nextIndex: Record<string, number>;
  matchIndex: Record<string, number>;
}

export interface NodePosition {
  x: number;
  y: number;
}

export interface VirtualNode {
  id: string;
  label: string;
  deviceType: DeviceType;
  priority: number;
  status: NodeStatus;
  role: NodeRole;
  leaderId: string | null;
  electionEpoch: number;
  electionState: 'idle' | 'awaiting_ok' | 'awaiting_coordinator';
  lastHeartbeatAt: number | null;
  position: NodePosition;
  messagesSent: number;
  messagesReceived: number;
  raft?: RaftNodeState;
}

export interface NetworkLink {
  id: string;
  sourceId: string;
  targetId: string;
  latencyMs: number;
  dropProbability: number;
  enabled: boolean;
}

export interface NetworkConfiguration {
  presetId: string;
  nodes: VirtualNode[];
  links: NetworkLink[];
  defaultLatencyMs: number;
  defaultDropProbability: number;
}

export interface InFlightMessage {
  id: string;
  originId: string;
  destinationId: string;
  sourceId: string;
  targetId: string;
  linkId: string;
  kind: MessageKind;
  payload?: Record<string, unknown>;
  sentAt: number;
  deliverAt: number;
  sequence: number;
  hops?: number;
}

export type EventCategory = 'message' | 'election' | 'fault' | 'system';

export type EventSeverity = 'info' | 'success' | 'warn' | 'error';

export type SimulationEventType =
  | 'MESSAGE_SENT'
  | 'MESSAGE_DELIVERED'
  | 'MESSAGE_DROPPED'
  | 'NODE_CRASHED'
  | 'NODE_RESTARTED'
  | 'ELECTION_STARTED'
  | 'LEADER_ELECTED'
  | 'LEADER_TIMEOUT'
  | 'LOG_REPLICATED'
  | 'ENTRY_COMMITTED'
  | 'TOPOLOGY_CHANGED'
  | 'SIMULATION_STATE';

export interface SimulationEvent {
  sequence: number;
  simTimeMs: number;
  type: SimulationEventType;
  category: EventCategory;
  severity: EventSeverity;
  actorId?: string;
  targetId?: string;
  summary: string;
  data?: Record<string, unknown>;
}

export interface SimulationMetrics {
  messagesSent: number;
  messagesDelivered: number;
  messagesDropped: number;
  inFlightCount: number;
  electionsStarted: number;
  electionsCompleted: number;
  lastElectionDurationMs: number | null;
  leaderChanges: number;
  crashesCount: number;
  currentLeaderId: string | null;
}

export interface ProtocolConfig {
  heartbeatIntervalMs: number;
  heartbeatTimeoutMs: number;
  electionTimeoutMs: number;
  coordinatorTimeoutMs: number;
  raftHeartbeatIntervalMs: number;
  raftElectionTimeoutMinMs: number;
  raftElectionTimeoutMaxMs: number;
}

export type TraceActionType =
  | 'CRASH_NODE'
  | 'RESTART_NODE'
  | 'DISCONNECT_LINK'
  | 'RECONNECT_LINK'
  | 'CHANGE_PACKET_LOSS'
  | 'CHANGE_LATENCY'
  | 'TRIGGER_ELECTION'
  | 'SEND_MESSAGE'
  | 'SUBMIT_RAFT_COMMAND';

export type FaultTraceAction =
  | { seq: number; simTimeMs: number; type: 'CRASH_NODE'; nodeId: string }
  | { seq: number; simTimeMs: number; type: 'RESTART_NODE'; nodeId: string }
  | { seq: number; simTimeMs: number; type: 'DISCONNECT_LINK'; linkId: string }
  | { seq: number; simTimeMs: number; type: 'RECONNECT_LINK'; linkId: string }
  | {
    seq: number;
    simTimeMs: number;
    type: 'CHANGE_PACKET_LOSS';
    linkId: string;
    dropProbability: number;
  }
  | {
    seq: number;
    simTimeMs: number;
    type: 'CHANGE_LATENCY';
    linkId: string;
    latencyMs: number;
  }
  | { seq: number; simTimeMs: number; type: 'TRIGGER_ELECTION'; nodeId?: string }
  | {
      seq: number;
      simTimeMs: number;
      type: 'SEND_MESSAGE';
      originId: string;
      destinationId: string;
      kind: MessageKind;
      payload?: Record<string, unknown>;
    }
  | {
      seq: number;
      simTimeMs: number;
      type: 'SUBMIT_RAFT_COMMAND';
      command: string;
      targetNodeId?: string;
    };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

export type FaultTraceActionInput = DistributiveOmit<
  FaultTraceAction,
  'seq' | 'simTimeMs'
>;

export interface FaultTraceInitialConfig {
  presetId?: string;
  nodes: Array<
    Pick<VirtualNode, 'id' | 'label' | 'deviceType' | 'priority' | 'position'>
  >;
  links: Array<
    Pick<
      NetworkLink,
      'id' | 'sourceId' | 'targetId' | 'latencyMs' | 'dropProbability' | 'enabled'
    >
  >;
}

export interface FaultTrace {
  traceVersion: '1.0';
  simulationVersion: string;
  seed: number;
  algorithm: 'bully' | 'ring' | 'raft';
  initialConfiguration: FaultTraceInitialConfig;
  actions: FaultTraceAction[];
}

export interface SimulationPreset {
  id: string;
  name: string;
  description: string;
  nodes: Array<{
    id: string;
    label: string;
    priority: number;
    position: NodePosition;
  }>;
  links: Array<{
    id: string;
    sourceId: string;
    targetId: string;
    latencyMs: number;
    dropProbability?: number;
  }>;
}

export interface ProtocolValidationState {
  electionMessagesDelivered: number;
  manualMessagesSentOrDelivered: number;
  droppedDueToLossCount: number;
  droppedSinceLastPartition: number;
  hasPartitioned: boolean;
  hasHealedPartition: boolean;
  lastCrashNodeId: string | null;
  lastRestartNodeId: string | null;
  lastCrashSequence: number | null;
  lastRestartSequence: number | null;
  leaderElectedAfterLastCrash: boolean;
  leaderElectedAfterLastRestart: boolean;
  deliveredByActor: Record<string, number>;
  deliveredToTarget: Record<string, number>;
  deliveredByPairAndKind: Record<string, number>;
  multiHopDeliveredPairs: Record<string, number>;
}

export interface SimulationSnapshot {
  algorithm: ProtocolAlgorithmId;
  simTimeMs: number;
  runStatus: SimulationRunStatus;
  seed: number;
  nodes: VirtualNode[];
  links: NetworkLink[];
  inFlightMessages: InFlightMessage[];
  events: SimulationEvent[];
  milestoneEvents: SimulationEvent[];
  protocolState: ProtocolValidationState;
  metrics: SimulationMetrics;
  protocolConfig: ProtocolConfig;
  queuedEventCount: number;
}
