import { describe, expect, it } from 'vitest';
import { SIMULATION_PRESETS } from '../presets';
import { SimulationEngine } from '../SimulationEngine';
import { useSimulationStore } from '../../store/useSimulationStore';

describe('Network Builder & Topology Presets', () => {
  it('all topology presets produce valid, unique connections', () => {
    const expectedCounts: Record<string, { nodes: number; links: number }> = {
      ring: { nodes: 5, links: 5 },
      star: { nodes: 5, links: 4 },
      mesh: { nodes: 5, links: 10 },
    };

    for (const preset of SIMULATION_PRESETS) {
      const nodeIds = new Set(preset.nodes.map((n) => n.id));
      expect(preset.nodes.length).toBe(expectedCounts[preset.id].nodes);
      expect(preset.links.length).toBe(expectedCounts[preset.id].links);

      const seenPairs = new Set<string>();
      for (const link of preset.links) {
        expect(nodeIds.has(link.sourceId)).toBe(true);
        expect(nodeIds.has(link.targetId)).toBe(true);
        expect(link.sourceId).not.toBe(link.targetId);
        expect(link.latencyMs).toBeGreaterThan(0);

        const pairKey = [link.sourceId, link.targetId].sort().join('--');
        expect(seenPairs.has(pairKey)).toBe(false);
        seenPairs.add(pairKey);
      }
    }
  });

  it('deleting a node removes all of its connected links', () => {
    const engine = new SimulationEngine(1);
    engine.loadPreset('star');

    let snap = engine.getSnapshot();
    expect(snap.nodes).toHaveLength(5);
    expect(snap.links).toHaveLength(4);

    engine.removeNode('n1');
    snap = engine.getSnapshot();
    expect(snap.nodes).toHaveLength(4);
    expect(snap.links).toHaveLength(0);
  });

  it('keeps Zustand networkConfig synchronized across add/rename/connect/latency/delete actions', () => {
    const store = useSimulationStore.getState();
    store.loadPreset('ring');

    expect(useSimulationStore.getState().networkConfig.presetId).toBe('ring');
    expect(useSimulationStore.getState().networkConfig.nodes).toHaveLength(5);
    expect(useSimulationStore.getState().networkConfig.links).toHaveLength(5);

    const newId = store.addNode({ x: 50, y: 50 });
    store.updateNodeConfig(newId, { label: 'Gateway-X' });
    let cfg = useSimulationStore.getState().networkConfig;
    expect(cfg.nodes).toHaveLength(6);
    expect(cfg.nodes.find((n) => n.id === newId)?.label).toBe('Gateway-X');

    store.addLink(newId, 'n1', 250);
    cfg = useSimulationStore.getState().networkConfig;
    expect(cfg.links).toHaveLength(6);
    const createdLink = cfg.links.find(
      (l) => l.sourceId === newId || l.targetId === newId
    );
    expect(createdLink).toBeDefined();
    expect(createdLink?.latencyMs).toBe(250);

    store.updateLink(createdLink!.id, { latencyMs: 420 });
    expect(
      useSimulationStore
        .getState()
        .networkConfig.links.find((l) => l.id === createdLink!.id)?.latencyMs
    ).toBe(420);

    store.removeLink(createdLink!.id);
    expect(useSimulationStore.getState().networkConfig.links).toHaveLength(5);

    store.addLink(newId, 'n1', 100);
    store.addLink(newId, 'n2', 100);
    expect(useSimulationStore.getState().networkConfig.links).toHaveLength(7);

    store.removeNode(newId);
    cfg = useSimulationStore.getState().networkConfig;
    expect(cfg.nodes).toHaveLength(5);
    expect(cfg.links).toHaveLength(5);
  });
});
