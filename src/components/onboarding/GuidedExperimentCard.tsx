import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  HelpCircle,
  Play,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-react';
import { getExperimentById } from '../../data/experiments';
import { useSimulationStore } from '../../store/useSimulationStore';
import { EventLogRow, PixelBorder, PixelButton, SectionHeader } from '../ui';
import { GUIDED_STEPS, getGuidedProgress } from './guidedProgress';

export function GuidedExperimentCard() {
  const playgroundMode = useSimulationStore((s) => s.playgroundMode);
  const guidedMode = useSimulationStore((s) => s.guidedMode);
  const activeExperimentId = useSimulationStore((s) => s.activeExperimentId);
  const guidedStepIndex = useSimulationStore((s) => s.guidedStepIndex);
  const guidedCompleted = useSimulationStore((s) => s.guidedCompleted);
  const guidedValidationError = useSimulationStore((s) => s.guidedValidationError);
  const stepBaselineSnapshot = useSimulationStore((s) => s.stepBaselineSnapshot);
  const snapshot = useSimulationStore((s) => s.snapshot);

  const openGuidedExperiment = useSimulationStore((s) => s.openGuidedExperiment);
  const closeGuidedExperiment = useSimulationStore((s) => s.closeGuidedExperiment);
  const startGuidedExperiment = useSimulationStore((s) => s.startGuidedExperiment);
  const launchExperiment = useSimulationStore((s) => s.launchExperiment);
  const advanceGuidedStep = useSimulationStore((s) => s.advanceGuidedStep);
  const repeatGuidedStep = useSimulationStore((s) => s.repeatGuidedStep);
  const resetActiveExperiment = useSimulationStore((s) => s.resetActiveExperiment);
  const navigateToExperiments = useSimulationStore((s) => s.navigateToExperiments);
  const start = useSimulationStore((s) => s.start);
  const triggerElection = useSimulationStore((s) => s.triggerElection);
  const sendMessage = useSimulationStore((s) => s.sendMessage);
  const crashNode = useSimulationStore((s) => s.crashNode);
  const restartNode = useSimulationStore((s) => s.restartNode);
  const updateLink = useSimulationStore((s) => s.updateLink);
  const partitionNetwork = useSimulationStore((s) => s.partitionNetwork);
  const healPartition = useSimulationStore((s) => s.healPartition);
  const selectNode = useSimulationStore((s) => s.selectNode);

  const [minimized, setMinimized] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);

  const activeExp = activeExperimentId ? getExperimentById(activeExperimentId) : null;
  const summaryOpen = Boolean(guidedMode && activeExp && guidedCompleted);

  useEffect(() => {
    if (!summaryOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeGuidedExperiment();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [summaryOpen, closeGuidedExperiment]);

  if (!guidedMode) {
    if (playgroundMode === 'structured' && activeExp) {
      const safeStep = Math.min(guidedStepIndex + 1, activeExp.steps.length);
      return (
        <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex items-center gap-2 p-2 bg-[#0b0e17]/95 border-2 border-[#34f59a]/80 shadow-[3px_3px_0_#000]">
          <Compass className="w-3.5 h-3.5 text-[#34f59a] shrink-0" />
          <div className="text-[11px] min-w-0">
            <span className="font-pixel text-[10px] text-[#34f59a] block truncate max-w-[190px]">
              {activeExp.title}
            </span>
            <span className="text-[10px] text-slate-400">
              {guidedCompleted
                ? 'Experiment Complete'
                : `Step ${safeStep}/${activeExp.steps.length}`}
            </span>
          </div>
          <PixelButton variant="mint" size="xs" onClick={openGuidedExperiment}>
            <span>Reopen Guide</span>
          </PixelButton>
          <PixelButton
            variant="neutral"
            size="xs"
            onClick={resetActiveExperiment}
            title="Reset experiment to initial setup and Step 1"
          >
            <RotateCcw className="w-3 h-3" />
          </PixelButton>
        </div>
      );
    }
    return null;
  }

  // --- END-OF-EXPERIMENT SUMMARY MODAL FOR STRUCTURED EXPERIMENTS ---
  if (activeExp && guidedCompleted) {
    const summary = activeExp.buildSummary(snapshot);
    return (
      <div
        className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Experiment Results Summary"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeGuidedExperiment();
        }}
      >
        <PixelBorder accent="mint" className="w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
          <header className="flex items-center justify-between px-5 py-3 bg-[#101827] border-b-2 border-[#252c45]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#34f59a]" />
              <h2 className="font-pixel text-xs sm:text-sm text-[#34f59a]">
                EXPERIMENT COMPLETED // {activeExp.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={closeGuidedExperiment}
              className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
              aria-label="Close summary"
            >
              <X className="w-4 h-4" />
            </button>
          </header>

          <div className="p-5 overflow-y-auto space-y-4 text-xs">
            {/* What happened & Why it happened */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 bg-[#06070d] border border-[#252c45] space-y-1.5">
                <SectionHeader title="What Happened" accent="mint" />
                <p className="text-slate-200 leading-relaxed">{summary.whatHappened}</p>
              </div>
              <div className="p-3 bg-[#06070d] border border-[#252c45] space-y-1.5">
                <SectionHeader title="Why It Happened" accent="pink" />
                <p className="text-slate-300 leading-relaxed">{summary.whyItHappened}</p>
              </div>
            </div>

            {/* Key Metrics */}
            <div className="space-y-2">
              <SectionHeader title="Key Metrics" accent="yellow" />
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="block text-[9px] text-slate-400">SENT</span>
                  <strong className="text-sm text-[#34f59a] tabular-nums">
                    {snapshot.metrics.messagesSent}
                  </strong>
                </div>
                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="block text-[9px] text-slate-400">DELIVERED</span>
                  <strong className="text-sm text-[#38bdf8] tabular-nums">
                    {snapshot.metrics.messagesDelivered}
                  </strong>
                </div>
                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="block text-[9px] text-slate-400">DROPPED</span>
                  <strong className="text-sm text-[#ff7ec0] tabular-nums">
                    {snapshot.metrics.messagesDropped}
                  </strong>
                </div>
                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="block text-[9px] text-slate-400">ELECTIONS</span>
                  <strong className="text-sm text-[#fde047] tabular-nums">
                    {snapshot.metrics.electionsCompleted}
                  </strong>
                </div>
                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="block text-[9px] text-slate-400">CRASHES</span>
                  <strong className="text-sm text-[#fb7185] tabular-nums">
                    {snapshot.metrics.crashesCount}
                  </strong>
                </div>
                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="block text-[9px] text-slate-400">SIM TIME</span>
                  <strong className="text-sm text-slate-100 tabular-nums">
                    {snapshot.simTimeMs}ms
                  </strong>
                </div>
              </div>
            </div>

            {/* Important Events */}
            <div className="space-y-2">
              <SectionHeader title="Important Events" accent="cyan" />
              <div className="max-h-40 overflow-y-auto space-y-1">
                {summary.importantEvents.length === 0 ? (
                  <p className="text-slate-500">No events captured.</p>
                ) : (
                  summary.importantEvents.map((ev) => (
                    <EventLogRow key={ev.sequence} event={ev} />
                  ))
                )}
              </div>
            </div>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 bg-[#101827] border-t-2 border-[#252c45]">
            <PixelButton variant="neutral" size="sm" onClick={navigateToExperiments}>
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Experiments</span>
            </PixelButton>

            <div className="flex items-center gap-2">
              <PixelButton variant="neutral" size="sm" onClick={repeatGuidedStep}>
                <Undo2 className="w-3.5 h-3.5" />
                <span>Review Last Step</span>
              </PixelButton>
              <PixelButton
                variant="mint"
                size="sm"
                onClick={() => launchExperiment(activeExp.id)}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Try Again</span>
              </PixelButton>
            </div>
          </footer>
        </PixelBorder>
      </div>
    );
  }

  // --- ACTIVE GUIDED INSTRUCTION PANEL (Structured Experiment) ---
  if (activeExp) {
    const steps = activeExp.steps;
    const totalSteps = steps.length;
    const safeIdx = Math.min(guidedStepIndex, totalSteps - 1);
    const currentStep = steps[safeIdx];
    const stepSatisfied = currentStep.isCompleted(
      snapshot,
      stepBaselineSnapshot ?? undefined
    );
    const isLastStep = safeIdx === totalSteps - 1;
    const leaderId = snapshot.metrics.currentLeaderId;

    const runStepQuickAction = () => {
      switch (activeExp.id) {
        case 'network-communication': {
          if (currentStep.id === 'start') start();
          else if (currentStep.id === 'send') {
            start();
            selectNode('c1');
            sendMessage('c1', 'db1', 'PING');
          } else if (currentStep.id === 'loss') {
            start();
            const link = snapshot.links[0];
            if (link) updateLink(link.id, { dropProbability: 1 });
            sendMessage('c1', 'db1', 'DATA', { text: 'lossy-test' });
          }
          break;
        }
        case 'leader-election': {
          if (currentStep.id === 'start-election') {
            start();
            triggerElection('n1');
          } else if (currentStep.id === 'crash-leader' && leaderId) {
            selectNode(leaderId);
            crashNode(leaderId);
          }
          break;
        }
        case 'consensus-under-failure': {
          if (currentStep.id === 'elect') {
            start();
            triggerElection('n1');
          } else if (currentStep.id === 'double-crash') {
            const topTarget = ['n5', 'n4']
              .map((id) => snapshot.nodes.find((n) => n.id === id))
              .find((n) => n?.status === 'online');
            if (topTarget) {
              selectNode(topTarget.id);
              crashNode(topTarget.id);
            }
          }
          break;
        }
        case 'data-replication': {
          if (currentStep.id === 'start') start();
          else if (currentStep.id === 'write') {
            start();
            selectNode('c1');
            sendMessage('c1', 's1', 'DATA', { text: 'WRITE x=42' });
          } else if (currentStep.id === 'replicate') {
            start();
            selectNode('s1');
            sendMessage('s1', 'r1', 'DATA', { text: 'REPLICATE x=42' });
            sendMessage('s1', 'r2', 'DATA', { text: 'REPLICATE x=42' });
          }
          break;
        }
        case 'fault-tolerance-partition': {
          if (currentStep.id === 'start-elect') {
            start();
            triggerElection('n1');
          } else if (currentStep.id === 'partition') {
            partitionNetwork();
          } else if (currentStep.id === 'observe-drops') {
            start();
            sendMessage('n1', 'n2', 'PING');
          } else if (currentStep.id === 'heal') {
            healPartition();
          }
          break;
        }
        case 'recovery-restart': {
          if (currentStep.id === 'elect') {
            start();
            triggerElection('n1');
          } else if (currentStep.id === 'crash') {
            selectNode('n5');
            crashNode('n5');
          } else if (currentStep.id === 'restart') {
            selectNode('n5');
            restartNode('n5');
          }
          break;
        }
      }
    };

    return (
      <div className="pointer-events-auto absolute bottom-3 left-3 z-20 w-[320px] sm:w-[360px] max-w-[calc(100%-24px)]">
        <PixelBorder accent="mint" className="bg-[#0b0e17]/95">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#101827] border-b border-[#252c45]">
            <div className="flex items-center gap-1.5 min-w-0">
              <Compass className="w-3.5 h-3.5 text-[#34f59a] shrink-0" />
              <span className="font-pixel text-[10px] text-[#34f59a] truncate">
                {activeExp.title} ({safeIdx + 1}/{totalSteps})
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setMinimized((m) => !m)}
                className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer"
                aria-label={minimized ? 'Expand instructions' : 'Minimize instructions'}
              >
                {minimized ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={closeGuidedExperiment}
                className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer"
                aria-label="Close guided panel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!minimized && (
            <div className="p-3 space-y-2.5 text-[11px]">
              {/* Step Progress Bar */}
              <div className="flex items-center gap-1">
                {steps.map((st, idx) => (
                  <div
                    key={st.id}
                    className={`h-1.5 flex-1 transition-colors ${
                      idx < safeIdx
                        ? 'bg-[#34f59a]'
                        : idx === safeIdx
                        ? stepSatisfied
                          ? 'bg-[#34f59a]'
                          : 'bg-[#ff4fa3]'
                        : 'bg-[#1f263d]'
                    }`}
                  />
                ))}
              </div>

              {/* Current Step Title + Verification Badge */}
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-slate-100 leading-snug">
                  {currentStep.title}
                </p>
                <span
                  className={`px-1.5 py-0.5 text-[9px] font-bold border shrink-0 ${
                    stepSatisfied
                      ? 'bg-[#34f59a]/15 border-[#34f59a] text-[#34f59a]'
                      : 'bg-[#06070d] border-slate-700 text-slate-400'
                  }`}
                >
                  {stepSatisfied ? 'VERIFIED' : 'PENDING'}
                </span>
              </div>

              <div className="p-2 bg-[#06070d] border-l-2 border-[#ff4fa3] text-[10px] text-slate-300 leading-snug">
                <span className="font-bold text-[#ff7ec0] uppercase mr-1">Objective:</span>
                <span>{activeExp.objective}</span>
              </div>

              <p className="text-slate-300 leading-relaxed">{currentStep.task}</p>

              {/* Collapsible Short Explanation */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowExplanation((s) => !s)}
                  className="inline-flex items-center gap-1 text-[10px] text-[#38bdf8] hover:underline cursor-pointer"
                >
                  <HelpCircle className="w-3 h-3" />
                  <span>
                    {showExplanation ? 'Hide explanation' : 'View short explanation'}
                  </span>
                </button>
                {showExplanation && (
                  <p className="mt-1.5 p-2 bg-[#06070d] border border-[#252c45] text-[10px] text-slate-300 leading-relaxed">
                    {currentStep.explanation}
                  </p>
                )}
              </div>

              {/* Optional 1-click helper when action is pending */}
              {!stepSatisfied && currentStep.quickActionLabel && (
                <PixelButton
                  variant="cyan"
                  size="xs"
                  className="w-full"
                  onClick={runStepQuickAction}
                >
                  <Play className="w-3 h-3" />
                  <span>{currentStep.quickActionLabel}</span>
                </PixelButton>
              )}

              {/* Honest Validation Warning if Next Step is clicked prematurely */}
              {guidedValidationError && (
                <div className="flex items-start gap-1.5 p-2 bg-[#2a0c14] border border-[#fb7185] text-[10px] text-[#fb7185]">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{guidedValidationError}</span>
                </div>
              )}

              {/* Step Controls: Repeat Step, Reset Experiment, Next Step */}
              <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[#1e253d]">
                <div className="flex items-center gap-1.5">
                  <PixelButton
                    variant="neutral"
                    size="xs"
                    onClick={repeatGuidedStep}
                    title="Go back and repeat step"
                  >
                    <Undo2 className="w-3 h-3" />
                    <span>Repeat</span>
                  </PixelButton>
                  <PixelButton
                    variant="neutral"
                    size="xs"
                    onClick={resetActiveExperiment}
                    title="Reset experiment to Step 1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </PixelButton>
                </div>

                <PixelButton
                  variant={stepSatisfied ? 'mint' : 'neutral'}
                  size="xs"
                  onClick={advanceGuidedStep}
                >
                  <span>{isLastStep ? 'Complete' : 'Next Step'}</span>
                  <ArrowRight className="w-3 h-3" />
                </PixelButton>
              </div>
            </div>
          )}
        </PixelBorder>
      </div>
    );
  }

  // --- LEGACY DEFAULT GUIDED LAB FALLBACK ---
  const { activeIndex, completedCount } = getGuidedProgress(snapshot);
  const currentStep = GUIDED_STEPS[Math.min(activeIndex, GUIDED_STEPS.length - 1)];
  const isComplete = activeIndex >= 5;

  return (
    <div className="pointer-events-auto absolute bottom-3 left-3 z-20 w-[305px] max-w-[calc(100%-24px)]">
      <PixelBorder accent="mint" className="bg-[#0b0e17]/95 p-3 space-y-2 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="font-pixel text-[10px] text-[#34f59a]">
            GUIDED LAB ({completedCount}/5)
          </span>
          <button
            type="button"
            onClick={closeGuidedExperiment}
            className="text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        {isComplete ? (
          <div className="space-y-2">
            <p className="text-[#34f59a] font-bold">Experiment Complete!</p>
            <PixelButton variant="neutral" size="xs" onClick={startGuidedExperiment}>
              Restart
            </PixelButton>
          </div>
        ) : (
          <div>
            <p className="font-bold text-slate-100">{currentStep.title}</p>
            <p className="text-slate-300 mt-0.5">{currentStep.instruction}</p>
          </div>
        )}
      </PixelBorder>
    </div>
  );
}
