import { describe, expect, it } from 'vitest';
import { useSimulationStore } from '../../store/useSimulationStore';

describe('Protocol Playground MVP End-to-End Flow', () => {
  it('executes full 10-step cluster lifecycle and clean reset through Zustand store', () => {
    const store = useSimulationStore.getState();

    // 1. Create a blank network
    store.clearNetwork();
    expect(useSimulationStore.getState().snapshot.nodes).toHaveLength(0);
    expect(useSimulationStore.getState().snapshot.links).toHaveLength(0);

    // 2. Add five server nodes with non-overlapping coordinates & unique priorities
    const ids = [
      store.addNode(),
      store.addNode(),
      store.addNode(),
      store.addNode(),
      store.addNode(),
    ];
    let snap = useSimulationStore.getState().snapshot;
    expect(snap.nodes).toHaveLength(5);

    const uniquePriorities = new Set(snap.nodes.map((n) => n.priority));
    expect(uniquePriorities.size).toBe(5);

    const uniquePositions = new Set(
      snap.nodes.map((n) => `${n.position.x},${n.position.y}`)
    );
    expect(uniquePositions.size).toBe(5);

    // 3. Connect them into a network (ring + cross link)
    for (let i = 0; i < ids.length; i++) {
      store.addLink(ids[i], ids[(i + 1) % ids.length], 100);
    }
    store.addLink(ids[0], ids[2], 120);
    expect(useSimulationStore.getState().snapshot.links).toHaveLength(6);

    // 4. Start simulation
    store.start();
    expect(useSimulationStore.getState().simStatus).toBe('running');

    // 5. Elect a leader
    store.triggerElection(ids[0]);
    for (let i = 0; i < 60; i++) {
      store.tick(60);
    }
    snap = useSimulationStore.getState().snapshot;
    const highestNode = [...snap.nodes].sort((a, b) => b.priority - a.priority)[0];
    expect(snap.metrics.currentLeaderId).toBe(highestNode.id);

    // 6. Send messages (PING -> PONG + DATA)
    const sentBefore = snap.metrics.messagesSent;
    store.sendMessage(ids[0], ids[1], 'PING');
    store.sendMessage(ids[1], ids[2], 'DATA', { text: 'mvp-check' });
    for (let i = 0; i < 10; i++) {
      store.tick(60);
    }
    snap = useSimulationStore.getState().snapshot;
    expect(snap.metrics.messagesSent).toBeGreaterThanOrEqual(sentBefore + 3);
    expect(
      snap.events.some(
        (e) => e.type === 'MESSAGE_DELIVERED' && e.summary.includes('mvp-check')
      )
    ).toBe(true);

    // 7. Crash the leader
    store.crashNode(highestNode.id);
    expect(
      useSimulationStore
        .getState()
        .snapshot.nodes.find((n) => n.id === highestNode.id)?.status
    ).toBe('crashed');

    // 8. Elect a replacement
    for (let i = 0; i < 80; i++) {
      store.tick(60);
    }
    snap = useSimulationStore.getState().snapshot;
    const secondHighest = [...snap.nodes]
      .filter((n) => n.id !== highestNode.id)
      .sort((a, b) => b.priority - a.priority)[0];
    expect(snap.metrics.currentLeaderId).toBe(secondHighest.id);

    // 9. Restart the crashed node
    store.restartNode(highestNode.id);
    for (let i = 0; i < 60; i++) {
      store.tick(60);
    }
    snap = useSimulationStore.getState().snapshot;
    expect(snap.metrics.currentLeaderId).toBe(highestNode.id);

    // 10. Inspect event log ordering and contents
    const events = snap.events;
    for (let i = 1; i < events.length; i++) {
      expect(events[i].sequence).toBeGreaterThan(events[i - 1].sequence);
      expect(events[i].simTimeMs).toBeGreaterThanOrEqual(events[i - 1].simTimeMs);
    }
    expect(events.some((e) => e.type === 'NODE_CRASHED')).toBe(true);
    expect(events.some((e) => e.type === 'NODE_RESTARTED')).toBe(true);
    expect(events.some((e) => e.type === 'LEADER_TIMEOUT')).toBe(true);
    expect(events.some((e) => e.type === 'LEADER_ELECTED')).toBe(true);

    // Reset preserves topology and restores clean ready state
    store.reset();
    snap = useSimulationStore.getState().snapshot;
    expect(snap.runStatus).toBe('ready');
    expect(snap.simTimeMs).toBe(0);
    expect(snap.nodes).toHaveLength(5);
    expect(snap.links).toHaveLength(6);
    expect(snap.metrics.messagesSent).toBe(0);
    expect(snap.metrics.currentLeaderId).toBeNull();
  });

  it('runs deterministic 1-click Live Demo from launch through leader crash failover, reset, and explore', () => {
    const store = useSimulationStore.getState();

    // Launch Live Demo -> opens 5-node mesh, starts simulation in slow-motion clarity (0.25x), puts ELECTION packets in-flight immediately
    store.launchLiveDemo();
    let state = useSimulationStore.getState();
    expect(state.activeView).toBe('workspace');
    expect(state.playgroundMode).toBe('free');
    expect(state.liveDemoMode).toBe(true);
    expect(state.simStatus).toBe('running');
    expect(state.visualPace).toBe(0.25);
    expect(state.snapshot.seed).toBe(42);
    expect(state.snapshot.nodes).toHaveLength(5);
    expect(state.snapshot.links).toHaveLength(10);
    expect(state.snapshot.inFlightMessages.length).toBeGreaterThan(0);

    // Run initial deterministic election (at 0.25x visualPace, 80ms wall delta advances 20ms sim time per tick)
    for (let i = 0; i < 180; i++) {
      store.tick(80);
    }
    state = useSimulationStore.getState();
    expect(state.snapshot.metrics.currentLeaderId).toBe('n5');
    expect(state.snapshot.metrics.electionsCompleted).toBeGreaterThanOrEqual(1);
    const firstRunEvents = state.snapshot.events.map((e) => `${e.simTimeMs}:${e.type}`);

    // Crash leader n5 -> triggers failover replacement election -> Node-4 (P40) elected
    store.crashNode('n5');
    for (let i = 0; i < 240; i++) {
      store.tick(80);
    }
    state = useSimulationStore.getState();
    expect(state.snapshot.metrics.currentLeaderId).toBe('n4');
    expect(state.snapshot.protocolState.leaderElectedAfterLastCrash).toBe(true);

    // Resetting Live Demo (via reset() or resetLiveDemo()) reproduces identical election timeline
    store.reset();
    state = useSimulationStore.getState();
    expect(state.liveDemoMode).toBe(true);
    expect(state.snapshot.simTimeMs).toBe(0);
    expect(state.snapshot.metrics.crashesCount).toBe(0);
    expect(state.snapshot.inFlightMessages.length).toBeGreaterThan(0);

    for (let i = 0; i < 180; i++) {
      store.tick(80);
    }
    state = useSimulationStore.getState();
    expect(state.snapshot.metrics.currentLeaderId).toBe('n5');
    expect(state.snapshot.events.map((e) => `${e.simTimeMs}:${e.type}`)).toEqual(
      firstRunEvents
    );

    // Explore the Simulation dismisses the demo card and restores 1x visualPace cleanly
    store.exploreFromLiveDemo();
    state = useSimulationStore.getState();
    expect(state.liveDemoMode).toBe(false);
    expect(state.visualPace).toBe(1);
    expect(state.activeView).toBe('workspace');
    expect(state.playgroundMode).toBe('free');
    expect(state.snapshot.nodes).toHaveLength(5);
  });
});
