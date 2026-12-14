import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../SimulationEngine';
import { useSimulationStore } from '../../store/useSimulationStore';

describe('Free Playground Devices, Clients, and Partition Tool', () => {
  it('supports server and client device types and excludes clients from Bully leadership', () => {
    const engine = new SimulationEngine(42);
    const app = engine.addNode({ id: 's1', deviceType: 'app_server', priority: 10 });
    const db = engine.addNode({ id: 's2', deviceType: 'db_server', priority: 20 });
    const rep = engine.addNode({ id: 's3', deviceType: 'replica_server', priority: 30 });
    // Give client highest priority to verify it is still excluded from leader election
    const client = engine.addNode({ id: 'c1', deviceType: 'client', priority: 999 });
    const reqGen = engine.addNode({
      id: 'c2',
      deviceType: 'request_generator',
      priority: 998,
    });

    engine.addLink(app.id, db.id, 100);
    engine.addLink(db.id, rep.id, 100);
    engine.addLink(app.id, rep.id, 100);
    engine.addLink(client.id, app.id, 80);
    engine.addLink(reqGen.id, rep.id, 80);

    engine.start();
    engine.triggerElection();
    engine.advanceBy(3500);

    const snap = engine.getSnapshot();
    // Replica (P30) wins among server devices; clients (P999/P998) are never elected leader
    expect(snap.metrics.currentLeaderId).toBe(rep.id);
    expect(snap.nodes.find((n) => n.id === client.id)?.role).toBe('follower');
    expect(snap.nodes.find((n) => n.id === reqGen.id)?.role).toBe('follower');

    // Client sends PING to leader over multi-hop path and receives PONG
    expect(engine.sendMessage(client.id, rep.id, 'PING')).toBe(true);
    engine.advanceBy(400);
    expect(engine.getSnapshot().metrics.messagesDelivered).toBeGreaterThanOrEqual(2);
  });

  it('partitions and heals links across left/right canvas groups', () => {
    const engine = new SimulationEngine(1);
    engine.addNode({ id: 'a', position: { x: 100, y: 100 }, deviceType: 'app_server' });
    engine.addNode({ id: 'b', position: { x: 400, y: 100 }, deviceType: 'db_server' });
    engine.addLink('a', 'b', 100);
    engine.start();

    const severed = engine.partitionNetwork();
    expect(severed).toBe(1);
    expect(engine.getSnapshot().links[0].enabled).toBe(false);
    expect(engine.sendMessage('a', 'b', 'DATA', { text: 'blocked' })).toBe(false);

    const restored = engine.healPartition();
    expect(restored).toBe(1);
    expect(engine.getSnapshot().links[0].enabled).toBe(true);
    expect(engine.sendMessage('a', 'b', 'DATA', { text: 'restored' })).toBe(true);
    engine.advanceBy(100);
    expect(engine.getSnapshot().metrics.messagesDelivered).toBe(1);
  });

  it('manages canvas tool modes and device additions in Zustand store', () => {
    const store = useSimulationStore.getState();
    store.enterFreePlayground('custom');

    let state = useSimulationStore.getState();
    expect(state.snapshot.nodes).toHaveLength(0);
    expect(state.toolMode).toBe('select');

    store.setActiveDeviceType('db_server');
    store.setToolMode('add_device');
    expect(useSimulationStore.getState().toolMode).toBe('add_device');

    const id1 = store.addNode({ x: 120, y: 120 }, 'client');
    const id2 = store.addNode({ x: 320, y: 120 }, 'app_server');
    state = useSimulationStore.getState();
    expect(state.snapshot.nodes).toHaveLength(2);
    expect(state.snapshot.nodes.find((n) => n.id === id1)?.deviceType).toBe('client');
    expect(state.snapshot.nodes.find((n) => n.id === id2)?.deviceType).toBe('app_server');
  });
});
