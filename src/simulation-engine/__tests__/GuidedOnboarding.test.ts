import { describe, expect, it } from 'vitest';
import { getGuidedProgress } from '../../components/onboarding/guidedProgress';
import { useSimulationStore } from '../../store/useSimulationStore';

describe('3-Stage Navigation & Guided Experiment Flow', () => {
  it('supports Landing -> Modes -> Free Playground & Structured Experiments transitions', () => {
    const store = useSimulationStore.getState();

    store.navigateToLanding();
    expect(useSimulationStore.getState().activeView).toBe('landing');

    store.navigateToModes();
    expect(useSimulationStore.getState().activeView).toBe('modes');

    store.navigateToExperiments();
    expect(useSimulationStore.getState().activeView).toBe('experiments');

    // Open Free Playground from scratch
    store.enterFreePlayground('custom');
    let state = useSimulationStore.getState();
    expect(state.activeView).toBe('workspace');
    expect(state.playgroundMode).toBe('free');
    expect(state.guidedMode).toBe(false);
    expect(state.snapshot.nodes).toHaveLength(0);

    // Explore sample simulation -> loads 5 nodes, starts, and triggers election
    store.exploreSampleSimulation();
    state = useSimulationStore.getState();
    expect(state.activeView).toBe('workspace');
    expect(state.simStatus).toBe('running');
    expect(state.snapshot.nodes).toHaveLength(5);

    // Start guided experiment -> loads 5 nodes in structured mode with guidedMode=true
    store.startGuidedExperiment();
    state = useSimulationStore.getState();
    expect(state.activeView).toBe('workspace');
    expect(state.playgroundMode).toBe('structured');
    expect(state.guidedMode).toBe(true);
    expect(state.snapshot.nodes).toHaveLength(5);
    expect(state.snapshot.runStatus).toBe('ready');
  });

  it('tracks guided step completion from 0 through 5 as the real simulation progresses', () => {
    const store = useSimulationStore.getState();
    store.startGuidedExperiment();

    // Step 0: Simulation not started
    expect(getGuidedProgress(useSimulationStore.getState().snapshot).activeIndex).toBe(0);

    // Step 1: Start simulation -> awaits leader election
    store.start();
    expect(getGuidedProgress(useSimulationStore.getState().snapshot).activeIndex).toBe(1);

    // Step 2: Elect leader -> awaits test message
    store.triggerElection('n1');
    for (let i = 0; i < 60; i++) store.tick(60);
    expect(useSimulationStore.getState().snapshot.metrics.currentLeaderId).toBe('n5');
    expect(getGuidedProgress(useSimulationStore.getState().snapshot).activeIndex).toBe(2);

    // Step 3: Send test message -> awaits leader crash
    store.sendMessage('n1', 'n2', 'PING');
    for (let i = 0; i < 10; i++) store.tick(60);
    expect(getGuidedProgress(useSimulationStore.getState().snapshot).activeIndex).toBe(3);

    // Step 4: Crash leader -> awaits replacement leader election
    store.crashNode('n5');
    expect(getGuidedProgress(useSimulationStore.getState().snapshot).activeIndex).toBe(4);

    // Step 5: Replacement leader elected -> complete (5)
    for (let i = 0; i < 80; i++) store.tick(60);
    expect(useSimulationStore.getState().snapshot.metrics.currentLeaderId).toBe('n4');
    expect(getGuidedProgress(useSimulationStore.getState().snapshot).activeIndex).toBe(5);
  });
});
