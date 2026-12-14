import { getExperimentById } from '../../data/experiments';
import type { SimulationSnapshot } from '../../types/simulation';

export interface GuidedUiHighlights {
  startButton: boolean;
  electionButton: boolean;
  partitionButton: boolean;
  healButton: boolean;
  sendMessageButton: boolean;
  crashLeaderButton: boolean;
  restartNodeButton: boolean;
  linkLossControl: boolean;
}

const EMPTY_HIGHLIGHTS: GuidedUiHighlights = {
  startButton: false,
  electionButton: false,
  partitionButton: false,
  healButton: false,
  sendMessageButton: false,
  crashLeaderButton: false,
  restartNodeButton: false,
  linkLossControl: false,
};

export interface GuidedStepInfo {
  id: 'start' | 'elect' | 'message' | 'crash' | 'replacement' | 'done';
  index: number;
  title: string;
  concept: string;
  instruction: string;
}

export const GUIDED_STEPS: GuidedStepInfo[] = [
  {
    id: 'start',
    index: 0,
    title: '1. Start simulation',
    concept: 'These boxes are virtual servers; lines represent communication links.',
    instruction: 'Press Start in the top bar to begin the simulated clock.',
  },
  {
    id: 'elect',
    index: 1,
    title: '2. Observe leader election',
    concept: 'Servers negotiate via ELECTION/OK; the green server becomes the leader.',
    instruction: 'Click Trigger Election in the left panel and watch the green leader.',
  },
  {
    id: 'message',
    index: 2,
    title: '3. Send a test message',
    concept: 'Messages travel along connected links according to link latency.',
    instruction: 'Select a server and click Send PING or DATA in the right inspector.',
  },
  {
    id: 'crash',
    index: 3,
    title: '4. Crash the leader',
    concept: 'Crashing the leader stops its heartbeats, triggering failure detection.',
    instruction: 'Select the green LEADER server and click Crash Node in the inspector.',
  },
  {
    id: 'replacement',
    index: 4,
    title: '5. Observe replacement leader',
    concept: 'Followers detect the timeout and elect the next highest-priority leader.',
    instruction: 'Watch the new green LEADER emerge and inspect the Event Timeline.',
  },
];

/**
 * Derives current guided progress directly from engine snapshot without
 * storing duplicate protocol state.
 */
export function getGuidedProgress(snapshot: SimulationSnapshot): {
  activeIndex: number;
  completedCount: number;
} {
  const started =
    snapshot.runStatus === 'running' ||
    snapshot.simTimeMs > 0 ||
    snapshot.metrics.electionsStarted > 0 ||
    snapshot.metrics.messagesSent > 0;

  const hasEverElected =
    snapshot.metrics.electionsCompleted > 0 || snapshot.metrics.currentLeaderId !== null;

  const sentManualMessage = snapshot.protocolState.manualMessagesSentOrDelivered > 0;

  const crashedLeader = snapshot.metrics.crashesCount > 0;

  const replacementElected =
    crashedLeader &&
    snapshot.metrics.currentLeaderId !== null &&
    snapshot.protocolState.leaderElectedAfterLastCrash;

  if (!started) return { activeIndex: 0, completedCount: 0 };
  if (!hasEverElected) return { activeIndex: 1, completedCount: 1 };
  if (!sentManualMessage) return { activeIndex: 2, completedCount: 2 };
  if (!crashedLeader) return { activeIndex: 3, completedCount: 3 };
  if (!replacementElected) return { activeIndex: 4, completedCount: 4 };
  return { activeIndex: 5, completedCount: 5 };
}

/**
 * Returns which workspace controls should highlight for the active guided step
 * in either Structured Experiments or legacy Guided Lab mode.
 */
export function getGuidedUiHighlights(params: {
  guidedMode: boolean;
  activeExperimentId: string | null;
  guidedStepIndex: number;
  guidedCompleted: boolean;
  snapshot: SimulationSnapshot;
}): GuidedUiHighlights {
  const { guidedMode, activeExperimentId, guidedStepIndex, guidedCompleted, snapshot } =
    params;

  if (!guidedMode || guidedCompleted) {
    return EMPTY_HIGHLIGHTS;
  }

  if (activeExperimentId) {
    const exp = getExperimentById(activeExperimentId);
    const step = exp.steps[guidedStepIndex];
    if (!step || step.isCompleted(snapshot)) {
      return EMPTY_HIGHLIGHTS;
    }

    const needsRun = snapshot.runStatus !== 'running';

    switch (step.id) {
      case 'start':
        return { ...EMPTY_HIGHLIGHTS, startButton: true };
      case 'start-election':
      case 'elect':
      case 'start-elect':
        return {
          ...EMPTY_HIGHLIGHTS,
          startButton: needsRun,
          electionButton: !needsRun,
        };
      case 'send':
      case 'write':
      case 'replicate':
      case 'observe-drops':
        return {
          ...EMPTY_HIGHLIGHTS,
          startButton: needsRun,
          sendMessageButton: !needsRun,
        };
      case 'loss':
        return {
          ...EMPTY_HIGHLIGHTS,
          linkLossControl: true,
          sendMessageButton: true,
        };
      case 'crash-leader':
      case 'double-crash':
      case 'crash':
        return { ...EMPTY_HIGHLIGHTS, crashLeaderButton: true };
      case 'partition':
        return { ...EMPTY_HIGHLIGHTS, partitionButton: true };
      case 'heal':
        return { ...EMPTY_HIGHLIGHTS, healButton: true };
      case 'restart':
        return { ...EMPTY_HIGHLIGHTS, restartNodeButton: true };
      default:
        return EMPTY_HIGHLIGHTS;
    }
  }

  const { activeIndex } = getGuidedProgress(snapshot);
  return {
    ...EMPTY_HIGHLIGHTS,
    startButton: activeIndex === 0,
    electionButton: activeIndex === 1,
    sendMessageButton: activeIndex === 2,
    crashLeaderButton: activeIndex === 3,
  };
}
