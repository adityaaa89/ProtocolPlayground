import type {
  DeviceType,
  FaultTrace,
  FaultTraceAction,
  FaultTraceInitialConfig,
  MessageKind,
} from '../types/simulation';

export const TRACE_FORMAT_VERSION = '1.0' as const;
export const SIMULATION_ENGINE_VERSION = '0.1.0';

const VALID_ALGORITHMS = new Set(['bully', 'ring', 'raft']);
const VALID_DEVICES = new Set<DeviceType>([
  'app_server',
  'db_server',
  'replica_server',
  'client',
  'request_generator',
]);
const VALID_MESSAGE_KINDS = new Set<MessageKind>([
  'PING',
  'PONG',
  'DATA',
  'ELECTION',
  'OK',
  'COORDINATOR',
  'HEARTBEAT',
  'REQUEST_VOTE',
  'REQUEST_VOTE_RESPONSE',
  'APPEND_ENTRIES',
  'APPEND_ENTRIES_RESPONSE',
]);

export interface FaultTraceMetadata {
  traceVersion: string;
  simulationVersion: string;
  seed: number;
  algorithm: 'bully' | 'ring' | 'raft';
  nodeCount: number;
  linkCount: number;
  actionCount: number;
  durationMs: number;
}

export function getFaultTraceMetadata(trace: FaultTrace): FaultTraceMetadata {
  const durationMs = trace.actions.reduce(
    (max, act) => Math.max(max, act.simTimeMs),
    0
  );
  return {
    traceVersion: trace.traceVersion,
    simulationVersion: trace.simulationVersion,
    seed: trace.seed,
    algorithm: trace.algorithm,
    nodeCount: trace.initialConfiguration.nodes.length,
    linkCount: trace.initialConfiguration.links.length,
    actionCount: trace.actions.length,
    durationMs,
  };
}

