import { describe, expect, it } from 'vitest';
import { getExperimentById } from '../../data/experiments';
import { SimulationEngine } from '../SimulationEngine';

describe('SimulationEngine', () => {
  it('validates sender/receiver online state and active connection before sending', () => {
    const engine = new SimulationEngine(1);
    engine.addNode({ id: 'a', label: 'A', priority: 10 });
    engine.addNode({ id: 'b', label: 'B', priority: 20 });

    // No connection exists yet
    expect(engine.sendMessage('a', 'b', 'DATA', { text: 'no-link' })).toBe(false);
    let snap = engine.getSnapshot();
    expect(snap.metrics.messagesDropped).toBe(1);
    expect(snap.events.at(-1)?.type).toBe('MESSAGE_DROPPED');

    // Add link then crash sender
    const link = engine.addLink('a', 'b', 100)!;
    engine.crashNode('a');
    expect(engine.sendMessage('a', 'b', 'DATA', { text: 'sender-down' })).toBe(false);
    expect(engine.getSnapshot().metrics.messagesDropped).toBe(2);

    // Restart sender, crash receiver
    engine.restartNode('a');
    engine.crashNode('b');
    expect(engine.sendMessage('a', 'b', 'DATA', { text: 'recv-down' })).toBe(false);
    expect(engine.getSnapshot().metrics.messagesDropped).toBe(3);

    // Restart receiver, disable link
    engine.restartNode('b');
    engine.updateLink(link.id, { enabled: false });
    expect(engine.sendMessage('a', 'b', 'DATA', { text: 'link-down' })).toBe(false);
    expect(engine.getSnapshot().metrics.messagesDropped).toBe(4);
  });

  it('schedules message delivery by configured link latency and emits MESSAGE_DELIVERED', () => {
    const engine = new SimulationEngine(1);
    const a = engine.addNode({ id: 'a', label: 'A', priority: 10 });
    const b = engine.addNode({ id: 'b', label: 'B', priority: 20 });
    engine.addLink(a.id, b.id, 150);

    engine.start();
    const sent = engine.sendMessage(a.id, b.id, 'PING');
    expect(sent).toBe(true);
    expect(engine.getSnapshot().inFlightMessages).toHaveLength(1);
    expect(engine.getSnapshot().events.some((e) => e.type === 'MESSAGE_SENT')).toBe(true);

    // Not yet delivered at 140ms
    engine.advanceBy(140);
    expect(engine.getSnapshot().metrics.messagesDelivered).toBe(0);

    // Delivered PING at 150ms -> emits MESSAGE_DELIVERED and schedules PONG for 300ms
    engine.advanceBy(20);
    let snap = engine.getSnapshot();
    expect(snap.metrics.messagesDelivered).toBe(1);
    const deliveredEvents = snap.events.filter((e) => e.type === 'MESSAGE_DELIVERED');
    expect(deliveredEvents).toHaveLength(1);
    expect(deliveredEvents[0].simTimeMs).toBe(150);
    expect(snap.inFlightMessages).toHaveLength(1);
    expect(snap.inFlightMessages[0].kind).toBe('PONG');

    // Delivered PONG at 300ms
    engine.advanceBy(150);
    snap = engine.getSnapshot();
    expect(snap.metrics.messagesDelivered).toBe(2);
    expect(snap.inFlightMessages).toHaveLength(0);
    expect(snap.events.filter((e) => e.type === 'MESSAGE_DELIVERED')).toHaveLength(2);
  });

  it('supports start, pause, step, and reset controls deterministically', () => {
    const engine = new SimulationEngine(7);
    engine.addNode({ id: 'a', label: 'A', priority: 10 });
    engine.addNode({ id: 'b', label: 'B', priority: 20 });
    engine.addLink('a', 'b', 200);

    // Ready state: advanceBy should do nothing until started
    engine.sendMessage('a', 'b', 'DATA', { text: 'one' });
    engine.advanceBy(500);
    expect(engine.getSnapshot().simTimeMs).toBe(0);
    expect(engine.getSnapshot().metrics.messagesDelivered).toBe(0);

    // Step executes exactly one scheduled event and advances clock to 200ms
    expect(engine.step()).toBe(true);
    let snap = engine.getSnapshot();
    expect(snap.runStatus).toBe('paused');
    expect(snap.simTimeMs).toBe(200);
    expect(snap.metrics.messagesDelivered).toBe(1);

    // Pause ignores advanceBy
    engine.sendMessage('a', 'b', 'DATA', { text: 'two' });
    engine.advanceBy(500);
    expect(engine.getSnapshot().metrics.messagesDelivered).toBe(1);

    // Start allows advanceBy to deliver at t=400ms
    engine.start();
    expect(engine.getSnapshot().runStatus).toBe('running');
    engine.advanceBy(250);
    expect(engine.getSnapshot().metrics.messagesDelivered).toBe(2);

    // Reset restores clock/metrics/state while preserving topology
    engine.reset();
    snap = engine.getSnapshot();
    expect(snap.runStatus).toBe('ready');
    expect(snap.simTimeMs).toBe(0);
    expect(snap.nodes).toHaveLength(2);
    expect(snap.links).toHaveLength(1);
    expect(snap.metrics.messagesSent).toBe(0);
    expect(snap.metrics.messagesDelivered).toBe(0);
  });

  it('orders simultaneous scheduled events deterministically by sequence', () => {
    const engine = new SimulationEngine(12);
    engine.addNode({ id: 'a', label: 'A', priority: 10 });
    engine.addNode({ id: 'b', label: 'B', priority: 20 });
    engine.addNode({ id: 'c', label: 'C', priority: 30 });
    engine.addLink('a', 'b', 100);
    engine.addLink('a', 'c', 100);

    engine.sendMessage('a', 'b', 'DATA', { text: 'first' });
    engine.sendMessage('a', 'c', 'DATA', { text: 'second' });

    engine.start();
    engine.advanceBy(100);

    const delivered = engine
      .getSnapshot()
      .events.filter((e) => e.type === 'MESSAGE_DELIVERED');
    expect(delivered).toHaveLength(2);
    expect(delivered[0].targetId).toBe('b');
    expect(delivered[1].targetId).toBe('c');
  });

  it('routes across multiple hops in a ring and drops when partitioned', () => {
    const engine = new SimulationEngine(1);
    engine.loadPreset('ring');
    engine.start();

    // Node-1 (n1) -> Node-3 (n3) requires 2 hops (120ms + 120ms = 240ms)
    engine.sendMessage('n1', 'n3', 'DATA', { text: 'ring-test' });
    engine.advanceBy(240);
    expect(engine.getSnapshot().metrics.messagesDelivered).toBe(1);

    // Crash Node-2 (n2) and Node-5 (n5) to partition n1 from n3
    engine.crashNode('n2');
    engine.crashNode('n5');

    const sentWhilePartitioned = engine.sendMessage('n1', 'n3', 'PING');
    expect(sentWhilePartitioned).toBe(false);
    expect(engine.getSnapshot().metrics.messagesDropped).toBe(1);
  });

  it('elects highest-priority node via Bully, re-elects on leader crash, and reclaims on restart', () => {
    const engine = new SimulationEngine(42);
    engine.loadPreset('mesh');
    engine.start();

    engine.triggerElection('n1');
    engine.advanceBy(3000);

    let snap = engine.getSnapshot();
    expect(snap.metrics.currentLeaderId).toBe('n5');
    expect(snap.nodes.find((n) => n.id === 'n5')?.role).toBe('leader');

    // Crash current leader n5 (P50)
    engine.crashNode('n5');
    engine.advanceBy(4500);

    snap = engine.getSnapshot();
    expect(snap.metrics.currentLeaderId).toBe('n4');
    expect(snap.nodes.find((n) => n.id === 'n4')?.role).toBe('leader');

    // Restart n5 (P50) -> reclaims leadership
    engine.restartNode('n5');
    engine.advanceBy(3000);

    snap = engine.getSnapshot();
    expect(snap.metrics.currentLeaderId).toBe('n5');
    expect(snap.nodes.find((n) => n.id === 'n5')?.role).toBe('leader');
    expect(snap.nodes.find((n) => n.id === 'n4')?.role).toBe('follower');
  });

  it('drops packets deterministically when dropProbability is 1', () => {
    const engine = new SimulationEngine(99);
    const a = engine.addNode({ id: 'a', label: 'A', priority: 10 });
    const b = engine.addNode({ id: 'b', label: 'B', priority: 20 });
    engine.addLink(a.id, b.id, 100, 1);

    const ok = engine.sendMessage(a.id, b.id, 'DATA', { text: 'lossy' });
    expect(ok).toBe(false);
    expect(engine.getSnapshot().metrics.messagesDropped).toBe(1);
    expect(engine.getSnapshot().inFlightMessages).toHaveLength(0);
  });

  it('FIX 1: detects heartbeat timeout across fractional clock drift (e.g. 2200.1 - 0.1)', () => {
    const engine = new SimulationEngine(42);
    engine.loadPreset('mesh');
    engine.start();

    // Advance by 0.1ms before triggering election so lastHeartbeatAt hits IEEE-754 drift (2200.1 - 0.1 < 2200)
    engine.advanceBy(0.1);
    engine.triggerElection('n1');
    for (let i = 0; i < 60; i++) {
      engine.advanceBy(50.1 / 3);
    }
    for (let i = 0; i < 60; i++) {
      engine.advanceBy(50);
    }
    expect(engine.getSnapshot().metrics.currentLeaderId).toBe('n5');

    // Crash n5 and step with fractional ticks across the 2200ms timeout window
    engine.crashNode('n5');
    for (let i = 0; i < 360; i++) {
      engine.advanceBy(16.6666667);
    }

    const snap = engine.getSnapshot();
    expect(snap.metrics.currentLeaderId).toBe('n4');
    expect(snap.nodes.find((n) => n.id === 'n4')?.role).toBe('leader');
  });

  it('FIX 2: avoids node and link ID collisions after deleting, saving, and reloading', () => {
    const engine = new SimulationEngine(10);
    const n1 = engine.addNode({ label: 'N1', priority: 10 });
    const n2 = engine.addNode({ label: 'N2', priority: 20 });
    const n3 = engine.addNode({ label: 'N3', priority: 30 });
    expect([n1.id, n2.id, n3.id]).toEqual(['n1', 'n2', 'n3']);
    engine.addLink(n1.id, n2.id, 100);
    engine.addLink(n2.id, n3.id, 100);

    // Delete n1, export remaining nodes/links, reload, and add a new node & link
    engine.removeNode('n1');
    const saved = engine.getSnapshot();
    expect(saved.nodes.map((n) => n.id)).toEqual(['n2', 'n3']);

    engine.loadConfiguration({
      nodes: saved.nodes,
      links: saved.links,
    });
    const added = engine.addNode({ label: 'N4' });
    const addedLink = engine.addLink(added.id, 'n2', 120);

    const after = engine.getSnapshot();
    expect(added.id).toBe('n4');
    expect(after.nodes).toHaveLength(3);
    expect(after.nodes.find((n) => n.id === 'n3')?.label).toBe('N3');
    expect(addedLink).not.toBeNull();
    expect(new Set(after.links.map((l) => l.id)).size).toBe(2);
  });

  it('FIX 3: clamps zero/negative latencies and rejects invalid nodes/endpoints in loadConfiguration', () => {
    const engine = new SimulationEngine(1);
    engine.loadConfiguration({
      nodes: [
        { id: 'n1', label: 'N1', priority: 10, position: { x: 100, y: 100 } },
        { id: 'n1', label: 'Duplicate', priority: 15, position: { x: 200, y: 200 } },
        { id: '   ', label: 'Blank', priority: 20, position: { x: 50, y: 50 } },
        { id: 'n2', label: 'N2', priority: 20, position: { x: Number.NaN, y: 120 } },
      ],
      links: [
        { id: 'l1', sourceId: 'n1', targetId: 'n2', latencyMs: 0, dropProbability: -0.5, enabled: true },
        { id: 'l-neg', sourceId: 'n1', targetId: 'n2', latencyMs: -100, dropProbability: 0, enabled: true },
        { id: 'l-self', sourceId: 'n1', targetId: 'n1', latencyMs: 50, dropProbability: 0, enabled: true },
        { id: 'l-dangling', sourceId: 'n1', targetId: 'missing', latencyMs: 50, dropProbability: 0, enabled: true },
      ],
    });

    const snap = engine.getSnapshot();
    expect(snap.nodes.map((n) => n.id)).toEqual(['n1', 'n2']);
    expect(snap.links).toHaveLength(1);
    expect(snap.links[0].latencyMs).toBeGreaterThanOrEqual(10);
    expect(snap.links[0].dropProbability).toBe(0);

    // Must deliver and return PONG in finite time without zero-latency infinite loop
    engine.start();
    expect(engine.sendMessage('n1', 'n2', 'PING')).toBe(true);
    engine.advanceBy(100);
    expect(engine.getSnapshot().metrics.messagesDelivered).toBe(2);
  });

  it('FIX 4: removeNode clears connected links, in-flight messages, and queued events without stale logs', () => {
    const engine = new SimulationEngine(8);
    const a = engine.addNode({ id: 'a', label: 'A', priority: 10 });
    const b = engine.addNode({ id: 'b', label: 'B', priority: 20 });
    const c = engine.addNode({ id: 'c', label: 'C', priority: 30 });
    engine.addLink(a.id, b.id, 100);
    engine.addLink(b.id, c.id, 100);
    engine.start();

    // Send multi-hop PING a -> b -> c; delete final destination c mid-flight
    expect(engine.sendMessage('a', 'c', 'PING')).toBe(true);
    expect(engine.getSnapshot().inFlightMessages).toHaveLength(1);
    expect(engine.getSnapshot().queuedEventCount).toBe(1);

    const eventsBeforeDelete = engine.getSnapshot().events.length;
    engine.removeNode('c');

    let snap = engine.getSnapshot();
    expect(snap.links).toHaveLength(1);
    expect(snap.inFlightMessages).toHaveLength(0);
    expect(snap.queuedEventCount).toBe(0);

    // Advancing clock must not emit stale drops/deliveries referencing deleted node c
    engine.advanceBy(500);
    snap = engine.getSnapshot();
    expect(snap.events.slice(eventsBeforeDelete).some((e) => e.type === 'MESSAGE_DROPPED')).toBe(false);
    expect(snap.events.slice(eventsBeforeDelete).some((e) => e.type === 'MESSAGE_DELIVERED')).toBe(false);
  });

  it('FIX 5: keeps milestone history and experiment validation intact after display event log truncation', () => {
    const engine = new SimulationEngine(42);
    const leaderExp = getExperimentById('leader-election');
    leaderExp.setup(engine);
    engine.start();

    // Elect n5, validate Steps 1..4 while n5 leads, then crash n5 and elect replacement n4
    engine.triggerElection('n1');
    engine.advanceBy(3500);
    const beforeCrash = engine.getSnapshot();
    expect(beforeCrash.metrics.currentLeaderId).toBe('n5');
    for (let i = 0; i < 4; i++) {
      expect(leaderExp.steps[i].isCompleted(beforeCrash)).toBe(true);
    }

    engine.crashNode('n5');
    engine.advanceBy(5000);
    expect(engine.getSnapshot().metrics.currentLeaderId).toBe('n4');

    // Generate > 1100 display events so early NODE_CRASHED & LEADER_ELECTED shift out of snapshot.events
    for (let i = 0; i < 600; i++) {
      engine.sendMessage('n1', 'n2', 'DATA', { text: `flood-${i}` });
      engine.advanceBy(150);
    }

    const snap = engine.getSnapshot();
    expect(snap.events).toHaveLength(1000);
    expect(snap.events.some((e) => e.type === 'NODE_CRASHED')).toBe(false);
    expect(snap.milestoneEvents.some((e) => e.type === 'NODE_CRASHED')).toBe(true);

    // Crash and replacement steps (5 & 6) plus summary milestones must still validate after eviction
    expect(leaderExp.steps[4].isCompleted(snap)).toBe(true);
    expect(leaderExp.steps[5].isCompleted(snap)).toBe(true);
    const summary = leaderExp.buildSummary(snap);
    expect(summary.importantEvents.some((e) => e.type === 'NODE_CRASHED')).toBe(true);
  });

  it('P2 PERF: reuses immutable snapshot references for unchanged nodes, links, and events', () => {
    const engine = new SimulationEngine(42);
    engine.loadPreset('mesh');
    const snapA = engine.getSnapshot();
    const snapB = engine.getSnapshot();

    // Zero changes -> exact reference equality on collections
    expect(snapB.nodes).toBe(snapA.nodes);
    expect(snapB.links).toBe(snapA.links);
    expect(snapB.events).toBe(snapA.events);
    expect(snapB.milestoneEvents).toBe(snapA.milestoneEvents);

    // Send a direct message from n1 -> n2; n3/n4/n5 are untouched and must keep exact references
    engine.start();
    engine.sendMessage('n1', 'n2', 'DATA', { text: 'ping-pair' });
    const snapC = engine.getSnapshot();
    expect(snapC.links).toBe(snapA.links);
    expect(snapC.nodes[0]).not.toBe(snapA.nodes[0]);
    expect(snapC.nodes[1]).toBe(snapA.nodes[1]); // n2 not yet delivered
    expect(snapC.nodes[2]).toBe(snapA.nodes[2]);
    expect(snapC.nodes[3]).toBe(snapA.nodes[3]);
    expect(snapC.nodes[4]).toBe(snapA.nodes[4]);
  });
});
