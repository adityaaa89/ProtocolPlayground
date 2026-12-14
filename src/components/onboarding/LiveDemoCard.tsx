import { useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Crown,
  Pause,
  Play,
  RotateCcw,
  Skull,
  Zap,
} from 'lucide-react';
import { useSimulationStore } from '../../store/useSimulationStore';
import { PixelBorder, PixelButton } from '../ui';

const PACKET_LEGEND = [
  { color: 'bg-[#ff4fa3]', textColor: 'text-[#ff85c2]', label: 'ELECTION', meaning: 'Challenge higher peers' },
  { color: 'bg-[#38bdf8]', textColor: 'text-[#38bdf8]', label: 'OK', meaning: 'Higher peer responds' },
  { color: 'bg-[#fde047]', textColor: 'text-[#fde047]', label: 'COORDINATOR', meaning: 'Announce new leader' },
  { color: 'bg-[#34f59a]', textColor: 'text-[#34f59a]', label: 'HEARTBEAT', meaning: 'Leader is alive' },
];

export function LiveDemoCard() {
  const liveDemoMode = useSimulationStore((s) => s.liveDemoMode);
  const snapshot = useSimulationStore((s) => s.snapshot);
  const simStatus = useSimulationStore((s) => s.simStatus);
  const visualPace = useSimulationStore((s) => s.visualPace);

  const start = useSimulationStore((s) => s.start);
  const pause = useSimulationStore((s) => s.pause);
  const setVisualPace = useSimulationStore((s) => s.setVisualPace);
  const crashNode = useSimulationStore((s) => s.crashNode);
  const selectNode = useSimulationStore((s) => s.selectNode);
  const resetLiveDemo = useSimulationStore((s) => s.resetLiveDemo);
  const exploreFromLiveDemo = useSimulationStore((s) => s.exploreFromLiveDemo);

  const [showLegend, setShowLegend] = useState(true);

  if (!liveDemoMode) return null;

  const leaderNode = snapshot.nodes.find(
    (n) => n.id === snapshot.metrics.currentLeaderId
  );
  const hasElected = snapshot.metrics.electionsCompleted >= 1;
  const hasCrashed = snapshot.metrics.crashesCount >= 1;
  const failoverComplete =
    hasCrashed &&
    Boolean(leaderNode) &&
    snapshot.protocolState.leaderElectedAfterLastCrash;
  const onlineServersCount = snapshot.nodes.filter(
    (n) => n.status === 'online'
  ).length;

  // Compute clear 3-stage progress: 0 = Electing, 1 = Ready to Crash, 2 = Detecting Failover, 3 = Failover Complete
  const stageIndex = failoverComplete
    ? 3
    : hasCrashed
    ? 2
    : hasElected && leaderNode
    ? 1
    : 0;

  let badgeLabel = 'STEP 1 OF 3';
  let headline = '1. Electing the First Leader';
  let explanation =
    'Every server has a priority (P10 to P50). Node-1 (P10) asks stronger servers to take charge while moving packets show each message.';
  let whyNote =
    'Rule: Higher priority always wins (Bully algorithm).';

  if (stageIndex === 1 && leaderNode) {
    badgeLabel = 'STEP 2 OF 3';
    headline = `2. ${leaderNode.label} (P${leaderNode.priority}) Won! Now Break It`;
    explanation = `${leaderNode.label} holds the highest priority (P${leaderNode.priority}), so it turned green and sends periodic HEARTBEAT packets to followers.`;
    whyNote =
      'Click "Crash Leader" below to simulate a sudden server outage and test recovery.';
  } else if (stageIndex === 2) {
    badgeLabel = 'STEP 3 OF 3';
    headline = '3. Leader Crashed — Waiting for Timeout';
    explanation =
      'Notice the crashed server turned dark and stopped sending green HEARTBEATs. Surviving followers wait 2200ms before starting a new election.';
    whyNote =
      'Watch the Event Timeline and canvas: followers will emit LEADER_TIMEOUT and elect the next strongest node.';
  } else if (stageIndex === 3 && leaderNode) {
    badgeLabel = 'COMPLETE';
    headline = `Failover Complete: ${leaderNode.label} (P${leaderNode.priority}) Took Over`;
    explanation = `Without manual intervention, surviving nodes detected the crash and agreed on ${leaderNode.label} (P${leaderNode.priority}) as the new green LEADER.`;
    whyNote =
      'You can now explore the workspace freely, restart Node-5 to watch it reclaim leadership, or reset this demo.';
  }

  const stageLabels = ['1. Elect Leader', '2. Crash Leader', '3. Failover'];

  return (
    <div className="pointer-events-auto absolute bottom-3 left-3 z-20 w-[350px] sm:w-[400px] max-w-[calc(100%-24px)]">
      <PixelBorder accent="mint" className="bg-[#0b0e17]/95 p-3 space-y-2.5 text-[11px]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#252c45] pb-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Zap className="w-3.5 h-3.5 text-[#fde047] shrink-0" />
            <span className="font-pixel text-[10px] text-[#34f59a] truncate">
              LIVE DEMO // BULLY ELECTION
            </span>
          </div>
          <span
            className={`px-1.5 py-0.5 text-[9px] font-bold border shrink-0 ${
              stageIndex === 3
                ? 'bg-[#34f59a]/20 border-[#34f59a] text-[#34f59a]'
                : leaderNode
                ? 'bg-[#34f59a]/12 border-[#34f59a]/70 text-[#34f59a]'
                : 'bg-[#ff4fa3]/15 border-[#ff4fa3] text-[#ff85c2]'
            }`}
          >
            {badgeLabel}
          </span>
        </div>

        {/* 3-Step Visual Progress Track */}
        <div className="grid grid-cols-3 gap-1">
          {stageLabels.map((lbl, idx) => {
            const done = stageIndex > idx;
            const active = stageIndex === idx;
            return (
              <div
                key={lbl}
                className={`px-1.5 py-1 border text-[9px] font-bold flex items-center gap-1 truncate ${
                  done
                    ? 'bg-[#34f59a]/15 border-[#34f59a] text-[#34f59a]'
                    : active
                    ? 'bg-[#ff4fa3]/15 border-[#ff4fa3] text-[#ff85c2]'
                    : 'bg-[#06070d] border-[#252c45] text-slate-400'
                }`}
              >
                {done && <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />}
                <span className="truncate">{lbl}</span>
              </div>
            );
          })}
        </div>

        {/* Narrative Explanation */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-slate-100">
            {leaderNode && <Crown className="w-3.5 h-3.5 text-[#34f59a] shrink-0" />}
            <span>{headline}</span>
          </div>
          <p className="text-slate-300 leading-relaxed">{explanation}</p>
          <p className="px-2 py-1 bg-[#06070d] border-l-2 border-[#38bdf8] text-[10px] text-slate-300 leading-snug">
            {whyNote}
          </p>
        </div>

        {/* Packet Color Legend */}
        <div className="border-t border-[#1e253d] pt-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <button
              type="button"
              onClick={() => setShowLegend((v) => !v)}
              className="text-[#38bdf8] hover:underline font-semibold cursor-pointer"
            >
              {showLegend ? 'Hide packet legend' : 'Show packet legend'}
            </button>
            <span className="text-slate-400 tabular-nums">
              Active packets:{' '}
              <strong className="text-[#34f59a]">
                {snapshot.inFlightMessages.length}
              </strong>{' '}
              • T=<strong className="text-slate-200">{snapshot.simTimeMs}ms</strong>
            </span>
          </div>

          {showLegend && (
            <div className="grid grid-cols-2 gap-1 mt-1.5">
              {PACKET_LEGEND.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center gap-1.5 px-1.5 py-1 bg-[#06070d] border border-[#252c45] text-[9px]"
                >
                  <span className={`w-2 h-2 shrink-0 ${item.color}`} />
                  <span className={`font-bold shrink-0 ${item.textColor}`}>
                    {item.label}:
                  </span>
                  <span className="text-slate-400 truncate">{item.meaning}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Controls & Next Actions */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-[#1e253d]">
          <div className="flex flex-wrap items-center gap-1.5">
            {leaderNode && onlineServersCount > 1 && (
              <PixelButton
                variant="danger"
                size="xs"
                onClick={() => {
                  selectNode(leaderNode.id);
                  crashNode(leaderNode.id);
                }}
                className={!hasCrashed ? 'ring-1 ring-[#fb7185] animate-pulse' : ''}
              >
                <Skull className="w-3 h-3" />
                <span>Crash {leaderNode.label}</span>
              </PixelButton>
            )}

            <PixelButton
              variant="neutral"
              size="xs"
              onClick={() => (simStatus === 'running' ? pause() : start())}
              title="Pause or resume demo"
            >
              {simStatus === 'running' ? (
                <Pause className="w-3 h-3" />
              ) : (
                <Play className="w-3 h-3" />
              )}
              <span>{simStatus === 'running' ? 'Pause' : 'Resume'}</span>
            </PixelButton>

            <PixelButton
              variant={visualPace < 1 ? 'cyan' : 'neutral'}
              size="xs"
              onClick={() => setVisualPace(visualPace < 1 ? 1 : 0.25)}
              title="Toggle slow-motion packet inspection"
            >
              <span>{visualPace < 1 ? '0.25x Slow-Mo' : '1x Speed'}</span>
            </PixelButton>

            <PixelButton
              variant="neutral"
              size="xs"
              onClick={resetLiveDemo}
              title="Reset deterministic 5-node demo from T=0ms"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </PixelButton>
          </div>

          {hasElected && (
            <PixelButton
              variant="mint"
              size="xs"
              onClick={exploreFromLiveDemo}
              className={stageIndex === 3 ? 'ring-1 ring-[#34f59a]' : ''}
            >
              <Compass className="w-3 h-3" />
              <span>Explore the Simulation</span>
            </PixelButton>
          )}
        </div>
      </PixelBorder>
    </div>
  );
}
