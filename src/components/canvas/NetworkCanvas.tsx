import { useCallback, useMemo, type DragEvent, type MouseEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type NodeChange,
} from '@xyflow/react';
import {
  Crown,
  Link2,
  MousePointer2,
  Play,
  PlusSquare,
  Server,
  Trash2,
} from 'lucide-react';
import { getExperimentById } from '../../data/experiments';
import { useSimulationStore, type CanvasToolMode } from '../../store/useSimulationStore';
import type { DeviceType } from '../../types/simulation';
import { GuidedExperimentCard } from '../onboarding/GuidedExperimentCard';
import { LiveDemoCard } from '../onboarding/LiveDemoCard';
import { RaftDemoCard } from '../onboarding/RaftDemoCard';
import { PixelButton } from '../ui';
import { ServerNode, type ServerFlowNode } from './ServerNode';
import { NetworkEdge, type NetworkFlowEdge } from './NetworkEdge';

const nodeTypes = { server: ServerNode };
const edgeTypes = { network: NetworkEdge };

const TOOLBAR_ITEMS: Array<{
  id: CanvasToolMode;
  label: string;
  icon: typeof MousePointer2;
}> = [
  { id: 'select', label: 'Select', icon: MousePointer2 },
  { id: 'add_device', label: 'Add device', icon: PlusSquare },
  { id: 'connect', label: 'Connect', icon: Link2 },
  { id: 'delete', label: 'Delete', icon: Trash2 },
];

