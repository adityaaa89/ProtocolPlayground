import type {
  EventCategory,
  EventSeverity,
  InFlightMessage,
  MessageKind,
  ProtocolAlgorithmId,
  ProtocolConfig,
  SimulationEventType,
  SimulationMetrics,
  SimulationRunStatus,
  VirtualNode,
} from '../../types/simulation';

/**
 * Host services exposed by SimulationEngine to pluggable consensus protocols.
 * All randomness and timing flow through nextRandom(), getNow(), and scheduleTimer()
 * so protocols stay 100% discrete-event and deterministic.
 */
export interface ProtocolHost {
  getNow(): number;
  nextRandom(): number;
  getRunStatus(): SimulationRunStatus;
  getConfig(): ProtocolConfig;
  getMetrics(): Readonly<SimulationMetrics>;
  getNode(id: string): VirtualNode | undefined;
  getAllNodes(): VirtualNode[];
  sendMessage(
    originId: string,
    destinationId: string,
    kind: MessageKind,
    payload?: Record<string, unknown>,
    opts?: { silentLog?: boolean }
  ): boolean;
  scheduleTimer(
    delayMs: number,
    timerKind: string,
    nodeId: string,
    epochOrTerm: number,
    token?: number
  ): void;
  cancelNodeTimers(nodeId: string, kinds?: string[]): void;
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

export interface ProtocolDriver {
  readonly id: ProtocolAlgorithmId;

  /** Initializes or resets protocol state on all nodes without clearing topology. */
  onReset(): void;

  /** Called when simulation transitions into 'running' state. */
  onSimulationStart(): void;

  /** Initializes protocol state when a new node is added dynamically. */
  onNodeAdded(node: VirtualNode): void;

  /** Updates or triggers failover if needed when a node is removed. */
  onNodeRemoved(
    removedNode: VirtualNode,
    affectedFollowers: VirtualNode[],
    deletedWasLeader: boolean
  ): void;

  /** Called after a new enabled link is added between two nodes. */
  onLinkConnected(
    src: VirtualNode | undefined,
    dst: VirtualNode | undefined
  ): void;

  /** Handles protocol state cleanup when a node crashes. */
  onNodeCrashed(node: VirtualNode, wasLeader: boolean): void;

  /** Handles protocol recovery/discovery when a crashed node restarts. */
  onNodeRestarted(node: VirtualNode): void;

  /** Handles explicit election trigger requests from user/experiments/traces. */
  onTriggerElection(nodeId?: string): void;

  /** Submits a client command/DATA payload to the protocol (if supported). */
  submitClientCommand?(command: string, targetNodeId?: string): boolean;

  /** Handles incoming delivered protocol messages. */
  onProtocolMessage(msg: InFlightMessage): void;

  /** Handles scheduled simulated timers fired by EventQueue. */
  onTimer(
    timerKind: string,
    nodeId: string,
    epochOrTerm: number,
    token?: number
  ): void;
}

export function isServerDevice(node: Pick<VirtualNode, 'deviceType'>): boolean {
  return node.deviceType !== 'client' && node.deviceType !== 'request_generator';
}
