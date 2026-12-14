import type { SimulationPreset } from '../types/simulation';

export const SIMULATION_PRESETS: SimulationPreset[] = [
  {
    id: 'ring',
    name: 'Ring',
    description: '5 servers connected in a closed ring topology.',
    nodes: [
      { id: 'n1', label: 'Node-1', priority: 10, position: { x: 300, y: 50 } },
      { id: 'n2', label: 'Node-2', priority: 20, position: { x: 520, y: 185 } },
      { id: 'n3', label: 'Node-3', priority: 30, position: { x: 435, y: 400 } },
      { id: 'n4', label: 'Node-4', priority: 40, position: { x: 165, y: 400 } },
      { id: 'n5', label: 'Node-5', priority: 50, position: { x: 80, y: 185 } },
    ],
    links: [
      { id: 'l1-2', sourceId: 'n1', targetId: 'n2', latencyMs: 120 },
      { id: 'l2-3', sourceId: 'n2', targetId: 'n3', latencyMs: 120 },
      { id: 'l3-4', sourceId: 'n3', targetId: 'n4', latencyMs: 120 },
      { id: 'l4-5', sourceId: 'n4', targetId: 'n5', latencyMs: 120 },
      { id: 'l5-1', sourceId: 'n5', targetId: 'n1', latencyMs: 120 },
    ],
  },
  {
    id: 'star',
    name: 'Star',
    description: 'Central hub server connected to 4 peripheral worker nodes.',
    nodes: [
      { id: 'n1', label: 'Hub-1', priority: 50, position: { x: 300, y: 215 } },
      { id: 'n2', label: 'Edge-2', priority: 10, position: { x: 300, y: 45 } },
      { id: 'n3', label: 'Edge-3', priority: 20, position: { x: 540, y: 215 } },
      { id: 'n4', label: 'Edge-4', priority: 30, position: { x: 300, y: 390 } },
      { id: 'n5', label: 'Edge-5', priority: 40, position: { x: 60, y: 215 } },
    ],
    links: [
      { id: 'l1-2', sourceId: 'n1', targetId: 'n2', latencyMs: 90 },
      { id: 'l1-3', sourceId: 'n1', targetId: 'n3', latencyMs: 110 },
      { id: 'l1-4', sourceId: 'n1', targetId: 'n4', latencyMs: 130 },
      { id: 'l1-5', sourceId: 'n1', targetId: 'n5', latencyMs: 100 },
    ],
  },
  {
    id: 'mesh',
    name: 'Fully Connected',
    description: '5 servers with direct peer-to-peer links between every pair.',
    nodes: [
      { id: 'n1', label: 'Node-1', priority: 10, position: { x: 300, y: 50 } },
      { id: 'n2', label: 'Node-2', priority: 20, position: { x: 520, y: 185 } },
      { id: 'n3', label: 'Node-3', priority: 30, position: { x: 435, y: 400 } },
      { id: 'n4', label: 'Node-4', priority: 40, position: { x: 165, y: 400 } },
      { id: 'n5', label: 'Node-5', priority: 50, position: { x: 80, y: 185 } },
    ],
    links: [
      { id: 'l1-2', sourceId: 'n1', targetId: 'n2', latencyMs: 120 },
      { id: 'l1-3', sourceId: 'n1', targetId: 'n3', latencyMs: 180 },
      { id: 'l1-4', sourceId: 'n1', targetId: 'n4', latencyMs: 150 },
      { id: 'l1-5', sourceId: 'n1', targetId: 'n5', latencyMs: 100 },
      { id: 'l2-3', sourceId: 'n2', targetId: 'n3', latencyMs: 110 },
      { id: 'l2-4', sourceId: 'n2', targetId: 'n4', latencyMs: 210 },
      { id: 'l2-5', sourceId: 'n2', targetId: 'n5', latencyMs: 190 },
      { id: 'l3-4', sourceId: 'n3', targetId: 'n4', latencyMs: 90 },
      { id: 'l3-5', sourceId: 'n3', targetId: 'n5', latencyMs: 160 },
      { id: 'l4-5', sourceId: 'n4', targetId: 'n5', latencyMs: 130 },
    ],
  },
];
