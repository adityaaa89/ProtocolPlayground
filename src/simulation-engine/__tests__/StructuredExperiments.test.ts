import { describe, expect, it } from 'vitest';
import { getGuidedUiHighlights } from '../../components/onboarding/guidedProgress';
import { STRUCTURED_EXPERIMENTS, getExperimentById } from '../../data/experiments';
import { useSimulationStore } from '../../store/useSimulationStore';

describe('Structured Experiments Catalog & Guided Flow', () => {
  it('defines all 6 topic categories with complete intro and step metadata', () => {
    expect(STRUCTURED_EXPERIMENTS).toHaveLength(6);
    expect(STRUCTURED_EXPERIMENTS.map((e) => e.category)).toEqual([
      'NETWORK COMMUNICATION',
      'LEADER ELECTION',
      'CONSENSUS',
      'DATA REPLICATION',
      'FAULT TOLERANCE',
      'RECOVERY',
    ]);
    for (const exp of STRUCTURED_EXPERIMENTS) {
      expect(exp.title.length).toBeGreaterThan(0);
      expect(exp.objective.length).toBeGreaterThan(0);
      expect(exp.shortExplanation.length).toBeGreaterThan(0);
      expect(exp.initialSetup.devices.length).toBeGreaterThan(0);
      expect(exp.steps.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('blocks premature step progression and never fakes completion', () => {
    const store = useSimulationStore.getState();

    store.openExperimentIntro('leader-election');
    expect(useSimulationStore.getState().activeView).toBe('experiment_intro');

    store.launchExperiment('leader-election');
    let state = useSimulationStore.getState();
    expect(state.activeView).toBe('workspace');
    expect(state.guidedStepIndex).toBe(0);
    expect(state.guidedCompleted).toBe(false);
    expect(state.experimentProgress['leader-election']).toBe('in_progress');

    // Step 1 (Observe network) -> allowed because 5 nodes exist
    expect(store.advanceGuidedStep()).toBe(true);
    expect(useSimulationStore.getState().guidedStepIndex).toBe(1);

    // Step 2 (Start the election) -> blocked until simulation starts & election begins
    expect(store.advanceGuidedStep()).toBe(false);
    state = useSimulationStore.getState();
    expect(state.guidedStepIndex).toBe(1);
    expect(state.guidedValidationError).toBeTruthy();
    expect(state.guidedCompleted).toBe(false);
    expect(state.experimentProgress['leader-election']).toBe('in_progress');
  });

  it('verifies all 6 steps of Who Becomes the Leader, repeat, reset, and completion summary', () => {
    const store = useSimulationStore.getState();
    store.launchExperiment('leader-election');

    // Step 1: Observe initial network
    expect(store.advanceGuidedStep()).toBe(true);

    // Step 2: Start & trigger election
    store.start();
    store.triggerElection('n1');
    expect(store.advanceGuidedStep()).toBe(true);
    expect(useSimulationStore.getState().guidedStepIndex).toBe(2);

    // Repeat step -> goes back to Step 2
    store.repeatGuidedStep();
    expect(useSimulationStore.getState().guidedStepIndex).toBe(1);
    expect(store.advanceGuidedStep()).toBe(true);

    // Step 3: Watch election messages (advance slightly so ELECTION/OK deliver)
    for (let i = 0; i < 6; i++) store.tick(60);
    expect(store.advanceGuidedStep()).toBe(true);

    // Step 4: Identify elected leader (wait for COORDINATOR & LEADER_ELECTED)
    for (let i = 0; i < 40; i++) store.tick(60);
    expect(useSimulationStore.getState().snapshot.metrics.currentLeaderId).toBe('n5');
    expect(store.advanceGuidedStep()).toBe(true);

    // Step 5: Crash the leader
    store.crashNode('n5');
    expect(store.advanceGuidedStep()).toBe(true);

    // Step 6: Observe replacement election (cannot complete before replacement leader is elected)
    expect(store.advanceGuidedStep()).toBe(false);
    for (let i = 0; i < 80; i++) store.tick(60);
    expect(useSimulationStore.getState().snapshot.metrics.currentLeaderId).toBe('n4');
    expect(store.advanceGuidedStep()).toBe(true);

    const completedState = useSimulationStore.getState();
    expect(completedState.guidedCompleted).toBe(true);
    expect(completedState.experimentProgress['leader-election']).toBe('completed');

    const summary = getExperimentById('leader-election').buildSummary(
      completedState.snapshot
    );
    expect(summary.whatHappened).toContain('Node-4');
    expect(summary.importantEvents.length).toBeGreaterThan(0);

    // Reset experiment restores Step 1 and fresh 5-node cluster
    store.resetActiveExperiment();
    const resetState = useSimulationStore.getState();
    expect(resetState.guidedStepIndex).toBe(0);
    expect(resetState.guidedCompleted).toBe(false);
    expect(resetState.snapshot.metrics.crashesCount).toBe(0);
  });

  it('aligns UI highlights, store reset, and toolMode reset with active structured experiments', () => {
    const store = useSimulationStore.getState();
    store.enterFreePlayground('mesh');
    store.setToolMode('delete');
    expect(useSimulationStore.getState().toolMode).toBe('delete');

    // Launching Mission 01 resets toolMode back to select
    store.launchExperiment('network-communication');
    let state = useSimulationStore.getState();
    expect(state.toolMode).toBe('select');
    expect(state.playgroundMode).toBe('structured');

    // Advance to Step 2 ('start') -> highlights Start only, never Election
    expect(store.advanceGuidedStep()).toBe(true);
    state = useSimulationStore.getState();
    const step2Highlights = getGuidedUiHighlights({
      guidedMode: state.guidedMode,
      activeExperimentId: state.activeExperimentId,
      guidedStepIndex: state.guidedStepIndex,
      guidedCompleted: state.guidedCompleted,
      snapshot: state.snapshot,
    });
    expect(step2Highlights.startButton).toBe(true);
    expect(step2Highlights.electionButton).toBe(false);

    // Calling top-bar reset() during structured experiment syncs guidedStepIndex back to 0
    store.reset();
    state = useSimulationStore.getState();
    expect(state.guidedStepIndex).toBe(0);
    expect(state.guidedCompleted).toBe(false);

    // Closing and reopening the guided experiment card preserves step and active mission
    expect(store.advanceGuidedStep()).toBe(true);
    expect(useSimulationStore.getState().guidedStepIndex).toBe(1);
    store.closeGuidedExperiment();
    expect(useSimulationStore.getState().guidedMode).toBe(false);
    store.openGuidedExperiment();
    state = useSimulationStore.getState();
    expect(state.guidedMode).toBe(true);
    expect(state.guidedStepIndex).toBe(1);
    expect(state.activeExperimentId).toBe('network-communication');
  });

  it('FIX 6.1: validates Mission 01 (network-communication) multi-hop path and fresh packet-loss drop', () => {
    const store = useSimulationStore.getState();
    store.launchExperiment('network-communication');
    expect(store.advanceGuidedStep()).toBe(true); // Step 1 -> Step 2 (start)

    store.start();
    expect(store.advanceGuidedStep()).toBe(true); // Step 2 -> Step 3 (send)

    // Single-hop c1 -> s1 must NOT satisfy Step 3 (must traverse multi-hop c1 -> s1 -> db1)
    store.sendMessage('c1', 's1', 'PING');
    for (let i = 0; i < 10; i++) store.tick(60);
    expect(store.advanceGuidedStep()).toBe(false);

    // Also inject an earlier drop before finishing Step 3 to verify Step 4 ignores prior drops
    const firstLink = useSimulationStore.getState().snapshot.links[0];
    store.updateLink(firstLink.id, { dropProbability: 1 });
    store.sendMessage('c1', 's1', 'DATA', { text: 'early-drop' });
    expect(useSimulationStore.getState().snapshot.protocolState.droppedDueToLossCount).toBe(1);

    // Restore link to 0% drop, send multi-hop PING c1 -> db1 -> Step 3 passes
    store.updateLink(firstLink.id, { dropProbability: 0 });
    store.sendMessage('c1', 'db1', 'PING');
    for (let i = 0; i < 20; i++) store.tick(60);
    expect(store.advanceGuidedStep()).toBe(true); // Step 3 -> Step 4 (loss)

    // Prior drop in Step 3 must NOT pass Step 4 while dropProbability is 0 (or before a new drop)
    expect(store.advanceGuidedStep()).toBe(false);

    // Disconnecting link with 0% dropProbability must NOT pass Step 4
    store.updateLink(firstLink.id, { enabled: false });
    store.sendMessage('c1', 'db1', 'DATA', { text: 'disabled-drop' });
    expect(store.advanceGuidedStep()).toBe(false);

    // Re-enable link, configure packet loss = 100%, and trigger drop during Step 4
    store.updateLink(firstLink.id, { enabled: true, dropProbability: 1 });
    store.sendMessage('c1', 'db1', 'DATA', { text: 'loss-drop' });
    expect(store.advanceGuidedStep()).toBe(true);
    expect(useSimulationStore.getState().guidedCompleted).toBe(true);
  });

  it('FIX 6.2/6.3: requires specified nodes (Node-5/Node-4) in leader-election and consensus-under-failure', () => {
    const store = useSimulationStore.getState();
    store.launchExperiment('consensus-under-failure');
    expect(store.advanceGuidedStep()).toBe(true); // Step 1 -> Step 2 (elect)

    store.start();
    store.triggerElection('n1');
    for (let i = 0; i < 45; i++) store.tick(60);
    expect(useSimulationStore.getState().snapshot.metrics.currentLeaderId).toBe('n5');
    expect(store.advanceGuidedStep()).toBe(true); // Step 2 -> Step 3 (double-crash)

    // Crashing wrong lower-priority nodes n1 & n2 must NOT pass Step 3
    store.crashNode('n1');
    store.crashNode('n2');
    expect(store.advanceGuidedStep()).toBe(false);

    // Restart n1 & n2, crash required top two n5 & n4, wait for n3 convergence
    store.restartNode('n1');
    store.restartNode('n2');
    store.crashNode('n5');
    store.crashNode('n4');
    expect(store.advanceGuidedStep()).toBe(true); // Step 3 -> Step 4 (converge)

    // Step 4 blocked until surviving nodes agree on Node-3 (P30)
    expect(store.advanceGuidedStep()).toBe(false);
    for (let i = 0; i < 90; i++) store.tick(60);
    expect(useSimulationStore.getState().snapshot.metrics.currentLeaderId).toBe('n3');
    expect(store.advanceGuidedStep()).toBe(true);
    expect(useSimulationStore.getState().guidedCompleted).toBe(true);
  });

  it('FIX 6.4: enforces Primary-1 write then Replica-1 & Replica-2 replication in data-replication', () => {
    const store = useSimulationStore.getState();
    store.launchExperiment('data-replication');
    expect(store.advanceGuidedStep()).toBe(true); // Step 1 -> Step 2 (start)

    store.start();
    expect(store.advanceGuidedStep()).toBe(true); // Step 2 -> Step 3 (write)

    // Client PING to Primary-1 must NOT satisfy Step 3 (requires WRITE/DATA)
    store.sendMessage('c1', 's1', 'PING');
    for (let i = 0; i < 10; i++) store.tick(60);
    expect(store.advanceGuidedStep()).toBe(false);

    // Client DATA/WRITE to Primary-1 satisfies Step 3
    store.sendMessage('c1', 's1', 'DATA', { text: 'WRITE k=1' });
    for (let i = 0; i < 10; i++) store.tick(60);
    expect(store.advanceGuidedStep()).toBe(true); // Step 3 -> Step 4 (replicate)

    // Sending only to r1 is not enough; both r1 & r2 must receive DATA from s1
    store.sendMessage('s1', 'r1', 'DATA', { text: 'REP k=1' });
    for (let i = 0; i < 10; i++) store.tick(60);
    expect(store.advanceGuidedStep()).toBe(false);

    store.sendMessage('s1', 'r2', 'DATA', { text: 'REP k=1' });
    for (let i = 0; i < 15; i++) store.tick(60);
    expect(store.advanceGuidedStep()).toBe(true);
    expect(useSimulationStore.getState().guidedCompleted).toBe(true);
  });

  it('FIX 6.5/6.6: validates partition-drop timing in Exp 05 and n5/n4/n5 sequence in Exp 06', () => {
    const store = useSimulationStore.getState();

    // --- Experiment 05: fault-tolerance-partition ---
    store.launchExperiment('fault-tolerance-partition');
    store.start();
    store.triggerElection('n1');
    for (let i = 0; i < 45; i++) store.tick(60);
    expect(store.advanceGuidedStep()).toBe(true); // Step 1 -> Step 2 (partition)

    store.partitionNetwork();
    expect(store.advanceGuidedStep()).toBe(true); // Step 2 -> Step 3 (observe-drops)

    // Before any post-partition drop occurs, Step 3 stays pending
    expect(store.advanceGuidedStep()).toBe(false);
    store.sendMessage('n1', 'n2', 'PING');
    expect(store.advanceGuidedStep()).toBe(true); // Step 3 -> Step 4 (heal)

    // Cannot complete Step 4 until links are healed
    expect(store.advanceGuidedStep()).toBe(false);
    store.healPartition();
    expect(store.advanceGuidedStep()).toBe(true);
    expect(useSimulationStore.getState().guidedCompleted).toBe(true);

    // --- Experiment 06: recovery-restart ---
    store.launchExperiment('recovery-restart');
    store.start();
    store.triggerElection('n1');
    for (let i = 0; i < 45; i++) store.tick(60);
    expect(store.advanceGuidedStep()).toBe(true); // Step 1 -> Step 2 (crash)

    // Crashing wrong node (n1) must NOT pass Step 2 (requires crashing n5)
    store.crashNode('n1');
    expect(store.advanceGuidedStep()).toBe(false);
    store.restartNode('n1');

    store.crashNode('n5');
    expect(store.advanceGuidedStep()).toBe(true); // Step 2 -> Step 3 (failover)

    for (let i = 0; i < 90; i++) store.tick(60);
    expect(useSimulationStore.getState().snapshot.metrics.currentLeaderId).toBe('n4');
    expect(store.advanceGuidedStep()).toBe(true); // Step 3 -> Step 4 (restart)

    // Restart n5 and wait to reclaim leadership
    store.restartNode('n5');
    expect(store.advanceGuidedStep()).toBe(false);
    for (let i = 0; i < 45; i++) store.tick(60);
    expect(useSimulationStore.getState().snapshot.metrics.currentLeaderId).toBe('n5');
    expect(store.advanceGuidedStep()).toBe(true);
    expect(useSimulationStore.getState().guidedCompleted).toBe(true);
  });
});
