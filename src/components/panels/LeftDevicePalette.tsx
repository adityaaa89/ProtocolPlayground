import { useState, type DragEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  GripVertical,
  Laptop,
  Link2,
  Plus,
  Send,
  Server,
  Split,
  Trash2,
  Wifi,
  Zap,
} from 'lucide-react';
import { SIMULATION_PRESETS } from '../../simulation-engine';
import { useSimulationStore } from '../../store/useSimulationStore';
import type { DeviceType } from '../../types/simulation';
import { getGuidedUiHighlights } from '../onboarding/guidedProgress';
import { PixelButton, PixelPanel, SectionHeader } from '../ui';

interface PaletteDeviceItem {
  type: DeviceType;
  label: string;
  subtitle: string;
  icon: typeof Server;
  accent: string;
}

const SERVER_ITEMS: PaletteDeviceItem[] = [
  {
    type: 'app_server',
    label: 'Application Server',
    subtitle: 'Compute & coordinator',
    icon: Server,
    accent: 'text-[#34f59a]',
  },
  {
    type: 'db_server',
    label: 'Database Server',
    subtitle: 'Primary state store',
    icon: Database,
    accent: 'text-[#38bdf8]',
  },
  {
    type: 'replica_server',
    label: 'Replica Server',
    subtitle: 'Redundant follower',
    icon: Copy,
    accent: 'text-[#fde047]',
  },
];

const CLIENT_ITEMS: PaletteDeviceItem[] = [
  {
    type: 'client',
    label: 'Client',
    subtitle: 'Interactive requester',
    icon: Laptop,
    accent: 'text-[#38bdf8]',
  },
  {
    type: 'request_generator',
    label: 'User Request Generator',
    subtitle: 'Traffic & burst sender',
    icon: Send,
    accent: 'text-[#c084fc]',
  },
];

