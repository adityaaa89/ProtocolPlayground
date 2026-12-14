import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../SimulationEngine';

describe('Bully Leader Election & Failure Controls', () => {
  it('enforces unique priorities across nodes', () => {
    const engine = new SimulationEngine(1);
    const a = engine.addNode({ id: 'a', label: 'A', priority: 10 });
    const b = engine.addNode({ id: 'b', label: 'B', priority: 10 }); // collides with 10

    expect(a.priority).toBe(10);
    expect(b.priority).not.toBe(a.priority);

    // Updating B to collide with A is rejected
    expect(engine.updateNodeConfig('b', { priority: 10 })).toBe(false);
    expect(engine.getNode('b')?.priority).toBe(b.priority);

    // Updating B to an unused priority succeeds
    expect(engine.updateNodeConfig('b', { priority: 25 })).toBe(true);
    expect(engine.getNode('b')?.priority).toBe(25);
  });

  it('completes initial Bully election with OK, COORDINATOR, and event log entries', () => {
    const engine = new SimulationEngine(42);
    engine.loadPreset('mesh');
    engine.start();

    engine.triggerElection('n1');
    engine.advanceBy(4000);

    const snap = engine.getSnapshot();
    expect(snap.metrics.currentLeaderId).toBe('n5');
    expect(snap.nodes.find((n) => n.id === 'n5')?.role).toBe('leader');

    for (const n of snap.nodes) {
      expect(n.leaderId).toBe('n5');
      if (n.id !== 'n5') {
        expect(n.role).toBe('follower');
      }
    }

    const electionEvents = snap.events.filter((e) => e.category === 'election');
    expect(electionEvents.some((e) => e.type === 'ELECTION_STARTED')).toBe(true);
    expect(electionEvents.some((e) => e.summary.includes('sent ELECTION'))).toBe(true);
    expect(electionEvents.some((e) => e.summary.includes('sent OK'))).toBe(true);
    expect(electionEvents.some((e) => e.summary.includes('sent COORDINATOR'))).toBe(true);
    expect(electionEvents.some((e) => e.type === 'LEADER_ELECTED')).toBe(true);
  });

  it('prevents a crashed node from processing in-flight or new messages', () => {
    const engine = new SimulationEngine(5);
    engine.addNode({ id: 'a', label: 'A', priority: 10 });
    engine.addNode({ id: 'b', label: 'B', priority: 20 });
    engine.addLink('a', 'b', 200);
    engine.start();

    // Send PING while B is online, then crash B before delivery at t=200ms
    expect(engine.sendMessage('a', 'b', 'PING')).toBe(true);
    engine.advanceBy(100);
    engine.crashNode('b');
    engine.advanceBy(300);

    const snap = engine.getSnapshot();
    expect(snap.nodes.find((n) => n.id === 'b')?.messagesReceived).toBe(0);
    expect(snap.nodes.find((n) => n.id === 'a')?.messagesReceived).toBe(0);
    expect(snap.metrics.messagesDropped).toBe(1);
    expect(snap.metrics.messagesDelivered).toBe(0);

    // Sending directly to crashed B drops immediately
    expect(engine.sendMessage('a', 'b', 'DATA', { text: 'ignored' })).toBe(false);
    expect(engine.getSnapshot().metrics.messagesDropped).toBe(2);
  });

  it('detects leader crash via heartbeat timeout and elects replacement leader dynamically', () => {
    const engine = new SimulationEngine(42);
    engine.loadPreset('mesh');
    engine.start();

    // Initial election -> n5 (P50)
    engine.triggerElection('n1');
    engine.advanceBy(3500);
    expect(engine.getSnapshot().metrics.currentLeaderId).toBe('n5');

    // Crash n5 (P50) -> replacement election -> n4 (P40)
    engine.crashNode('n5');
    engine.advanceBy(5000);

    let snap = engine.getSnapshot();
    expect(snap.events.some((e) => e.type === 'LEADER_TIMEOUT')).toBe(true);
    expect(snap.metrics.currentLeaderId).toBe('n4');
    expect(snap.nodes.find((n) => n.id === 'n4')?.role).toBe('leader');

    // Crash n4 (P40) as well -> replacement election -> n3 (P30)
    engine.crashNode('n4');
    engine.advanceBy(5000);

    snap = engine.getSnapshot();
    expect(snap.metrics.currentLeaderId).toBe('n3');
    expect(snap.nodes.find((n) => n.id === 'n3')?.role).toBe('leader');
  });

  it('handles node restart for both higher-priority and lower-priority nodes', () => {
    const engine = new SimulationEngine(42);
    engine.loadPreset('mesh');
    engine.start();

    // Elect n5 (P50), then crash n5 and n1
    engine.triggerElection('n1');
    engine.advanceBy(3500);
    expect(engine.getSnapshot().metrics.currentLeaderId).toBe('n5');

    engine.crashNode('n5');
    engine.crashNode('n1');
    engine.advanceBy(5000);
    expect(engine.getSnapshot().metrics.currentLeaderId).toBe('n4');

    // Restart lower-priority node n1 (P10) -> discovers current leader n4
    engine.restartNode('n1');
    engine.advanceBy(3500);
    let snap = engine.getSnapshot();
    expect(snap.metrics.currentLeaderId).toBe('n4');
    expect(snap.nodes.find((n) => n.id === 'n1')?.role).toBe('follower');
    expect(snap.nodes.find((n) => n.id === 'n1')?.leaderId).toBe('n4');

    // Restart higher-priority node n5 (P50) -> reclaims leadership
    engine.restartNode('n5');
    engine.advanceBy(3500);
    snap = engine.getSnapshot();
    expect(snap.metrics.currentLeaderId).toBe('n5');
    expect(snap.nodes.find((n) => n.id === 'n5')?.role).toBe('leader');
    expect(snap.nodes.find((n) => n.id === 'n4')?.role).toBe('follower');
    expect(snap.nodes.find((n) => n.id === 'n4')?.leaderId).toBe('n5');
  });

  it('supports disconnecting and reconnecting links', () => {
    const engine = new SimulationEngine(3);
    engine.addNode({ id: 'a', label: 'A', priority: 10 });
    engine.addNode({ id: 'b', label: 'B', priority: 20 });
    const link = engine.addLink('a', 'b', 100)!;
    engine.start();

    // Disconnect link while a message is in flight
    expect(engine.sendMessage('a', 'b', 'DATA', { text: 'in-flight' })).toBe(true);
    engine.advanceBy(50);
    engine.updateLink(link.id, { enabled: false });
    engine.advanceBy(100);

    expect(engine.getSnapshot().metrics.messagesDropped).toBe(1);
    expect(engine.getSnapshot().metrics.messagesDelivered).toBe(0);

    // Reconnect link and verify delivery succeeds
    engine.updateLink(link.id, { enabled: true });
    expect(engine.sendMessage('a', 'b', 'DATA', { text: 'recovered' })).toBe(true);
    engine.advanceBy(100);

    expect(engine.getSnapshot().metrics.messagesDelivered).toBe(1);
  });
});
