import { describe, expect, it } from 'vitest';
import { getFrameClock } from '../../store/frameClock';
import { useSimulationStore } from '../../store/useSimulationStore';

describe('Simulation Clock, Speed Multipliers, and Packet Animation Timing', () => {
  const setupTwoNodeLink = (latencyMs: number) => {
    const store = useSimulationStore.getState();
    store.enterFreePlayground('custom');
    store.setVisualPace(1);
    const a = store.addNode({ x: 100, y: 100 }, 'app_server');
    const b = store.addNode({ x: 400, y: 100 }, 'db_server');
    store.addLink(a, b, latencyMs);
    return { store, a, b };
  };

  it('scales simulated time accurately at 0.5x, 1x, 2x, and 4x', () => {
    const cases: Array<{ speed: number; realMsForOneSimSec: number }> = [
      { speed: 0.5, realMsForOneSimSec: 2000 },
      { speed: 1, realMsForOneSimSec: 1000 },
      { speed: 2, realMsForOneSimSec: 500 },
      { speed: 4, realMsForOneSimSec: 250 },
    ];

    for (const { speed, realMsForOneSimSec } of cases) {
      const { store, a, b } = setupTwoNodeLink(1000);
      store.setSpeed(speed);
      store.start();
      store.sendMessage(a, b, 'DATA', { text: `speed-${speed}` });

      // Advance in small 25ms real-time frames up to 80% of expected real duration
      const stepReal = 25;
      const eightyPctFrames = Math.floor((realMsForOneSimSec * 0.8) / stepReal);
      for (let i = 0; i < eightyPctFrames; i++) {
        store.tick(stepReal);
      }
      expect(useSimulationStore.getState().snapshot.inFlightMessages).toHaveLength(1);
      expect(useSimulationStore.getState().snapshot.metrics.messagesDelivered).toBe(0);

      // Advance remaining frames to reach 100% of expected real duration
      const remainingReal = realMsForOneSimSec - eightyPctFrames * stepReal;
      const tailFrames = Math.ceil(remainingReal / stepReal) + 1;
      for (let i = 0; i < tailFrames; i++) {
        store.tick(stepReal);
      }
      expect(useSimulationStore.getState().snapshot.inFlightMessages).toHaveLength(0);
      expect(useSimulationStore.getState().snapshot.metrics.messagesDelivered).toBe(1);
    }
  });

  it('gives a 100ms simulated message twice the visible travel time at 0.5x vs 1x without teleporting', () => {
    // At 0.5x, 100ms simulated takes 200ms real -> still in flight at 100ms real (50% progress)
    const slow = setupTwoNodeLink(100);
    slow.store.setSpeed(0.5);
    slow.store.start();
    slow.store.sendMessage(slow.a, slow.b, 'DATA', { text: 'slow' });

    for (let i = 0; i < 6; i++) slow.store.tick(16.6667); // ~100ms real -> ~50ms sim
    expect(useSimulationStore.getState().snapshot.inFlightMessages).toHaveLength(1);
    expect(getFrameClock()).toBeGreaterThan(45);
    expect(getFrameClock()).toBeLessThan(55);

    for (let i = 0; i < 7; i++) slow.store.tick(16.6667); // ~216ms real -> >100ms sim
    expect(useSimulationStore.getState().snapshot.metrics.messagesDelivered).toBe(1);

    // At 1x, 100ms simulated takes 100ms real -> delivered by ~105ms real
    const normal = setupTwoNodeLink(100);
    normal.store.setSpeed(1);
    normal.store.start();
    normal.store.sendMessage(normal.a, normal.b, 'DATA', { text: 'normal' });

    for (let i = 0; i < 3; i++) normal.store.tick(16.6667); // ~50ms real -> still in flight
    expect(useSimulationStore.getState().snapshot.inFlightMessages).toHaveLength(1);

    for (let i = 0; i < 4; i++) normal.store.tick(16.6667); // ~116ms real -> delivered
    expect(useSimulationStore.getState().snapshot.metrics.messagesDelivered).toBe(1);
  });

  it('supports Pause freeze, Resume continuation, single-event Step, and Reset clearing packets', () => {
    const { store, a, b } = setupTwoNodeLink(200);
    store.setSpeed(1);
    store.start();

    // Send 2 simultaneous messages -> both tracked separately in deterministic order
    store.sendMessage(a, b, 'DATA', { text: 'first' });
    store.sendMessage(a, b, 'DATA', { text: 'second' });
    let inFlight = useSimulationStore.getState().snapshot.inFlightMessages;
    expect(inFlight).toHaveLength(2);
    expect(inFlight[0].sequence).toBeLessThan(inFlight[1].sequence);

    // Advance 50ms -> Pause freezes clock at ~50ms
    store.tick(50);
    const frozenClock = getFrameClock();
    expect(frozenClock).toBeCloseTo(50, 1);

    store.pause();
    store.tick(50); // Ignored while paused
    store.tick(50);
    expect(getFrameClock()).toBeCloseTo(frozenClock, 1);
    expect(useSimulationStore.getState().snapshot.inFlightMessages).toHaveLength(2);

    // Step advances exactly one event (deliver 'first' at 200ms, leaving 'second' at 200ms)
    store.step();
    expect(useSimulationStore.getState().snapshot.metrics.messagesDelivered).toBe(1);
    expect(useSimulationStore.getState().snapshot.inFlightMessages).toHaveLength(1);

    // Reset clears all in-flight packets and clock
    store.reset();
    expect(useSimulationStore.getState().snapshot.inFlightMessages).toHaveLength(0);
    expect(getFrameClock()).toBe(0);

    // Resume after pause delivers cleanly
    store.sendMessage(a, b, 'DATA', { text: 'resumed' });
    store.start();
    store.tick(50);
    store.pause();
    expect(getFrameClock()).toBeCloseTo(50, 1);
    store.start();
    store.tick(50);
    store.tick(50);
    store.tick(50);
    expect(useSimulationStore.getState().snapshot.metrics.messagesDelivered).toBe(1);
  });
});
