import { describe, expect, it } from 'vitest';
import {
  buildRaftActionDemoTrace,
  RAFT_DEMO_COMMAND,
  RAFT_DEMO_CRASH_AT_MS,
  RAFT_DEMO_PRESET_ID,
  RAFT_DEMO_SEED,
  RAFT_DEMO_WRITE_AT_MS,
} from '../../data/raftDemoScenario';
import { useSimulationStore } from '../../store/useSimulationStore';

describe('Raft in Action Interactive Demo', () => {
  it('builds a deterministic 5-server fault trace for fixed seed=42', () => {
    const traceA = buildRaftActionDemoTrace();
    const traceB = buildRaftActionDemoTrace();

    expect(traceA).toEqual(traceB);
    expect(traceA.algorithm).toBe('raft');
    expect(traceA.seed).toBe(RAFT_DEMO_SEED);
    expect(traceA.initialConfiguration.presetId).toBe(RAFT_DEMO_PRESET_ID);
    expect(traceA.initialConfiguration.nodes).toHaveLength(5);
    expect(traceA.initialConfiguration.links).toHaveLength(10);
    expect(traceA.actions).toHaveLength(2);
    expect(traceA.actions[0]).toMatchObject({
      type: 'SUBMIT_RAFT_COMMAND',
      simTimeMs: RAFT_DEMO_WRITE_AT_MS,
      command: RAFT_DEMO_COMMAND,
    });
    expect(traceA.actions[1]).toMatchObject({
      type: 'CRASH_NODE',
      simTimeMs: RAFT_DEMO_CRASH_AT_MS,
      nodeId: traceA.actions[0].type === 'SUBMIT_RAFT_COMMAND' ? traceA.actions[0].targetNodeId : undefined,
    });
  });

  it('progresses deterministically through election, client write, replication, commit, leader crash, and failover', () => {
    const store = useSimulationStore.getState();
    store.launchRaftDemo();

    let state = useSimulationStore.getState();
    expect(state.activeView).toBe('workspace');
    expect(state.raftDemoMode).toBe(true);
    expect(state.liveDemoMode).toBe(false);
    expect(state.algorithm).toBe('raft');
    expect(state.snapshot.algorithm).toBe('raft');
    expect(state.snapshot.seed).toBe(RAFT_DEMO_SEED);
    expect(state.simStatus).toBe('running');

    const advanceSimulatedMs = (ms: number) => {
      // With visualPace=0.5, 1 tick(40ms) advances 20ms simulated time
      const ticks = Math.ceil(ms / 20);
      for (let i = 0; i < ticks; i++) {
        useSimulationStore.getState().tick(40);
      }
    };

    // Stage 1: Initial Term 1 leader election completes before 2200ms
    advanceSimulatedMs(2000);
    state = useSimulationStore.getState();
    const firstLeaderId = state.snapshot.metrics.currentLeaderId;
    expect(firstLeaderId).toBeTruthy();
    const firstLeader = state.snapshot.nodes.find((n) => n.id === firstLeaderId)!;
    expect(firstLeader.raft?.currentTerm).toBeGreaterThanOrEqual(1);

    // Stage 2-4: Client write at 2200ms -> replication -> majority commit before 3600ms
    advanceSimulatedMs(1200);
    state = useSimulationStore.getState();
    const committedFollowers = state.snapshot.nodes.filter(
      (n) =>
        (n.raft?.commitIndex ?? 0) >= 1 &&
        n.raft?.log[0]?.command === RAFT_DEMO_COMMAND
    );
    expect(committedFollowers.length).toBeGreaterThanOrEqual(3);

    // Stage 5: Leader crash at 3600ms -> failover to a new Term 2 leader with committed entry preserved
    advanceSimulatedMs(3600);
    state = useSimulationStore.getState();
    const crashedNode = state.snapshot.nodes.find((n) => n.id === firstLeaderId)!;
    expect(crashedNode.status).toBe('crashed');
    const newLeaderId = state.snapshot.metrics.currentLeaderId;
    expect(newLeaderId).toBeTruthy();
    expect(newLeaderId).not.toBe(firstLeaderId);
    const newLeader = state.snapshot.nodes.find((n) => n.id === newLeaderId)!;
    expect(newLeader.raft!.currentTerm).toBeGreaterThan(firstLeader.raft!.currentTerm);
    expect(newLeader.raft!.log[0]?.command).toBe(RAFT_DEMO_COMMAND);
    expect(state.snapshot.protocolState.leaderElectedAfterLastCrash).toBe(true);

    // Controls: Pause, Step, Reset (paused at T=0), and Replay (restarts at T=0)
    store.pause();
    expect(useSimulationStore.getState().simStatus).toBe('paused');
    const timeBeforeStep = useSimulationStore.getState().snapshot.simTimeMs;
    store.step();
    expect(useSimulationStore.getState().snapshot.simTimeMs).toBeGreaterThanOrEqual(
      timeBeforeStep
    );

    store.resetRaftDemo(false);
    let resetState = useSimulationStore.getState();
    expect(resetState.snapshot.simTimeMs).toBe(0);
    expect(resetState.simStatus).toBe('ready');
    expect(resetState.raftDemoMode).toBe(true);

    store.resetRaftDemo(true);
    resetState = useSimulationStore.getState();
    expect(resetState.snapshot.simTimeMs).toBe(0);
    expect(resetState.simStatus).toBe('running');

    // Shareable URL preserves demo=raft & reproduces Raft in Action cleanly
    const shared = resetState.getShareableScenarioUrl();
    expect(shared.hash).toContain('algorithm=raft');
    expect(shared.hash).toContain('demo=raft');
    expect(shared.hash).toContain('seed=42');

    store.enterFreePlayground('mesh');
    expect(useSimulationStore.getState().raftDemoMode).toBe(false);

    const restored = store.loadScenarioFromHash(shared.hash);
    expect(restored.applied).toBe(true);
    expect(restored.warnings).toHaveLength(0);
    expect(useSimulationStore.getState().raftDemoMode).toBe(true);
    expect(useSimulationStore.getState().algorithm).toBe('raft');

    // Reset clean state
    store.setAlgorithm('bully');
    store.enterFreePlayground('mesh');
  });
});
