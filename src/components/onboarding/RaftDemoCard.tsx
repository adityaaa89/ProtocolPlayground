import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Compass,
  Crown,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SkipForward,
  Zap,
} from 'lucide-react';
import { RAFT_DEMO_COMMAND, RAFT_DEMO_CRASH_AT_MS, RAFT_DEMO_WRITE_AT_MS } from '../../data/raftDemoScenario';
import { useSimulationStore } from '../../store/useSimulationStore';
import { PixelBorder, PixelButton } from '../ui';

const RAFT_STAGE_LABELS = [
  '1. Election',
  '2. Write',
  '3. Replicate',
  '4. Commit',
  '5. Failover',
];

export function RaftDemoCard() {
  const raftDemoMode = useSimulationStore((s) => s.raftDemoMode);
  const snapshot = useSimulationStore((s) => s.snapshot);
  const simStatus = useSimulationStore((s) => s.simStatus);
  const visualPace = useSimulationStore((s) => s.visualPace);

  const start = useSimulationStore((s) => s.start);
  const pause = useSimulationStore((s) => s.pause);
  const step = useSimulationStore((s) => s.step);
  const setVisualPace = useSimulationStore((s) => s.setVisualPace);
  const resetRaftDemo = useSimulationStore((s) => s.resetRaftDemo);
  const exploreFromRaftDemo = useSimulationStore((s) => s.exploreFromRaftDemo);
  const getShareableScenarioUrl = useSimulationStore((s) => s.getShareableScenarioUrl);

  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!raftDemoMode) return null;

  const leaderNode = snapshot.nodes.find(
    (n) => n.id === snapshot.metrics.currentLeaderId
  );
  const hasLeader = Boolean(leaderNode) && snapshot.metrics.electionsCompleted >= 1;
  const maxLogLength = snapshot.nodes.reduce(
    (max, n) => Math.max(max, n.raft?.log.length ?? 0),
    0
  );
  const maxCommitIndex = snapshot.nodes.reduce(
    (max, n) => Math.max(max, n.raft?.commitIndex ?? 0),
    0
  );
  const hasWrite = maxLogLength >= 1;
  const hasReplicatedToFollower =
    snapshot.nodes.filter((n) => (n.raft?.log.length ?? 0) >= 1).length >= 2;
  const hasCommit = maxCommitIndex >= 1;
  const hasCrash = snapshot.metrics.crashesCount >= 1;
  const failoverDone =
    hasCrash &&
    Boolean(leaderNode) &&
    snapshot.protocolState.leaderElectedAfterLastCrash;

  const stageIdx = failoverDone
    ? 5
    : hasCrash
    ? 4
    : hasCommit
    ? 3
    : hasWrite && hasReplicatedToFollower
    ? 2
    : hasWrite
    ? 2
    : hasLeader
    ? 1
    : 0;

  let badge = 'STAGE 1/5';
  let headline = '1. Electing Initial Leader via RequestVote';
  let detail =
    'Randomized simulated election timers race across 5 followers. The first candidate to collect 3/5 votes wins Term 1 leadership.';

  if (stageIdx === 1 && leaderNode) {
    badge = 'STAGE 2/5';
    headline = `2. ${leaderNode.label} Leads Term ${leaderNode.raft?.currentTerm ?? 1} — Client Write Next`;
    detail = `${leaderNode.label} sends quiet AppendEntries heartbeats every 250ms. At ${RAFT_DEMO_WRITE_AT_MS}ms, a client write ("${RAFT_DEMO_COMMAND}") arrives.`;
  } else if (stageIdx === 2 && leaderNode) {
    badge = 'STAGE 3/5';
    headline = `3. Replicating "${RAFT_DEMO_COMMAND}" to Followers`;
    detail = `${leaderNode.label} appended #1 locally as PENDING and dispatches AppendEntries RPCs across all followers.`;
  } else if (stageIdx === 3 && leaderNode) {
    badge = 'STAGE 4/5';
    headline = `4. Majority Committed #1 (${leaderNode.label})`;
    detail = `Once 3/5 servers stored entry #1, commitIndex advanced to 1 (COMMITTED). Leader crash triggers automatically at ${RAFT_DEMO_CRASH_AT_MS}ms.`;
  } else if (stageIdx === 4) {
    badge = 'STAGE 5/5';
    headline = '5. Term 1 Leader Crashed — Electing Successor';
    detail =
      'Heartbeats stopped. Surviving followers detect election timeout, advance to Term 2, and vote only for an up-to-date log.';
  } else if (stageIdx === 5 && leaderNode) {
    badge = 'COMPLETE';
    headline = `Failover Complete: ${leaderNode.label} Leads Term ${leaderNode.raft?.currentTerm ?? 2}`;
    detail = `${leaderNode.label} won majority quorum with "${RAFT_DEMO_COMMAND}" intact (#1 COMMITTED). Step, replay, or explore freely.`;
  }

  const handleCopyUrl = async () => {
    const { url } = getShareableScenarioUrl();
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
    } catch {
      // Clipboard fallback ignored cleanly in headless tests
    }
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 1800);
  };

  return (
    <div className="pointer-events-auto absolute bottom-3 left-3 z-20 w-[370px] sm:w-[440px] max-w-[calc(100%-24px)]">
      <PixelBorder accent="yellow" className="bg-[#0b0e17]/95 p-3 space-y-2.5 text-[11px]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#252c45] pb-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Zap className="w-3.5 h-3.5 text-[#fde047] shrink-0" />
            <span className="font-pixel text-[10px] text-[#fde047] truncate">
              RAFT IN ACTION // SEED 42
            </span>
          </div>
          <span
            className={`px-1.5 py-0.5 text-[9px] font-bold border shrink-0 ${
              stageIdx === 5
                ? 'bg-[#34f59a]/20 border-[#34f59a] text-[#34f59a]'
                : 'bg-[#fde047]/12 border-[#fde047]/70 text-[#fde047]'
            }`}
          >
            {badge}
          </span>
        </div>

        {/* 5-Stage Timeline */}
        <div className="grid grid-cols-5 gap-1">
          {RAFT_STAGE_LABELS.map((label, idx) => {
            const done = stageIdx > idx;
            const active = stageIdx === idx;
            return (
              <div
                key={label}
                className={`px-1 py-1 border text-[8.5px] font-bold flex items-center justify-center gap-0.5 truncate ${
                  done
                    ? 'bg-[#34f59a]/15 border-[#34f59a] text-[#34f59a]'
                    : active
                    ? 'bg-[#fde047]/15 border-[#fde047] text-[#fde047]'
                    : 'bg-[#06070d] border-[#252c45] text-slate-400'
                }`}
              >
                {done && <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />}
                <span className="truncate">{label}</span>
              </div>
            );
          })}
        </div>

        {/* Plain-language Stage Status */}
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-slate-100">
            {leaderNode && <Crown className="w-3.5 h-3.5 text-[#34f59a] shrink-0" />}
            <span>{headline}</span>
          </div>
          <p className="text-slate-300 leading-relaxed">{detail}</p>
        </div>

        {/* Compact Visual Key */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 bg-[#06070d] border border-[#252c45] text-[9px] text-slate-300">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 bg-[#34f59a]" />
              <strong className="text-[#34f59a]">LEADER</strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 bg-[#64748b]" />
              <span>FOLLOWER</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 bg-[#fde047]" />
              <span className="text-[#fde047]">PENDING</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 bg-[#38bdf8]" />
              <span className="text-[#38bdf8]">COMMITTED</span>
            </span>
          </div>
          <span className="tabular-nums text-slate-400">
            T=<strong className="text-slate-100">{snapshot.simTimeMs}ms</strong>
          </span>
        </div>

        {/* Replay & Simulation Controls */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-[#1e253d]">
          <div className="flex flex-wrap items-center gap-1">
            <PixelButton
              variant="neutral"
              size="xs"
              onClick={() => (simStatus === 'running' ? pause() : start())}
              title="Pause or resume simulation"
            >
              {simStatus === 'running' ? (
                <Pause className="w-3 h-3" />
              ) : (
                <Play className="w-3 h-3" />
              )}
              <span>{simStatus === 'running' ? 'Pause' : 'Resume'}</span>
            </PixelButton>

            <PixelButton
              variant="neutral"
              size="xs"
              disabled={snapshot.queuedEventCount === 0}
              onClick={step}
              title="Advance one discrete simulation event"
            >
              <SkipForward className="w-3 h-3" />
              <span>Step</span>
            </PixelButton>

            <PixelButton
              variant="neutral"
              size="xs"
              onClick={() => resetRaftDemo(false)}
              title="Reset scenario paused at T=0ms"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </PixelButton>

            <PixelButton
              variant="yellow"
              size="xs"
              onClick={() => resetRaftDemo(true)}
              title="Replay deterministic Raft trace from T=0ms"
            >
              <Play className="w-3 h-3" />
              <span>Replay</span>
            </PixelButton>

            <PixelButton
              variant={visualPace < 1 ? 'cyan' : 'neutral'}
              size="xs"
              onClick={() => setVisualPace(visualPace < 1 ? 1 : 0.25)}
              title="Toggle packet animation pace"
            >
              <span>{visualPace < 1 ? `${visualPace}x` : '1x'}</span>
            </PixelButton>
          </div>

          <div className="flex items-center gap-1">
            <PixelButton
              variant={copiedUrl ? 'mint' : 'neutral'}
              size="xs"
              onClick={handleCopyUrl}
              title="Copy shareable URL for this Raft demo"
            >
              {copiedUrl ? (
                <Check className="w-3 h-3" />
              ) : (
                <Share2 className="w-3 h-3" />
              )}
              <span>{copiedUrl ? 'Copied' : 'URL'}</span>
            </PixelButton>

            <PixelButton
              variant="mint"
              size="xs"
              onClick={exploreFromRaftDemo}
              title="Close walkthrough and explore cluster freely"
            >
              <Compass className="w-3 h-3" />
              <span>Explore</span>
            </PixelButton>
          </div>
        </div>
      </PixelBorder>
    </div>
  );
}
