import { describe, expect, it } from 'vitest';
import {
  getFaultTraceMetadata,
  SimulationEngine,
  validateAndParseFaultTrace,
} from '../index';
import { useSimulationStore } from '../../store/useSimulationStore';

describe('Deterministic Fault Trace Export & Replay', () => {
  it('reproduces the exact ordered event sequence across all 6 fault action types', () => {
    const liveEngine = new SimulationEngine(1337);
    liveEngine.loadPreset('mesh');
    liveEngine.start();

    // T=0: trigger election
    liveEngine.triggerElection('n1');

    // T=1500ms: modify latency & probabilistic packet loss
    liveEngine.advanceBy(1500);
    liveEngine.updateLink('l1-5', { latencyMs: 320 });
    liveEngine.updateLink('l2-3', { dropProbability: 0.45 });

    // T=3000ms: crash leader n5
    liveEngine.advanceBy(1500);
    liveEngine.crashNode('n5');

    // T=6500ms: disconnect link & send DATA message
    liveEngine.advanceBy(3500);
    liveEngine.updateLink('l3-4', { enabled: false });
    liveEngine.sendMessage('n1', 'n2', 'DATA', { text: 'trace-msg' });

    // T=7000ms: reconnect link & restart n5, advance to T=10500ms
    liveEngine.advanceBy(500);
    liveEngine.updateLink('l3-4', { enabled: true });
    liveEngine.restartNode('n5');
    liveEngine.advanceBy(3500);

    const liveSnap = liveEngine.getSnapshot();
    const trace = liveEngine.exportFaultTrace('bully', 'mesh');
    const json = JSON.stringify(trace);

    // Check required schema fields & ensure no animation frame fields leaked into trace
    expect(trace.traceVersion).toBe('1.0');
    expect(trace.simulationVersion).toBe('0.1.0');
    expect(trace.seed).toBe(1337);
    expect(trace.algorithm).toBe('bully');
    expect(trace.initialConfiguration.nodes).toHaveLength(5);
    expect(trace.initialConfiguration.links).toHaveLength(10);
    expect(json).not.toContain('inFlightMessages');
    expect(json).not.toContain('deliverAt');

    const actionTypes = trace.actions.map((a) => a.type);
    expect(actionTypes).toEqual([
      'TRIGGER_ELECTION',
      'CHANGE_LATENCY',
      'CHANGE_PACKET_LOSS',
      'CRASH_NODE',
      'DISCONNECT_LINK',
      'SEND_MESSAGE',
      'RECONNECT_LINK',
      'RESTART_NODE',
    ]);

    const meta = getFaultTraceMetadata(trace);
    expect(meta.actionCount).toBe(8);
    expect(meta.durationMs).toBe(7000);

    // Replay into an independent engine with a different initial constructor seed
    const replayEngine = new SimulationEngine(999);
    replayEngine.loadFaultTrace(json, true);
    replayEngine.advanceBy(10500);
    const replaySnap1 = replayEngine.getSnapshot();

    // Filter out the initial "Loaded ..." system log wording differences while asserting identical event timeline
    const projectTimeline = (events: typeof liveSnap.events) =>
      events
        .slice(1)
        .map((e) => ({
          seq: e.sequence,
          t: e.simTimeMs,
          type: e.type,
          summary: e.summary,
          actor: e.actorId ?? null,
          target: e.targetId ?? null,
        }));

    expect(projectTimeline(replaySnap1.events)).toEqual(
      projectTimeline(liveSnap.events)
    );
    expect(replaySnap1.metrics).toEqual(liveSnap.metrics);

    // Reset and replay again -> produces bit-for-bit identical ordered event sequence
    replayEngine.replayLoadedTrace(true);
    replayEngine.advanceBy(10500);
    const replaySnap2 = replayEngine.getSnapshot();
    expect(replaySnap2.events).toEqual(replaySnap1.events);
    expect(replaySnap2.metrics).toEqual(replaySnap1.metrics);
  });

  it('rejects invalid imported traces safely with clear errors', () => {
    expect(validateAndParseFaultTrace('').valid).toBe(false);
    expect(validateAndParseFaultTrace('{bad json').valid).toBe(false);

    const liveEngine = new SimulationEngine(42);
    liveEngine.loadPreset('ring');
    const validTrace = liveEngine.exportFaultTrace();

    // Bad version & out-of-range seed
    const badMeta = validateAndParseFaultTrace({
      ...validTrace,
      traceVersion: '2.0',
      seed: -1,
    });
    expect(badMeta.valid).toBe(false);

    // Unknown nodeId / linkId / bad dropProbability / negative timestamp
    const badActions = validateAndParseFaultTrace({
      ...validTrace,
      actions: [
        { seq: 1, simTimeMs: -10, type: 'CRASH_NODE', nodeId: 'n1' },
        { seq: 2, simTimeMs: 100, type: 'CRASH_NODE', nodeId: 'missing-node' },
        { seq: 3, simTimeMs: 200, type: 'DISCONNECT_LINK', linkId: 'missing-link' },
        {
          seq: 4,
          simTimeMs: 300,
          type: 'CHANGE_PACKET_LOSS',
          linkId: 'l1-2',
          dropProbability: 1.5,
        },
        {
          seq: 5,
          simTimeMs: 250,
          type: 'CHANGE_LATENCY',
          linkId: 'l1-2',
          latencyMs: 5,
        },
      ],
    });
    expect(badActions.valid).toBe(false);
    if (!badActions.valid) {
      expect(badActions.errors.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('supports export, import, and reset-and-replay via Zustand store', () => {
    const store = useSimulationStore.getState();
    store.enterFreePlayground('mesh');
    store.start();
    store.triggerElection('n1');
    for (let i = 0; i < 40; i++) store.tick(60);
    store.crashNode('n5');

    const json = store.exportFaultTraceJson();
    const res = store.importFaultTrace(json, true);
    expect(res.ok).toBe(true);
    expect(useSimulationStore.getState().loadedFaultTrace).not.toBeNull();
    expect(useSimulationStore.getState().simStatus).toBe('running');

    for (let i = 0; i < 120; i++) store.tick(60);
    const replayEvents1 = useSimulationStore
      .getState()
      .snapshot.events.map((e) => `${e.simTimeMs}:${e.type}`);

    expect(store.replayFaultTrace(true)).toBe(true);
    for (let i = 0; i < 120; i++) store.tick(60);
    const replayEvents2 = useSimulationStore
      .getState()
      .snapshot.events.map((e) => `${e.simTimeMs}:${e.type}`);

    expect(replayEvents2).toEqual(replayEvents1);
  });
});
