import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Compass,
  FileJson,
  FolderOpen,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  Save,
  Share2,
  SkipForward,
  X,
} from 'lucide-react';
import { useSimulationStore } from '../../store/useSimulationStore';
import { getGuidedUiHighlights } from '../onboarding/guidedProgress';
import { PixelBorder, PixelButton, StatusIndicator, type StatusKind } from '../ui';
import { TraceModal } from './TraceModal';

const SPEEDS = [0.5, 1, 2, 4];

function MiniRackLogo() {
  return (
    <svg
      width="20"
      height="18"
      viewBox="0 0 20 18"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="1" y="1" width="18" height="7" fill="#131a2e" stroke="#34f59a" strokeWidth="1.5" />
      <rect x="3" y="3" width="2" height="3" fill="#34f59a" />
      <rect x="7" y="4" width="8" height="1" fill="#475569" />
      <rect x="1" y="10" width="18" height="7" fill="#131a2e" stroke="#ff4fa3" strokeWidth="1.5" />
      <rect x="3" y="12" width="2" height="3" fill="#ff4fa3" />
      <rect x="7" y="13" width="8" height="1" fill="#475569" />
    </svg>
  );
}

export function TopHudBar() {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const simStatus = useSimulationStore((s) => s.simStatus);
  const simTimeMs = snapshot.simTimeMs;
  const queuedEventCount = snapshot.queuedEventCount;
  const speed = useSimulationStore((s) => s.speed);
  const visualPace = useSimulationStore((s) => s.visualPace);
  const algorithm = useSimulationStore((s) => s.algorithm);
  const experimentName = useSimulationStore((s) => s.experimentName);
  const guidedMode = useSimulationStore((s) => s.guidedMode);
  const playgroundMode = useSimulationStore((s) => s.playgroundMode);
  const savedConfigExists = useSimulationStore((s) => s.savedConfigExists);
  const lastSavedAt = useSimulationStore((s) => s.lastSavedAt);

  const navigateToModes = useSimulationStore((s) => s.navigateToModes);
  const navigateToExperiments = useSimulationStore((s) => s.navigateToExperiments);
  const navigateToLanding = useSimulationStore((s) => s.navigateToLanding);
  const setExperimentName = useSimulationStore((s) => s.setExperimentName);
  const saveConfiguration = useSimulationStore((s) => s.saveConfiguration);
  const loadSavedConfiguration = useSimulationStore((s) => s.loadSavedConfiguration);
  const start = useSimulationStore((s) => s.start);
  const pause = useSimulationStore((s) => s.pause);
  const step = useSimulationStore((s) => s.step);
  const reset = useSimulationStore((s) => s.reset);
  const setSpeed = useSimulationStore((s) => s.setSpeed);
  const setVisualPace = useSimulationStore((s) => s.setVisualPace);
  const setAlgorithm = useSimulationStore((s) => s.setAlgorithm);
  const activeExperimentId = useSimulationStore((s) => s.activeExperimentId);
  const guidedStepIndex = useSimulationStore((s) => s.guidedStepIndex);
  const guidedCompleted = useSimulationStore((s) => s.guidedCompleted);
  const resetActiveExperiment = useSimulationStore((s) => s.resetActiveExperiment);
  const openGuidedExperiment = useSimulationStore((s) => s.openGuidedExperiment);
  const closeGuidedExperiment = useSimulationStore((s) => s.closeGuidedExperiment);
  const getShareableScenarioUrl = useSimulationStore((s) => s.getShareableScenarioUrl);
  const scenarioUrlWarnings = useSimulationStore((s) => s.scenarioUrlWarnings);
  const clearScenarioUrlWarnings = useSimulationStore((s) => s.clearScenarioUrlWarnings);
  const loadedFaultTrace = useSimulationStore((s) => s.loadedFaultTrace);
  const replayFaultTrace = useSimulationStore((s) => s.replayFaultTrace);
  const launchRaftDemo = useSimulationStore((s) => s.launchRaftDemo);

  const [guideOpen, setGuideOpen] = useState(false);
  const [traceModalOpen, setTraceModalOpen] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [justLoaded, setJustLoaded] = useState(false);
  const [justCopiedLink, setJustCopiedLink] = useState(false);
  const [shareNotice, setShareNotice] = useState<{
    hash: string;
    limitations: string[];
    clipboardOk: boolean;
  } | null>(null);
  const highlights = getGuidedUiHighlights({
    guidedMode,
    activeExperimentId,
    guidedStepIndex,
    guidedCompleted,
    snapshot,
  });
  const highlightStart = highlights.startButton;

  useEffect(() => {
    if (!lastSavedAt) return;
    setJustSaved(true);
    const id = window.setTimeout(() => setJustSaved(false), 1600);
    return () => window.clearTimeout(id);
  }, [lastSavedAt]);

  useEffect(() => {
    if (!guideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGuideOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideOpen]);

  const handleCopyScenarioLink = async () => {
    const { hash, url, limitations } = getShareableScenarioUrl();
    let clipboardOk = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        clipboardOk = true;
      }
    } catch {
      clipboardOk = false;
    }
    setJustCopiedLink(true);
    window.setTimeout(() => setJustCopiedLink(false), 2000);
    setShareNotice({ hash, limitations, clipboardOk });
  };

  const statusBadge: StatusKind =
    simStatus === 'running' ? 'live' : simStatus === 'paused' ? 'paused' : 'online';
  const statusLabel =
    simStatus === 'running' ? 'RUNNING' : simStatus === 'paused' ? 'PAUSED' : 'READY';

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-4 py-2 bg-[#090c15] border-b-2 border-[#252c45] shrink-0">
        {/* Left: Mode Nav, Brand, Project Name & Save */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <PixelButton
            variant="neutral"
            size="xs"
            onClick={() =>
              playgroundMode === 'structured'
                ? navigateToExperiments()
                : navigateToModes()
            }
            title="Switch mode"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>{playgroundMode === 'structured' ? 'Experiments' : 'Modes'}</span>
          </PixelButton>

          <button
            type="button"
            onClick={navigateToLanding}
            className="flex items-center gap-2 shrink-0 text-left cursor-pointer group"
            title="Return to Landing Page"
          >
            <div className="w-7 h-7 flex items-center justify-center bg-[#0d1220] border-2 border-[#34f59a]/70 shadow-[2px_2px_0_#000] group-hover:border-[#34f59a]">
              <MiniRackLogo />
            </div>
            <div className="hidden xl:block">
              <h1 className="font-pixel text-xs text-[#34f59a] tracking-wide leading-none">
                PROTOCOL PLAYGROUND
              </h1>
              <p className="text-[9px] text-slate-400 mt-0.5">
                {playgroundMode === 'structured' ? 'STRUCTURED LAB' : 'FREE PLAYGROUND'}
              </p>
            </div>
          </button>

          {playgroundMode === 'free' ? (
            <>
              <label className="flex items-center gap-1.5 bg-[#06070d] border-2 border-[#252c45] px-2 py-1">
                <span className="text-[10px] text-[#ff7ec0] font-bold uppercase shrink-0">
                  PROJECT
                </span>
                <input
                  type="text"
                  aria-label="Project name"
                  value={experimentName}
                  onChange={(e) => setExperimentName(e.target.value)}
                  className="w-32 sm:w-44 bg-transparent text-xs font-medium text-slate-100 focus:outline-none focus:text-[#34f59a]"
                />
              </label>

              <PixelButton
                variant={justSaved ? 'mint' : 'neutral'}
                size="xs"
                onClick={saveConfiguration}
                title="Save current topology and link settings in browser storage"
              >
                {justSaved ? <Check className="w-3 h-3" /> : <Save className="w-3 h-3" />}
                <span>{justSaved ? 'Saved' : 'Save'}</span>
              </PixelButton>

              {savedConfigExists && (
                <PixelButton
                  variant={justLoaded ? 'cyan' : 'neutral'}
                  size="xs"
                  onClick={() => {
                    if (loadSavedConfiguration()) {
                      setJustLoaded(true);
                      window.setTimeout(() => setJustLoaded(false), 1600);
                    }
                  }}
                  title="Restore last saved network configuration"
                >
                  {justLoaded ? (
                    <Check className="w-3 h-3 text-[#38bdf8]" />
                  ) : (
                    <FolderOpen className="w-3 h-3 text-[#38bdf8]" />
                  )}
                  <span className="hidden sm:inline">{justLoaded ? 'Loaded' : 'Load'}</span>
                </PixelButton>
              )}

              <div
                role="group"
                aria-label="Consensus protocol"
                className="flex items-center border-2 border-[#252c45] bg-[#06070d]"
              >
                {(['bully', 'raft'] as const).map((proto) => (
                  <button
                    key={proto}
                    type="button"
                    aria-pressed={algorithm === proto}
                    onClick={() => setAlgorithm(proto)}
                    title={
                      proto === 'bully'
                        ? 'Bully election: highest-priority server becomes leader'
                        : 'Raft consensus: quorum voting, heartbeats, and replicated logs'
                    }
                    className={`px-2 py-1 text-[10px] font-bold uppercase cursor-pointer transition-colors ${
                      algorithm === proto
                        ? 'bg-[#ff4fa3] text-[#05050a]'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {proto}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5 bg-[#06070d] border-2 border-[#ff4fa3]/60 px-2.5 py-1">
                <span className="text-[10px] text-[#ff7ec0] font-bold uppercase shrink-0">
                  MISSION
                </span>
                <span className="text-xs font-semibold text-slate-100 truncate max-w-[160px] sm:max-w-[230px]">
                  {experimentName}
                </span>
              </div>
              {activeExperimentId && (
                <PixelButton
                  variant={guidedMode ? 'neutral' : 'mint'}
                  size="xs"
                  onClick={() =>
                    guidedMode ? closeGuidedExperiment() : openGuidedExperiment()
                  }
                  title={
                    guidedMode
                      ? 'Hide mission instruction card'
                      : 'Reopen mission instructions, objective, and reset controls'
                  }
                >
                  <Compass className="w-3 h-3" />
                  <span>{guidedMode ? 'Hide Guide' : 'Open Mission Guide'}</span>
                </PixelButton>
              )}
            </>
          )}
        </div>

        {/* Right: Simulation Status, Clock, Controls & Guide */}
        <div className="flex flex-wrap items-center gap-2">
          <StatusIndicator
            status={statusBadge}
            label={statusLabel}
            pulse={simStatus === 'running'}
          />

          <div className="hidden md:flex items-center gap-1 px-2 py-0.5 bg-[#06070d] border border-[#252c45] text-[11px] tabular-nums">
            <span className="text-slate-500">T=</span>
            <span className="text-slate-200 font-semibold">{simTimeMs}ms</span>
          </div>

          <PixelButton
            variant="mint"
            size="sm"
            active={simStatus === 'running'}
            disabled={simStatus === 'running'}
            onClick={start}
            className={highlightStart ? 'ring-2 ring-[#34f59a] animate-pulse' : ''}
          >
            <Play className="w-3.5 h-3.5" />
            <span>Start</span>
          </PixelButton>

          <PixelButton
            variant="yellow"
            size="sm"
            active={simStatus === 'paused'}
            disabled={simStatus !== 'running'}
            onClick={pause}
          >
            <Pause className="w-3.5 h-3.5" />
            <span>Pause</span>
          </PixelButton>

          <PixelButton
            variant="neutral"
            size="sm"
            disabled={queuedEventCount === 0}
            onClick={step}
            title="Advance exactly one discrete event"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Step</span>
          </PixelButton>

          <PixelButton
            variant="pink"
            size="sm"
            onClick={() => (activeExperimentId ? resetActiveExperiment() : reset())}
            title={
              activeExperimentId
                ? 'Reset experiment topology and restart at Step 1'
                : 'Reset simulation clock and metrics'
            }
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </PixelButton>

          <div className="flex items-center gap-1.5 pl-1.5 border-l border-[#252c45]">
            <div
              role="group"
              aria-label="Simulation speed"
              className="flex items-center border-2 border-[#252c45] bg-[#06070d]"
            >
              {SPEEDS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  aria-pressed={speed === sp}
                  onClick={() => setSpeed(sp)}
                  className={`px-2 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
                    speed === sp
                      ? 'bg-[#34f59a] text-[#05050a]'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>

            <PixelButton
              variant={visualPace < 1 ? 'cyan' : 'neutral'}
              size="xs"
              active={visualPace < 1}
              onClick={() => setVisualPace(visualPace < 1 ? 1 : 0.25)}
              title="Slow down or restore visual packet speed (1x real-time vs 0.25x slow-motion)"
            >
              <span>{visualPace < 1 ? 'Packets: 0.25x' : 'Packets: 1x'}</span>
            </PixelButton>
          </div>

          <div className="flex items-center gap-1.5 pl-1.5 border-l border-[#252c45]">
            <PixelButton
              variant={justCopiedLink ? 'mint' : 'neutral'}
              size="xs"
              onClick={handleCopyScenarioLink}
              title="Copy a shareable URL representing the current scenario parameters"
            >
              {justCopiedLink ? (
                <Check className="w-3 h-3 text-[#34f59a]" />
              ) : (
                <Share2 className="w-3 h-3 text-[#38bdf8]" />
              )}
              <span>{justCopiedLink ? 'Copied!' : 'Share'}</span>
            </PixelButton>

            <PixelButton
              variant={loadedFaultTrace ? 'cyan' : 'neutral'}
              size="xs"
              onClick={() => setTraceModalOpen(true)}
              title="Export or replay deterministic JSON fault traces"
            >
              <FileJson className="w-3 h-3 text-[#38bdf8]" />
              <span>Trace</span>
            </PixelButton>

            {loadedFaultTrace && (
              <PixelButton
                variant="pink"
                size="xs"
                onClick={() => replayFaultTrace(true)}
                title="Reset to T=0ms and deterministically replay loaded fault trace"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Replay</span>
              </PixelButton>
            )}

            <PixelButton
              variant="neutral"
              size="sm"
              onClick={() => setGuideOpen(true)}
              aria-label="Open simulator guide"
              title="Quick Guide"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#38bdf8]" />
            </PixelButton>
          </div>
        </div>
      </header>

      {(shareNotice || scenarioUrlWarnings.length > 0) && (
        <div
          role="status"
          className="px-4 py-2 bg-[#0d1220] border-b-2 border-[#252c45] flex flex-wrap items-start justify-between gap-2 text-[11px]"
        >
          <div className="space-y-1 min-w-0">
            {shareNotice && (
              <div>
                <p className="text-slate-200 font-semibold">
                  {shareNotice.clipboardOk
                    ? 'Scenario link copied to clipboard:'
                    : 'Shareable scenario URL ready (copy below):'}{' '}
                  <code className="px-1.5 py-0.5 bg-[#06070d] border border-[#252c45] text-[#34f59a] break-all">
                    {shareNotice.hash}
                  </code>
                </p>
                {shareNotice.limitations.length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-[10px] text-[#fde047] list-disc list-inside">
                    {shareNotice.limitations.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {scenarioUrlWarnings.length > 0 && (
              <div className="flex items-start gap-1.5 text-[10px] text-[#ff85c2]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  URL parameter warning: {scenarioUrlWarnings.join(' ')}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setShareNotice(null);
              clearScenarioUrlWarnings();
            }}
            className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
            aria-label="Dismiss scenario link notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Protocol Playground Quick Guide"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGuideOpen(false);
          }}
        >
          <PixelBorder accent="mint" className="w-full max-w-lg p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#252c45] pb-2">
              <h2 className="font-pixel text-xs text-[#34f59a]">
                {playgroundMode === 'structured'
                  ? 'STRUCTURED EXPERIMENT — QUICK GUIDE'
                  : 'FREE PLAYGROUND — QUICK GUIDE'}
              </h2>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                aria-label="Close guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <div>
                <p className="font-bold text-slate-100">1. Drag Devices &amp; Connect</p>
                <p className="text-slate-400">
                  Drag servers or clients from the left Device Palette onto the canvas. Use
                  the <span className="text-[#38bdf8]">Connect</span> tool (or drag node
                  handles) to link devices.
                </p>
              </div>
              <div>
                <p className="font-bold text-slate-100">2. Contextual Inspection</p>
                <p className="text-slate-400">
                  Click any server, client, or link to open its contextual inspector on the
                  right—send client requests, crash/restart servers, or edit link latency.
                </p>
              </div>
              <div>
                <p className="font-bold text-slate-100">3. Switch Protocol, Partition &amp; Replicate</p>
                <p className="text-slate-400">
                  Switch between <span className="text-[#ff7ec0]">BULLY</span> (highest
                  priority wins) and <span className="text-[#fde047]">RAFT</span> (majority
                  quorum &amp; log replication). Press <span className="text-[#34f59a]">Start</span>{' '}
                  to run, select the green Leader to replicate Raft writes, or click{' '}
                  <span className="text-[#ff7ec0]">Network Partition</span> to test split recovery.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#252c45]">
              {playgroundMode === 'free' ? (
                <div className="flex flex-wrap items-center gap-2">
                  <PixelButton
                    variant="yellow"
                    size="sm"
                    onClick={() => {
                      setGuideOpen(false);
                      launchRaftDemo();
                    }}
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Raft in Action</span>
                  </PixelButton>
                  <PixelButton
                    variant="cyan"
                    size="sm"
                    onClick={() => {
                      setGuideOpen(false);
                      navigateToExperiments();
                    }}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>Experiments</span>
                  </PixelButton>
                </div>
              ) : (
                <span className="text-[10px] text-slate-400">
                  Follow the mission card in the bottom-left corner.
                </span>
              )}
              <PixelButton variant="mint" size="sm" onClick={() => setGuideOpen(false)}>
                Got it
              </PixelButton>
            </div>
          </PixelBorder>
        </div>
      )}

      <TraceModal open={traceModalOpen} onClose={() => setTraceModalOpen(false)} />
    </>
  );
}