function NetworkCanvasInner() {
  const { screenToFlowPosition } = useReactFlow();

  const snapshot = useSimulationStore((s) => s.snapshot);
  const activePresetId = useSimulationStore((s) => s.activePresetId);
  const playgroundMode = useSimulationStore((s) => s.playgroundMode);
  const activeExperimentId = useSimulationStore((s) => s.activeExperimentId);
  const liveDemoMode = useSimulationStore((s) => s.liveDemoMode);
  const raftDemoMode = useSimulationStore((s) => s.raftDemoMode);
  const guidedMode = useSimulationStore((s) => s.guidedMode);
  const selection = useSimulationStore((s) => s.selection);
  const toolMode = useSimulationStore((s) => s.toolMode);
  const activeDeviceType = useSimulationStore((s) => s.activeDeviceType);
  const connectSourceId = useSimulationStore((s) => s.connectSourceId);

  const setToolMode = useSimulationStore((s) => s.setToolMode);
  const setConnectSourceId = useSimulationStore((s) => s.setConnectSourceId);
  const selectNode = useSimulationStore((s) => s.selectNode);
  const selectLink = useSimulationStore((s) => s.selectLink);
  const clearSelection = useSimulationStore((s) => s.clearSelection);
  const updateNodePosition = useSimulationStore((s) => s.updateNodePosition);
  const addNode = useSimulationStore((s) => s.addNode);
  const addLink = useSimulationStore((s) => s.addLink);
  const removeNode = useSimulationStore((s) => s.removeNode);
  const removeLink = useSimulationStore((s) => s.removeLink);
  const loadPreset = useSimulationStore((s) => s.loadPreset);
  const setAlgorithm = useSimulationStore((s) => s.setAlgorithm);
  const start = useSimulationStore((s) => s.start);

  const leaderNode = snapshot.nodes.find(
    (n) => n.id === snapshot.metrics.currentLeaderId
  );

  const activeExperiment = activeExperimentId
    ? getExperimentById(activeExperimentId)
    : null;
  const allowTopologyEditing =
    playgroundMode === 'free' || Boolean(activeExperiment?.allowTopologyEditing);

  const eventVisualMaps = useMemo(() => {
    const deliveredByNode = new Map<string, number>();
    const dropByLink = new Map<string, { seq: number; reason?: string }>();
    const dropByNode = new Map<string, { seq: number; reason?: string }>();

    for (const ev of snapshot.events) {
      if (ev.type === 'MESSAGE_DELIVERED' && ev.targetId) {
        deliveredByNode.set(ev.targetId, ev.sequence);
      } else if (ev.type === 'MESSAGE_DROPPED') {
        const reason =
          typeof ev.data?.reason === 'string' ? ev.data.reason : undefined;
        const linkId =
          typeof ev.data?.linkId === 'string' ? ev.data.linkId : undefined;
        if (linkId) {
          dropByLink.set(linkId, { seq: ev.sequence, reason });
        } else if (ev.targetId) {
          dropByNode.set(ev.targetId, { seq: ev.sequence, reason });
        } else if (ev.actorId) {
          dropByNode.set(ev.actorId, { seq: ev.sequence, reason });
        }
      }
    }

    return { deliveredByNode, dropByLink, dropByNode };
  }, [snapshot.events]);

  const nodes: ServerFlowNode[] = useMemo(() => {
    const activeTx = new Set<string>();
    const activeRx = new Set<string>();
    for (const msg of snapshot.inFlightMessages) {
      activeTx.add(msg.sourceId);
      activeRx.add(msg.targetId);
    }

    return snapshot.nodes.map((n) => {
      const dropInfo = eventVisualMaps.dropByNode.get(n.id);
      return {
        id: n.id,
        type: 'server',
        position: n.position,
        data: {
          simNode: n,
          isSelected: selection?.kind === 'node' && selection.id === n.id,
          isConnectSource: connectSourceId === n.id,
          isActiveTx: activeTx.has(n.id),
          isActiveRx: activeRx.has(n.id),
          lastDeliveredSeq: eventVisualMaps.deliveredByNode.get(n.id) ?? 0,
          lastDropSeq: dropInfo?.seq ?? 0,
          lastDropReason: dropInfo?.reason,
        },
        selected: selection?.kind === 'node' && selection.id === n.id,
      };
    });
  }, [
    snapshot.nodes,
    snapshot.inFlightMessages,
    eventVisualMaps,
    selection,
    connectSourceId,
  ]);

  const edges: NetworkFlowEdge[] = useMemo(() => {
    const inFlightByLink = new Map<string, typeof snapshot.inFlightMessages>();
    for (const msg of snapshot.inFlightMessages) {
      const bucket = inFlightByLink.get(msg.linkId);
      if (bucket) {
        bucket.push(msg);
      } else {
        inFlightByLink.set(msg.linkId, [msg]);
      }
    }

    return snapshot.links.map((link) => {
      const dropInfo = eventVisualMaps.dropByLink.get(link.id);
      return {
        id: link.id,
        type: 'network',
        source: link.sourceId,
        target: link.targetId,
        data: {
          link,
          inFlight: inFlightByLink.get(link.id) ?? [],
          simTimeMs: snapshot.simTimeMs,
          isSelected: selection?.kind === 'link' && selection.id === link.id,
          lastDropSeq: dropInfo?.seq ?? 0,
          lastDropReason: dropInfo?.reason,
        },
        selected: selection?.kind === 'link' && selection.id === link.id,
      };
    });
  }, [
    snapshot.links,
    snapshot.inFlightMessages,
    snapshot.simTimeMs,
    eventVisualMaps,
    selection,
  ]);

  const onNodesChange = useCallback(
    (changes: NodeChange<ServerFlowNode>[]) => {
      for (const change of changes) {
        if (change.type === 'position' && change.position) {
          updateNodePosition(change.id, change.position);
        }
      }
    },
    [updateNodePosition]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!allowTopologyEditing) return;
      if (connection.source && connection.target) {
        addLink(connection.source, connection.target);
      }
    },
    [allowTopologyEditing, addLink]
  );

  const onNodesDelete = useCallback(
    (deleted: ServerFlowNode[]) => {
      for (const n of deleted) {
        removeNode(n.id);
      }
    },
    [removeNode]
  );

  const onEdgesDelete = useCallback(
    (deleted: NetworkFlowEdge[]) => {
      for (const e of deleted) {
        removeLink(e.id);
      }
    },
    [removeLink]
  );

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const rawType = e.dataTransfer.getData('application/pp-device') as DeviceType;
      if (!rawType) return;

      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNode({ x: Math.round(pos.x - 85), y: Math.round(pos.y - 35) }, rawType);
      setToolMode('select');
    },
    [screenToFlowPosition, addNode, setToolMode]
  );

  const handlePaneClick = useCallback(
    (e: MouseEvent) => {
      if (playgroundMode === 'free' && toolMode === 'add_device') {
        const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
        addNode(
          { x: Math.round(pos.x - 85), y: Math.round(pos.y - 35) },
          activeDeviceType
        );
        return;
      }
      if (toolMode === 'connect') {
        setConnectSourceId(null);
      }
      clearSelection();
    },
    [
      playgroundMode,
      toolMode,
      screenToFlowPosition,
      addNode,
      activeDeviceType,
      setConnectSourceId,
      clearSelection,
    ]
  );

  const handleNodeClick = useCallback(
    (nodeId: string) => {
      if (allowTopologyEditing && toolMode === 'delete') {
        removeNode(nodeId);
        return;
      }
      if (allowTopologyEditing && toolMode === 'connect') {
        if (!connectSourceId) {
          setConnectSourceId(nodeId);
        } else if (connectSourceId === nodeId) {
          setConnectSourceId(null);
        } else {
          addLink(connectSourceId, nodeId);
          setConnectSourceId(null);
        }
        return;
      }
      selectNode(nodeId);
    },
    [
      allowTopologyEditing,
      toolMode,
      connectSourceId,
      setConnectSourceId,
      addLink,
      removeNode,
      selectNode,
    ]
  );

  const handleEdgeClick = useCallback(
    (edgeId: string) => {
      if (allowTopologyEditing && toolMode === 'delete') {
        removeLink(edgeId);
        return;
      }
      selectLink(edgeId);
    },
    [allowTopologyEditing, toolMode, removeLink, selectLink]
  );

  const connectSourceLabel = connectSourceId
    ? snapshot.nodes.find((n) => n.id === connectSourceId)?.label
    : null;

  return (
    <div
      className={`w-full h-full relative bg-[#06070d] ${
        toolMode === 'add_device' || toolMode === 'connect' ? 'cursor-crosshair' : ''
      }`}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <ReactFlow
        key={`${playgroundMode}:${activeExperimentId ?? activePresetId}`}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        connectionMode={ConnectionMode.Loose}
        nodesConnectable={allowTopologyEditing}
        deleteKeyCode={allowTopologyEditing ? ['Backspace', 'Delete'] : []}
        onNodesChange={onNodesChange}
        onNodesDelete={onNodesDelete}
        onEdgesDelete={onEdgesDelete}
        onConnect={onConnect}
        onNodeClick={(_, node) => handleNodeClick(node.id)}
        onEdgeClick={(_, edge) => handleEdgeClick(edge.id)}
        onPaneClick={handlePaneClick}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        proOptions={{ hideAttribution: true }}
        minZoom={0.4}
        maxZoom={1.8}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1}
          color="#1e253d"
        />
        <Controls position="bottom-right" showInteractive={false} />
      </ReactFlow>

      {/* Top Overlay: Canvas Toolbar + Helper Pill (stacked cleanly) + Active Leader Indicator */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2">
        <div className="flex flex-col items-start gap-1.5">
          {/* Select / Add device / Connect / Delete Toolbar */}
          <div className="pointer-events-auto flex items-center gap-1 p-1 bg-[#0b0e17]/95 border-2 border-[#252c45] shadow-[2px_2px_0_#000]">
            {TOOLBAR_ITEMS.filter((item) =>
              allowTopologyEditing ? true : item.id === 'select'
            ).map((item) => {
              const Icon = item.icon;
              const active = toolMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setToolMode(item.id)}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? item.id === 'delete'
                        ? 'bg-[#fb7185]/20 border-[#fb7185] text-[#fb7185]'
                        : item.id === 'connect'
                        ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#38bdf8]'
                        : 'bg-[#34f59a]/20 border-[#34f59a] text-[#34f59a]'
                      : 'bg-transparent border-transparent text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            {!allowTopologyEditing && (
              <span className="px-2 py-0.5 text-[10px] text-slate-500 border-l border-[#252c45]">
                Fixed Lab Topology
              </span>
            )}
          </div>

          {/* Contextual Tool Mode Helper Pill (stacked under toolbar to prevent collision) */}
          {allowTopologyEditing &&
            (toolMode === 'add_device' ||
              toolMode === 'connect' ||
              toolMode === 'delete') && (
              <div className="pointer-events-none px-2.5 py-1 bg-[#0b0e17]/95 border border-[#252c45] text-[10px] text-slate-300 shadow-[2px_2px_0_#000]">
                {toolMode === 'add_device' && (
                  <span>
                    Click anywhere on canvas to place{' '}
                    <strong className="text-[#34f59a]">
                      {activeDeviceType.replace('_', ' ')}
                    </strong>
                  </span>
                )}
                {toolMode === 'connect' && (
                  <span>
                    {connectSourceLabel ? (
                      <>
                        Connecting from{' '}
                        <strong className="text-[#38bdf8]">{connectSourceLabel}</strong> —
                        click destination device
                      </>
                    ) : (
                      'Click source device to start connection'
                    )}
                  </span>
                )}
                {toolMode === 'delete' && (
                  <span className="text-[#fb7185]">
                    Click any device or connection to delete it
                  </span>
                )}
              </div>
            )}
        </div>

        {/* Right Canvas Status: Ready Prompt + Leader Indicator */}
        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
          {snapshot.nodes.length > 0 &&
            snapshot.runStatus === 'ready' &&
            !liveDemoMode &&
            !raftDemoMode &&
            !guidedMode && (
              <div className="flex items-center gap-2 px-2.5 py-1 bg-[#0b0e17]/95 border border-[#38bdf8]/70 text-[10px] text-slate-200 shadow-[2px_2px_0_#000]">
                <span>Ready at T=0ms</span>
                <button
                  type="button"
                  onClick={start}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#34f59a] text-[#05050a] font-bold uppercase cursor-pointer hover:brightness-110"
                >
                  <Play className="w-2.5 h-2.5 fill-current" />
                  <span>Start</span>
                </button>
              </div>
            )}

          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 border text-[11px] font-semibold shrink-0 ${
              leaderNode
                ? 'bg-[#0b291e]/95 border-[#34f59a]/85 text-[#34f59a]'
                : 'bg-[#0b0e17]/90 border-[#252c45] text-slate-400'
            }`}
          >
            <Crown className="w-3.5 h-3.5 shrink-0" />
            <span>
              {leaderNode
                ? leaderNode.raft
                  ? `LEADER: ${leaderNode.label} (Term ${leaderNode.raft.currentTerm})`
                  : `LEADER: ${leaderNode.label} (P${leaderNode.priority})`
                : 'NO LEADER'}
            </span>
          </div>
        </div>
      </div>

      {/* Empty State when canvas has no devices */}
      {snapshot.nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="pointer-events-auto max-w-md text-center p-5 bg-[#0b0e17]/95 border-2 border-[#252c45] shadow-[4px_4px_0_#000] space-y-3">
            <Server className="w-7 h-7 text-[#34f59a] mx-auto" />
            <div className="space-y-1">
              <p className="font-pixel text-xs text-slate-100">
                Drag a device onto the canvas to begin.
              </p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Pick a server or client from the left palette, or load a ready-made
                5-server cluster to watch consensus immediately.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <PixelButton
                variant="mint"
                size="xs"
                onClick={() => addNode({ x: 260, y: 180 }, 'app_server')}
              >
                Add App Server
              </PixelButton>
              <PixelButton variant="neutral" size="xs" onClick={() => loadPreset('mesh')}>
                Load 5-Server Mesh
              </PixelButton>
              <PixelButton
                variant="yellow"
                size="xs"
                onClick={() => {
                  setAlgorithm('raft');
                  loadPreset('mesh');
                  start();
                }}
              >
                Start 5-Server Raft
              </PixelButton>
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking Guided Experiment & Live Demo Overlays */}
      <GuidedExperimentCard />
      <LiveDemoCard />
      <RaftDemoCard />
    </div>
  );
}

export function NetworkCanvas() {
  return (
    <ReactFlowProvider>
      <NetworkCanvasInner />
    </ReactFlowProvider>
  );
}