export function LeftDevicePalette() {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const activeDeviceType = useSimulationStore((s) => s.activeDeviceType);
  const toolMode = useSimulationStore((s) => s.toolMode);
  const playgroundMode = useSimulationStore((s) => s.playgroundMode);
  const guidedMode = useSimulationStore((s) => s.guidedMode);
  const activeExperimentId = useSimulationStore((s) => s.activeExperimentId);
  const guidedStepIndex = useSimulationStore((s) => s.guidedStepIndex);
  const guidedCompleted = useSimulationStore((s) => s.guidedCompleted);

  const setActiveDeviceType = useSimulationStore((s) => s.setActiveDeviceType);
  const setToolMode = useSimulationStore((s) => s.setToolMode);
  const addNode = useSimulationStore((s) => s.addNode);
  const clearNetwork = useSimulationStore((s) => s.clearNetwork);
  const loadPreset = useSimulationStore((s) => s.loadPreset);
  const partitionNetwork = useSimulationStore((s) => s.partitionNetwork);
  const healPartition = useSimulationStore((s) => s.healPartition);
  const triggerElection = useSimulationStore((s) => s.triggerElection);

  const [clusterToolsOpen, setClusterToolsOpen] = useState(
    playgroundMode === 'structured'
  );

  const hasDisabledLinks = snapshot.links.some((l) => !l.enabled);
  const highlights = getGuidedUiHighlights({
    guidedMode,
    activeExperimentId,
    guidedStepIndex,
    guidedCompleted,
    snapshot,
  });
  const highlightElection = highlights.electionButton;
  const noOnlineServers = snapshot.nodes.every(
    (n) =>
      n.status !== 'online' ||
      n.deviceType === 'client' ||
      n.deviceType === 'request_generator'
  );

  const handleDragStart = (e: DragEvent<HTMLDivElement>, deviceType: DeviceType) => {
    e.dataTransfer.setData('application/pp-device', deviceType);
    e.dataTransfer.effectAllowed = 'move';
    setActiveDeviceType(deviceType);
  };

  const renderPaletteItem = (item: PaletteDeviceItem) => {
    const Icon = item.icon;
    const isSelectedForAdd =
      toolMode === 'add_device' && activeDeviceType === item.type;

    return (
      <div
        key={item.type}
        draggable
        onDragStart={(e) => handleDragStart(e, item.type)}
        onClick={() => {
          setActiveDeviceType(item.type);
          setToolMode('add_device');
        }}
        title="Drag onto canvas or click Add"
        className={`group flex items-center justify-between gap-2 px-2 py-1.5 border-2 cursor-grab active:cursor-grabbing transition-colors select-none ${
          isSelectedForAdd
            ? 'bg-[#34f59a]/12 border-[#34f59a] text-slate-100'
            : 'bg-[#06070d] border-[#252c45] text-slate-200 hover:border-slate-500'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripVertical className="w-3 h-3 text-slate-600 group-hover:text-slate-400 shrink-0" />
          <Icon className={`w-3.5 h-3.5 shrink-0 ${item.accent}`} />
          <div className="min-w-0">
            <span className="block text-[11px] font-semibold truncate">
              {item.label}
            </span>
            <span className="block text-[9px] text-slate-500 truncate">
              {item.subtitle}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setActiveDeviceType(item.type);
            addNode(undefined, item.type);
          }}
          aria-label={`Add ${item.label}`}
          title={`Add ${item.label} to canvas`}
          className="p-1 bg-[#101624] border border-[#2d3654] text-slate-300 hover:border-[#34f59a] hover:text-[#34f59a] cursor-pointer shrink-0"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>
    );
  };

  return (
    <PixelPanel
      title={playgroundMode === 'structured' ? 'MISSION CONTROLS' : 'DEVICE PALETTE'}
      accent={playgroundMode === 'structured' ? 'pink' : 'muted'}
      badge={`${snapshot.nodes.length} DEV`}
      className="h-full"
      bodyClassName="p-3 overflow-y-auto space-y-4 text-xs"
    >
      {playgroundMode === 'structured' ? (
        <>
          <div className="space-y-2">
            <SectionHeader title="Cluster Actions" accent="pink" />
            <PixelButton
              variant="pink"
              size="sm"
              className={`w-full justify-start ${
                highlightElection ? 'ring-2 ring-[#ff4fa3] animate-pulse' : ''
              }`}
              disabled={noOnlineServers}
              onClick={() => triggerElection()}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Trigger Election</span>
            </PixelButton>

            <PixelButton
              variant="danger"
              size="sm"
              className={`w-full justify-start ${
                highlights.partitionButton ? 'ring-2 ring-[#fb7185] animate-pulse' : ''
              }`}
              disabled={snapshot.nodes.length < 2 || snapshot.links.length === 0}
              onClick={partitionNetwork}
            >
              <Split className="w-3.5 h-3.5" />
              <span>Network Partition</span>
            </PixelButton>

            {hasDisabledLinks && (
              <PixelButton
                variant="mint"
                size="sm"
                className={`w-full justify-start ${
                  highlights.healButton ? 'ring-2 ring-[#34f59a] animate-pulse' : ''
                }`}
                onClick={healPartition}
              >
                <Wifi className="w-3.5 h-3.5" />
                <span>Heal Partition</span>
              </PixelButton>
            )}
          </div>

          <div className="p-2.5 bg-[#06070d] border border-[#252c45] space-y-1.5 text-[11px] text-slate-400 leading-relaxed">
            <p className="font-bold text-slate-200">Lab Tips</p>
            <p>
              Click any node or link on the canvas to inspect latency, packet loss, crashes, or client messages.
            </p>
          </div>
        </>
      ) : (
        <>
          {/* SERVERS */}
          <div className="space-y-1.5">
            <SectionHeader title="Servers" accent="mint" rightText="drag or +" />
            <div className="space-y-1.5">{SERVER_ITEMS.map(renderPaletteItem)}</div>
          </div>

          {/* CLIENTS */}
          <div className="space-y-1.5">
            <SectionHeader title="Clients" accent="cyan" rightText="drag or +" />
            <div className="space-y-1.5">{CLIENT_ITEMS.map(renderPaletteItem)}</div>
          </div>

          {/* NETWORK TOOLS */}
          <div className="space-y-2">
            <SectionHeader title="Network" accent="pink" />
            <div className="space-y-1.5">
              <PixelButton
                variant={toolMode === 'connect' ? 'cyan' : 'neutral'}
                size="sm"
                active={toolMode === 'connect'}
                className="w-full justify-start"
                onClick={() =>
                  setToolMode(toolMode === 'connect' ? 'select' : 'connect')
                }
                title="Click two devices on the canvas to connect them"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Connect Devices</span>
              </PixelButton>

              <PixelButton
                variant="danger"
                size="sm"
                className={`w-full justify-start ${
                  highlights.partitionButton ? 'ring-2 ring-[#fb7185] animate-pulse' : ''
                }`}
                disabled={snapshot.nodes.length < 2 || snapshot.links.length === 0}
                onClick={partitionNetwork}
              >
                <Split className="w-3.5 h-3.5" />
                <span>Network Partition</span>
              </PixelButton>

              {hasDisabledLinks && (
                <PixelButton
                  variant="mint"
                  size="xs"
                  className={`w-full justify-start ${
                    highlights.healButton ? 'ring-2 ring-[#34f59a] animate-pulse' : ''
                  }`}
                  onClick={healPartition}
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Heal Partition</span>
                </PixelButton>
              )}
            </div>
          </div>

          {/* COLLAPSIBLE PRESETS & ELECTION */}
          <div className="pt-1 border-t border-[#252c45]">
            <button
              type="button"
              onClick={() => setClusterToolsOpen((o) => !o)}
              className="w-full flex items-center justify-between py-1 text-[10px] font-pixel text-slate-300 hover:text-[#34f59a] cursor-pointer"
            >
              <span>PRESETS &amp; ELECTION</span>
              {clusterToolsOpen ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>

            {clusterToolsOpen && (
              <div className="pt-2 space-y-2">
                <PixelButton
                  variant="pink"
                  size="sm"
                  className={`w-full ${
                    highlightElection ? 'ring-2 ring-[#ff4fa3] animate-pulse' : ''
                  }`}
                  disabled={noOnlineServers}
                  onClick={() => triggerElection()}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Trigger Election</span>
                </PixelButton>

                <div className="grid grid-cols-3 gap-1">
                  {SIMULATION_PRESETS.map((p) => (
                    <PixelButton
                      key={p.id}
                      variant="neutral"
                      size="xs"
                      onClick={() => loadPreset(p.id)}
                      title={p.description}
                    >
                      {p.id === 'mesh' ? 'Mesh' : p.name}
                    </PixelButton>
                  ))}
                </div>

                <PixelButton
                  variant="neutral"
                  size="xs"
                  className="w-full"
                  disabled={snapshot.nodes.length === 0 && snapshot.links.length === 0}
                  onClick={clearNetwork}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear Canvas</span>
                </PixelButton>
              </div>
            )}
          </div>
        </>
      )}
    </PixelPanel>
  );
}