export function validateAndParseFaultTrace(
  rawInput: string | unknown
): { valid: true; trace: FaultTrace } | { valid: false; errors: string[] } {
  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { valid: false, errors: ['Trace JSON input is empty.'] };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      return {
        valid: false,
        errors: [
          `Invalid JSON syntax: ${err instanceof Error ? err.message : 'parse error'}`,
        ],
      };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { valid: false, errors: ['Trace root must be a JSON object.'] };
  }

  const obj = parsed as Record<string, unknown>;
  const errors: string[] = [];

  if (obj.traceVersion !== TRACE_FORMAT_VERSION) {
    errors.push(
      `Unsupported traceVersion "${String(obj.traceVersion ?? '')}" (expected "${TRACE_FORMAT_VERSION}").`
    );
  }

  if (
    typeof obj.simulationVersion !== 'string' ||
    obj.simulationVersion.trim().length === 0
  ) {
    errors.push('Missing or invalid simulationVersion.');
  }

  if (
    typeof obj.seed !== 'number' ||
    !Number.isInteger(obj.seed) ||
    obj.seed < 0 ||
    obj.seed > 0xffffffff
  ) {
    errors.push('Invalid seed (expected integer in range 0..4294967295).');
  }

  if (typeof obj.algorithm !== 'string' || !VALID_ALGORITHMS.has(obj.algorithm)) {
    errors.push('Invalid algorithm (expected bully, ring, or raft).');
  }

  const rawConfig = obj.initialConfiguration;
  const nodeIds = new Set<string>();
  const linkIds = new Set<string>();
  const validatedNodes: FaultTraceInitialConfig['nodes'] = [];
  const validatedLinks: FaultTraceInitialConfig['links'] = [];

  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    errors.push('Missing initialConfiguration object.');
  } else {
    const cfg = rawConfig as Record<string, unknown>;
    if (!Array.isArray(cfg.nodes)) {
      errors.push('initialConfiguration.nodes must be an array.');
    } else {
      for (let i = 0; i < cfg.nodes.length; i++) {
        const n = cfg.nodes[i] as Record<string, unknown> | undefined;
        if (!n || typeof n !== 'object') {
          errors.push(`nodes[${i}] must be an object.`);
          continue;
        }
        const id = typeof n.id === 'string' ? n.id.trim() : '';
        if (!id) {
          errors.push(`nodes[${i}].id must be a non-empty string.`);
          continue;
        }
        if (nodeIds.has(id)) {
          errors.push(`Duplicate node id "${id}" in initialConfiguration.`);
          continue;
        }
        nodeIds.add(id);

        const pos = n.position as Record<string, unknown> | undefined;
        const x = pos && typeof pos.x === 'number' && Number.isFinite(pos.x) ? pos.x : 100;
        const y = pos && typeof pos.y === 'number' && Number.isFinite(pos.y) ? pos.y : 100;
        const deviceType =
          typeof n.deviceType === 'string' &&
          VALID_DEVICES.has(n.deviceType as DeviceType)
            ? (n.deviceType as DeviceType)
            : 'app_server';
        const priority =
          typeof n.priority === 'number' && Number.isFinite(n.priority) && n.priority >= 1
            ? Math.round(n.priority)
            : (i + 1) * 10;
        const label =
          typeof n.label === 'string' && n.label.trim().length > 0 ? n.label : id;

        validatedNodes.push({
          id,
          label,
          deviceType,
          priority,
          position: { x, y },
        });
      }
    }

    if (!Array.isArray(cfg.links)) {
      errors.push('initialConfiguration.links must be an array.');
    } else {
      for (let i = 0; i < cfg.links.length; i++) {
        const l = cfg.links[i] as Record<string, unknown> | undefined;
        if (!l || typeof l !== 'object') {
          errors.push(`links[${i}] must be an object.`);
          continue;
        }
        const id = typeof l.id === 'string' ? l.id.trim() : '';
        const sourceId = typeof l.sourceId === 'string' ? l.sourceId.trim() : '';
        const targetId = typeof l.targetId === 'string' ? l.targetId.trim() : '';
        if (!id || linkIds.has(id)) {
          errors.push(`links[${i}].id must be a unique non-empty string.`);
          continue;
        }
        if (!nodeIds.has(sourceId) || !nodeIds.has(targetId) || sourceId === targetId) {
          errors.push(
            `links[${i}] (${id}) references missing or self-loop endpoint.`
          );
          continue;
        }
        const latencyMs =
          typeof l.latencyMs === 'number' && Number.isFinite(l.latencyMs)
            ? Math.max(10, Math.min(5000, Math.round(l.latencyMs)))
            : 120;
        const dropProbability =
          typeof l.dropProbability === 'number' && Number.isFinite(l.dropProbability)
            ? Math.min(1, Math.max(0, l.dropProbability))
            : 0;
        const enabled = typeof l.enabled === 'boolean' ? l.enabled : true;

        linkIds.add(id);
        validatedLinks.push({
          id,
          sourceId,
          targetId,
          latencyMs,
          dropProbability,
          enabled,
        });
      }
    }
  }

  const validatedActions: FaultTraceAction[] = [];
  if (!Array.isArray(obj.actions)) {
    errors.push('actions must be an array.');
  } else {
    let lastTime = 0;
    for (let i = 0; i < obj.actions.length; i++) {
      const a = obj.actions[i] as Record<string, unknown> | undefined;
      if (!a || typeof a !== 'object') {
        errors.push(`actions[${i}] must be an object.`);
        continue;
      }
      if (
        typeof a.simTimeMs !== 'number' ||
        !Number.isFinite(a.simTimeMs) ||
        a.simTimeMs < 0
      ) {
        errors.push(`actions[${i}].simTimeMs must be a finite number >= 0.`);
        continue;
      }
      if (a.simTimeMs < lastTime) {
        errors.push(
          `actions[${i}].simTimeMs (${a.simTimeMs}) must be >= previous action time (${lastTime}).`
        );
        continue;
      }
      lastTime = a.simTimeMs;

      const seq =
        typeof a.seq === 'number' && Number.isInteger(a.seq) && a.seq >= 1
          ? a.seq
          : i + 1;

      switch (a.type) {
        case 'CRASH_NODE':
        case 'RESTART_NODE': {
          if (typeof a.nodeId !== 'string' || !nodeIds.has(a.nodeId)) {
            errors.push(
              `actions[${i}] (${a.type}) references unknown nodeId "${String(a.nodeId ?? '')}".`
            );
          } else {
            validatedActions.push({
              seq,
              simTimeMs: a.simTimeMs,
              type: a.type,
              nodeId: a.nodeId,
            });
          }
          break;
        }
        case 'DISCONNECT_LINK':
        case 'RECONNECT_LINK': {
          if (typeof a.linkId !== 'string' || !linkIds.has(a.linkId)) {
            errors.push(
              `actions[${i}] (${a.type}) references unknown linkId "${String(a.linkId ?? '')}".`
            );
          } else {
            validatedActions.push({
              seq,
              simTimeMs: a.simTimeMs,
              type: a.type,
              linkId: a.linkId,
            });
          }
          break;
        }
        case 'CHANGE_PACKET_LOSS': {
          if (typeof a.linkId !== 'string' || !linkIds.has(a.linkId)) {
            errors.push(`actions[${i}] (CHANGE_PACKET_LOSS) has unknown linkId.`);
          } else if (
            typeof a.dropProbability !== 'number' ||
            !Number.isFinite(a.dropProbability) ||
            a.dropProbability < 0 ||
            a.dropProbability > 1
          ) {
            errors.push(
              `actions[${i}].dropProbability must be within [0, 1].`
            );
          } else {
            validatedActions.push({
              seq,
              simTimeMs: a.simTimeMs,
              type: 'CHANGE_PACKET_LOSS',
              linkId: a.linkId,
              dropProbability: a.dropProbability,
            });
          }
          break;
        }
        case 'CHANGE_LATENCY': {
          if (typeof a.linkId !== 'string' || !linkIds.has(a.linkId)) {
            errors.push(`actions[${i}] (CHANGE_LATENCY) has unknown linkId.`);
          } else if (
            typeof a.latencyMs !== 'number' ||
            !Number.isFinite(a.latencyMs) ||
            a.latencyMs < 10 ||
            a.latencyMs > 5000
          ) {
            errors.push(`actions[${i}].latencyMs must be within [10, 5000].`);
          } else {
            validatedActions.push({
              seq,
              simTimeMs: a.simTimeMs,
              type: 'CHANGE_LATENCY',
              linkId: a.linkId,
              latencyMs: Math.round(a.latencyMs),
            });
          }
          break;
        }
        case 'TRIGGER_ELECTION': {
          if (
            a.nodeId !== undefined &&
            (typeof a.nodeId !== 'string' || !nodeIds.has(a.nodeId))
          ) {
            errors.push(
              `actions[${i}] (TRIGGER_ELECTION) references unknown nodeId.`
            );
          } else {
            validatedActions.push({
              seq,
              simTimeMs: a.simTimeMs,
              type: 'TRIGGER_ELECTION',
              ...(a.nodeId ? { nodeId: a.nodeId } : {}),
            });
          }
          break;
        }
        case 'SEND_MESSAGE': {
          if (
            typeof a.originId !== 'string' ||
            !nodeIds.has(a.originId) ||
            typeof a.destinationId !== 'string' ||
            !nodeIds.has(a.destinationId)
          ) {
            errors.push(
              `actions[${i}] (SEND_MESSAGE) references unknown originId or destinationId.`
            );
          } else if (
            typeof a.kind !== 'string' ||
            !VALID_MESSAGE_KINDS.has(a.kind as MessageKind)
          ) {
            errors.push(`actions[${i}] (SEND_MESSAGE) has invalid message kind.`);
          } else {
            const payload =
              a.payload && typeof a.payload === 'object' && !Array.isArray(a.payload)
                ? ({ ...(a.payload as Record<string, unknown>) } as Record<
                    string,
                    unknown
                  >)
                : undefined;
            validatedActions.push({
              seq,
              simTimeMs: a.simTimeMs,
              type: 'SEND_MESSAGE',
              originId: a.originId,
              destinationId: a.destinationId,
              kind: a.kind as MessageKind,
              ...(payload ? { payload } : {}),
            });
          }
          break;
        }
        case 'SUBMIT_RAFT_COMMAND': {
          if (typeof a.command !== 'string' || a.command.trim().length === 0) {
            errors.push(
              `actions[${i}] (SUBMIT_RAFT_COMMAND) requires non-empty string command.`
            );
          } else if (
            a.targetNodeId !== undefined &&
            (typeof a.targetNodeId !== 'string' || !nodeIds.has(a.targetNodeId))
          ) {
            errors.push(
              `actions[${i}] (SUBMIT_RAFT_COMMAND) references unknown targetNodeId "${String(a.targetNodeId)}".`
            );
          } else {
            validatedActions.push({
              seq,
              simTimeMs: a.simTimeMs,
              type: 'SUBMIT_RAFT_COMMAND',
              command: a.command,
              ...(a.targetNodeId ? { targetNodeId: a.targetNodeId } : {}),
            });
          }
          break;
        }
        default:
          errors.push(`actions[${i}] has unsupported action type "${String(a.type)}".`);
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const presetId =
    rawConfig &&
    typeof (rawConfig as Record<string, unknown>).presetId === 'string'
      ? ((rawConfig as Record<string, unknown>).presetId as string)
      : undefined;

  return {
    valid: true,
    trace: {
      traceVersion: TRACE_FORMAT_VERSION,
      simulationVersion: (obj.simulationVersion as string).trim(),
      seed: obj.seed as number,
      algorithm: obj.algorithm as 'bully' | 'ring' | 'raft',
      initialConfiguration: {
        ...(presetId ? { presetId } : {}),
        nodes: validatedNodes,
        links: validatedLinks,
      },
      actions: validatedActions,
    },
  };
}
