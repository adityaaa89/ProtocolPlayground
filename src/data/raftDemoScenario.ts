import { SIMULATION_PRESETS } from '../simulation-engine/presets';
import { SimulationEngine } from '../simulation-engine/SimulationEngine';
import {
  SIMULATION_ENGINE_VERSION,
  TRACE_FORMAT_VERSION,
} from '../simulation-engine/faultTrace';
import type { FaultTrace } from '../types/simulation';

export const RAFT_DEMO_SEED = 42;
export const RAFT_DEMO_PRESET_ID = 'mesh' as const;
export const RAFT_DEMO_COMMAND = 'SET cluster=ready';
export const RAFT_DEMO_WRITE_AT_MS = 2200;
export const RAFT_DEMO_CRASH_AT_MS = 3600;

let cachedDemoTrace: FaultTrace | null = null;

/**
 * Resolves the deterministic Term-1 Raft leader for seed=42 on the 5-server mesh
 * using the real simulation engine, then builds a reproducible FaultTrace that
 * demonstrates leader election -> client write -> replication -> commit -> crash & failover.
 */
export function buildRaftActionDemoTrace(): FaultTrace {
  if (cachedDemoTrace) {
    return {
      ...cachedDemoTrace,
      initialConfiguration: {
        ...cachedDemoTrace.initialConfiguration,
        nodes: cachedDemoTrace.initialConfiguration.nodes.map((n) => ({
          ...n,
          position: { ...n.position },
        })),
        links: cachedDemoTrace.initialConfiguration.links.map((l) => ({ ...l })),
      },
      actions: cachedDemoTrace.actions.map((a) => ({ ...a })),
    };
  }

  const probe = new SimulationEngine(RAFT_DEMO_SEED, 'raft');
  probe.loadPreset(RAFT_DEMO_PRESET_ID);
  probe.start();
  probe.advanceBy(RAFT_DEMO_WRITE_AT_MS - 100);
  const initialLeaderId = probe.getSnapshot().metrics.currentLeaderId ?? 'n1';

  const preset =
    SIMULATION_PRESETS.find((p) => p.id === RAFT_DEMO_PRESET_ID) ??
    SIMULATION_PRESETS[0];

  cachedDemoTrace = {
    traceVersion: TRACE_FORMAT_VERSION,
    simulationVersion: SIMULATION_ENGINE_VERSION,
    seed: RAFT_DEMO_SEED,
    algorithm: 'raft',
    initialConfiguration: {
      presetId: preset.id,
      nodes: preset.nodes.map((n) => ({
        id: n.id,
        label: n.label,
        deviceType: 'app_server',
        priority: n.priority,
        position: { ...n.position },
      })),
      links: preset.links.map((l) => ({
        id: l.id,
        sourceId: l.sourceId,
        targetId: l.targetId,
        latencyMs: l.latencyMs,
        dropProbability: l.dropProbability ?? 0,
        enabled: true,
      })),
    },
    actions: [
      {
        seq: 1,
        simTimeMs: RAFT_DEMO_WRITE_AT_MS,
        type: 'SUBMIT_RAFT_COMMAND',
        command: RAFT_DEMO_COMMAND,
        targetNodeId: initialLeaderId,
      },
      {
        seq: 2,
        simTimeMs: RAFT_DEMO_CRASH_AT_MS,
        type: 'CRASH_NODE',
        nodeId: initialLeaderId,
      },
    ],
  };

  return buildRaftActionDemoTrace();
}
