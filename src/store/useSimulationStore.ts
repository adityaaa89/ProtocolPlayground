import { create } from 'zustand';
import {
  getExperimentById,
  type ExperimentProgressStatus,
} from '../data/experiments';
import { buildRaftActionDemoTrace } from '../data/raftDemoScenario';
import {
  SimulationEngine,
  validateAndParseFaultTrace,
} from '../simulation-engine';
import { publishFrameClock } from './frameClock';
import {
  parseHashRouteString,
  serializeShareableScenario,
  type ParsedScenarioParams,
  type SerializedScenarioResult,
} from './scenarioUrl';
import type {
  DeviceType,
  FaultTrace,
  MessageKind,
  NetworkConfiguration,
  NodePosition,
  SimulationRunStatus,
  SimulationSnapshot,
} from '../types/simulation';

export type SelectionTarget =
  | { kind: 'node'; id: string }
  | { kind: 'link'; id: string }
  | null;

export type AlgorithmId = 'bully' | 'ring' | 'raft';

export type AppView =
  | 'landing'
  | 'modes'
  | 'demos'
  | 'experiments'
  | 'experiment_intro'
  | 'workspace';

export type PlaygroundMode = 'free' | 'structured';

export type CanvasToolMode = 'select' | 'add_device' | 'connect' | 'delete';

interface SimulationStore {
  snapshot: SimulationSnapshot;
  networkConfig: NetworkConfiguration;
  simStatus: SimulationRunStatus;
  isRunning: boolean;
  speed: number;
  visualPace: number;
  experimentName: string;
  activePresetId: string;
  algorithm: AlgorithmId;
  defaultLatencyMs: number;
  defaultDropRate: number;
  selection: SelectionTarget;

  // 3-stage app navigation & mode state
  activeView: AppView;
  playgroundMode: PlaygroundMode;
  hasActiveSession: boolean;
  liveDemoMode: boolean;
  raftDemoMode: boolean;
  guidedMode: boolean;
  guidedStepIndex: number;
  guidedCompleted: boolean;
  guidedValidationError: string | null;
  stepBaselineSnapshot: SimulationSnapshot | null;
  selectedExperimentId: string | null;
  activeExperimentId: string | null;
  experimentProgress: Record<string, ExperimentProgressStatus>;

  // Free Playground Packet-Tracer-style canvas tools & persistence
  toolMode: CanvasToolMode;
  activeDeviceType: DeviceType;
  connectSourceId: string | null;
  savedConfigExists: boolean;
  lastSavedAt: number | null;
  setToolMode: (mode: CanvasToolMode) => void;
  setActiveDeviceType: (deviceType: DeviceType) => void;
  setConnectSourceId: (nodeId: string | null) => void;
  saveConfiguration: () => void;
  loadSavedConfiguration: () => boolean;
  partitionNetwork: () => void;
  healPartition: () => void;

  navigateToLanding: () => void;
  navigateToModes: () => void;
  navigateToDemos: () => void;
  navigateToExperiments: () => void;
  openExperimentIntro: (experimentId: string) => void;
  launchExperiment: (experimentId: string) => void;
  advanceGuidedStep: () => boolean;
  repeatGuidedStep: () => void;
  resetActiveExperiment: () => void;
  syncViewFromHash: () => void;
  enterFreePlayground: (presetId?: 'custom' | 'ring' | 'star' | 'mesh') => void;
  resumeWorkspace: () => void;
  startGuidedExperiment: () => void;
  startCustomNetwork: () => void;
  exploreSampleSimulation: () => void;
  launchLiveDemo: () => void;
  resetLiveDemo: () => void;
  exploreFromLiveDemo: () => void;
  launchRaftDemo: () => void;
  resetRaftDemo: (autoStart?: boolean) => void;
  exploreFromRaftDemo: () => void;
  openGuidedExperiment: () => void;
  closeGuidedExperiment: () => void;

  // Workspace config, shareable URLs & deterministic fault traces
  scenarioUrlWarnings: string[];
  clearScenarioUrlWarnings: () => void;
  getShareableScenarioUrl: () => SerializedScenarioResult;
  loadScenarioFromHash: (rawHashOrUrl: string) => {
    applied: boolean;
    warnings: string[];
  };
  loadedFaultTrace: FaultTrace | null;
  exportFaultTrace: () => FaultTrace;
  exportFaultTraceJson: () => string;
  importFaultTrace: (
    rawJsonOrObj: string | unknown,
    autoStart?: boolean
  ) => { ok: true; trace: FaultTrace } | { ok: false; errors: string[] };
  replayFaultTrace: (autoStart?: boolean) => boolean;
  clearLoadedFaultTrace: () => void;
  setExperimentName: (name: string) => void;
  setAlgorithm: (algorithm: AlgorithmId) => void;
  setDefaultLatencyMs: (latencyMs: number) => void;
  setDefaultDropRate: (dropRate: number) => void;
  applyNetworkConfigToAllLinks: () => void;

  // Engine Clock / Playback
  start: () => void;
  pause: () => void;
  step: () => void;
  reset: () => void;
  tick: (wallDeltaMs: number) => void;
  setSpeed: (speed: number) => void;
  setVisualPace: (pace: number) => void;
  loadPreset: (presetId: string) => void;

  // Selection
  selectNode: (nodeId: string) => void;
  selectLink: (linkId: string) => void;
  clearSelection: () => void;

  // Network Builder Actions
  addNode: (position?: NodePosition, deviceType?: DeviceType) => string;
  clearNetwork: () => void;
  removeNode: (nodeId: string) => void;
  updateNodePosition: (nodeId: string, position: NodePosition) => void;
  updateNodeConfig: (
    nodeId: string,
    patch: { label?: string; priority?: number }
  ) => boolean;
  addLink: (sourceId: string, targetId: string, latencyMs?: number) => void;
  removeLink: (linkId: string) => void;
  updateLink: (
    linkId: string,
    patch: { latencyMs?: number; dropProbability?: number; enabled?: boolean }
  ) => void;

  // Engine Fault & Message Actions
  crashNode: (nodeId: string) => void;
  restartNode: (nodeId: string) => void;
  triggerElection: (nodeId?: string) => void;
  sendMessage: (
    originId: string,
    destinationId: string,
    kind: MessageKind,
    payload?: Record<string, unknown>
  ) => void;
  submitRaftCommand: (command: string, targetNodeId?: string) => boolean;
}

const engine = new SimulationEngine(42);
engine.loadPreset('mesh');

const SAVED_CONFIG_KEY = 'pp-saved-network-config';
const EXPERIMENT_PROGRESS_KEY = 'pp-experiment-progress';

function hasSavedConfigInStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage?.getItem(SAVED_CONFIG_KEY));
  } catch {
    return false;
  }
}

function readExperimentProgress(): Record<string, ExperimentProgressStatus> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(EXPERIMENT_PROGRESS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, ExperimentProgressStatus>;
  } catch {
    return {};
  }
}

function writeExperimentProgress(progress: Record<string, ExperimentProgressStatus>): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(EXPERIMENT_PROGRESS_KEY, JSON.stringify(progress));
    }
  } catch {
    // Ignore storage errors
  }
}

let lastWrittenHash = '';

function writeHashRoute(view: AppView, experimentId?: string | null): void {
  if (typeof window === 'undefined') return;
  const targetHash =
    view === 'landing'
      ? '#/'
      : view === 'modes'
        ? '#/modes'
        : view === 'demos'
          ? '#/demos'
          : view === 'experiments'
            ? '#/experiments'
            : view === 'experiment_intro' && experimentId
              ? `#/experiment/${experimentId}`
              : '#/workspace';
  lastWrittenHash = targetHash;
  if (window.location.hash !== targetHash) {
    window.location.hash = targetHash;
  }
}

function applyScenarioParamsToEngine(
  scenario: ParsedScenarioParams
): Partial<SimulationStore> {
  if (scenario.demo === 'raft') {
    const trace = buildRaftActionDemoTrace();
    engine.loadFaultTrace(trace, scenario.autoStart ?? true);
    const snap = engine.getSnapshot();
    return {
      activeView: 'workspace',
      playgroundMode: 'free',
      hasActiveSession: true,
      liveDemoMode: false,
      raftDemoMode: true,
      loadedFaultTrace: trace,
      activePresetId: 'mesh',
      activeExperimentId: null,
      experimentName: 'Raft in Action // 5-Node Consensus',
      algorithm: 'raft',
      speed: 1,
      visualPace: 0.5,
      guidedMode: false,
      guidedStepIndex: 0,
      guidedCompleted: false,
      guidedValidationError: null,
      stepBaselineSnapshot: null,
      toolMode: 'select',
      connectSourceId: null,
      scenarioUrlWarnings: scenario.warnings,
      selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
    };
  }

  const seedToUse = scenario.seed ?? 42;
  const resolvedAlgo = scenario.algorithm ?? 'bully';
  engine.setAlgorithm(resolvedAlgo === 'raft' ? 'raft' : 'bully');
  engine.setSeed(seedToUse);

  if (scenario.experimentId) {
    const exp = getExperimentById(scenario.experimentId);
    exp.setup(engine);
    if (scenario.autoStart) {
      engine.start();
    }
    const snap = engine.getSnapshot();
    return {
      activeView: 'workspace',
      playgroundMode: 'structured',
      hasActiveSession: true,
      liveDemoMode: false,
      raftDemoMode: false,
      loadedFaultTrace: null,
      activePresetId: 'custom',
      activeExperimentId: exp.id,
      selectedExperimentId: exp.id,
      experimentName: `${exp.missionNumber}. ${exp.title}`,
      algorithm: scenario.algorithm ?? 'bully',
      speed: 1,
      visualPace: 1,
      guidedMode: true,
      guidedStepIndex: 0,
      guidedCompleted: false,
      guidedValidationError: null,
      stepBaselineSnapshot: snap,
      toolMode: 'select',
      connectSourceId: null,
      scenarioUrlWarnings: scenario.warnings,
      selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
    };
  }

  const presetId = scenario.preset ?? 'mesh';
  engine.loadPreset(presetId);
  if (scenario.autoStart) {
    engine.start();
  }
  const snap = engine.getSnapshot();
  return {
    activeView: 'workspace',
    playgroundMode: 'free',
    hasActiveSession: true,
    liveDemoMode: false,
    raftDemoMode: false,
    loadedFaultTrace: null,
    activePresetId: presetId,
    activeExperimentId: null,
    experimentName: `Shared Sandbox (${presetId.toUpperCase()})`,
    algorithm: scenario.algorithm ?? 'bully',
    speed: 1,
    visualPace: 1,
    guidedMode: false,
    guidedStepIndex: 0,
    guidedCompleted: false,
    guidedValidationError: null,
    stepBaselineSnapshot: null,
    toolMode: 'select',
    connectSourceId: null,
    scenarioUrlWarnings: scenario.warnings,
    selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
  };
}

function buildNetworkConfig(
  snap: SimulationSnapshot,
  presetId: string,
  defaultLatencyMs: number,
  defaultDropProbability: number
): NetworkConfiguration {
  return {
    presetId,
    nodes: snap.nodes,
    links: snap.links,
    defaultLatencyMs,
    defaultDropProbability,
  };
}

export const useSimulationStore = create<SimulationStore>((set, get) => {
  const sync = (extra?: Partial<SimulationStore>) => {
    const snap = engine.getSnapshot();
    publishFrameClock(engine.getExactSimTimeMs());
    const state = get();
    const presetId = extra?.activePresetId ?? state.activePresetId;
    const defaultLatencyMs = extra?.defaultLatencyMs ?? state.defaultLatencyMs;
    const defaultDropRate = extra?.defaultDropRate ?? state.defaultDropRate;
    const activeExpId =
      extra?.activeExperimentId !== undefined
        ? extra.activeExperimentId
        : state.activeExperimentId;
    const isGuided = extra?.guidedMode ?? state.guidedMode;
    const stepIdx =
      extra?.guidedStepIndex !== undefined
        ? extra.guidedStepIndex
        : state.guidedStepIndex;
    let validationError =
      extra?.guidedValidationError !== undefined
        ? extra.guidedValidationError
        : state.guidedValidationError;

    if (isGuided && activeExpId && validationError) {
      const exp = getExperimentById(activeExpId);
      const curStep = exp.steps[stepIdx];
      const baseline =
        extra?.stepBaselineSnapshot !== undefined
          ? extra.stepBaselineSnapshot
          : state.stepBaselineSnapshot;
      if (curStep && curStep.isCompleted(snap, baseline ?? undefined)) {
        validationError = null;
      }
    }

    const networkChanged =
      snap.nodes !== state.snapshot.nodes ||
      snap.links !== state.snapshot.links ||
      presetId !== state.activePresetId ||
      defaultLatencyMs !== state.defaultLatencyMs ||
      defaultDropRate !== state.defaultDropRate;

    set({
      ...extra,
      snapshot: snap,
      simStatus: snap.runStatus,
      isRunning: snap.runStatus === 'running',
      guidedValidationError: validationError,
      networkConfig: networkChanged
        ? buildNetworkConfig(snap, presetId, defaultLatencyMs, defaultDropRate)
        : state.networkConfig,
    });
  };

  const initialHash = typeof window !== 'undefined' ? window.location.hash : '';
  const initialRoute = parseHashRouteString(initialHash);
  const initialScenarioSlice =
    initialRoute.view === 'workspace' &&
      initialRoute.hasScenarioQuery &&
      initialRoute.scenario
      ? applyScenarioParamsToEngine(initialRoute.scenario)
      : null;
  const initialSnapshot = engine.getSnapshot();

  return {
    snapshot: initialSnapshot,
    networkConfig: buildNetworkConfig(
      initialSnapshot,
      (initialScenarioSlice?.activePresetId as string | undefined) ?? 'mesh',
      120,
      0
    ),
    simStatus: initialSnapshot.runStatus,
    isRunning: initialSnapshot.runStatus === 'running',
    speed: 1,
    visualPace: 1,
    experimentName:
      initialScenarioSlice?.experimentName ?? 'Cluster Election Lab #1',
    activePresetId:
      (initialScenarioSlice?.activePresetId as string | undefined) ?? 'mesh',
    algorithm: initialScenarioSlice?.algorithm ?? 'bully',
    defaultLatencyMs: 120,
    defaultDropRate: 0,
    selection:
      initialScenarioSlice?.selection !== undefined
        ? initialScenarioSlice.selection
        : { kind: 'node', id: 'n1' },
    activeView: initialRoute.view,
    playgroundMode: initialScenarioSlice?.playgroundMode ?? 'free',
    hasActiveSession: initialScenarioSlice?.hasActiveSession ?? false,
    liveDemoMode: false,
    raftDemoMode: Boolean(initialScenarioSlice?.raftDemoMode),
    guidedMode: initialScenarioSlice?.guidedMode ?? false,
    guidedStepIndex: 0,
    guidedCompleted: false,
    guidedValidationError: null,
    stepBaselineSnapshot: initialScenarioSlice?.stepBaselineSnapshot ?? null,
    selectedExperimentId:
      initialScenarioSlice?.selectedExperimentId ?? initialRoute.experimentId,
    activeExperimentId: initialScenarioSlice?.activeExperimentId ?? null,
    experimentProgress: readExperimentProgress(),
    toolMode: 'select',
    activeDeviceType: 'app_server',
    connectSourceId: null,
    savedConfigExists: hasSavedConfigInStorage(),
    lastSavedAt: null,
    scenarioUrlWarnings: initialScenarioSlice?.scenarioUrlWarnings ?? [],
    loadedFaultTrace: initialScenarioSlice?.loadedFaultTrace ?? null,

    setToolMode: (toolMode) => set({ toolMode, connectSourceId: null }),
    setActiveDeviceType: (activeDeviceType) => set({ activeDeviceType }),
    setConnectSourceId: (connectSourceId) => set({ connectSourceId }),

    saveConfiguration: () => {
      const { networkConfig, experimentName } = get();
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(
            SAVED_CONFIG_KEY,
            JSON.stringify({ experimentName, networkConfig })
          );
        }
      } catch {
        // Ignore storage restrictions
      }
      set({ savedConfigExists: true, lastSavedAt: Date.now() });
    },

    loadSavedConfiguration: () => {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return false;
        const raw = window.localStorage.getItem(SAVED_CONFIG_KEY);
        if (!raw) return false;
        const parsed = JSON.parse(raw) as {
          experimentName?: string;
          networkConfig?: NetworkConfiguration;
        };
        if (!parsed.networkConfig) return false;
        engine.loadConfiguration(parsed.networkConfig);
        sync({
          experimentName: parsed.experimentName ?? get().experimentName,
          activePresetId: 'custom',
          selection: null,
        });
        return true;
      } catch {
        return false;
      }
    },

    partitionNetwork: () => {
      engine.partitionNetwork();
      sync();
    },

    healPartition: () => {
      engine.healPartition();
      sync();
    },

    navigateToLanding: () => {
      if (engine.getSnapshot().runStatus === 'running') {
        engine.pause();
      }
      writeHashRoute('landing');
      sync({ activeView: 'landing' });
    },

    navigateToModes: () => {
      if (engine.getSnapshot().runStatus === 'running') {
        engine.pause();
      }
      writeHashRoute('modes');
      sync({ activeView: 'modes' });
    },

    navigateToDemos: () => {
      if (engine.getSnapshot().runStatus === 'running') {
        engine.pause();
      }
      writeHashRoute('demos');
      sync({ activeView: 'demos' });
    },

    navigateToExperiments: () => {
      if (engine.getSnapshot().runStatus === 'running') {
        engine.pause();
      }
      writeHashRoute('experiments');
      sync({ activeView: 'experiments' });
    },

    openExperimentIntro: (experimentId: string) => {
      if (engine.getSnapshot().runStatus === 'running') {
        engine.pause();
      }
      writeHashRoute('experiment_intro', experimentId);
      sync({
        activeView: 'experiment_intro',
        selectedExperimentId: experimentId,
      });
    },

    launchExperiment: (experimentId: string) => {
      engine.setAlgorithm('bully');
      const exp = getExperimentById(experimentId);
      exp.setup(engine);
      const snap = engine.getSnapshot();
      const prevProgress = get().experimentProgress;
      const nextProgress =
        prevProgress[exp.id] === 'completed'
          ? prevProgress
          : { ...prevProgress, [exp.id]: 'in_progress' as const };
      writeExperimentProgress(nextProgress);
      writeHashRoute('workspace');
      sync({
        activeView: 'workspace',
        playgroundMode: 'structured',
        algorithm: 'bully',
        hasActiveSession: true,
        activePresetId: 'custom',
        experimentName: `${exp.missionNumber}. ${exp.title}`,
        guidedMode: true,
        guidedStepIndex: 0,
        guidedCompleted: false,
        guidedValidationError: null,
        stepBaselineSnapshot: snap,
        selectedExperimentId: exp.id,
        activeExperimentId: exp.id,
        experimentProgress: nextProgress,
        visualPace: 1,
        toolMode: 'select',
        connectSourceId: null,
        liveDemoMode: false,
        raftDemoMode: false,
        selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
      });
    },

    advanceGuidedStep: () => {
      const {
        activeExperimentId,
        guidedStepIndex,
        snapshot,
        stepBaselineSnapshot,
        experimentProgress,
      } = get();
      if (!activeExperimentId) return false;
      const exp = getExperimentById(activeExperimentId);
      const step = exp.steps[guidedStepIndex];
      if (!step) return false;

      // Strict check against actual engine state — never fake completion
      if (!step.isCompleted(snapshot, stepBaselineSnapshot ?? undefined)) {
        set({ guidedValidationError: step.actionHint });
        return false;
      }

      const nextIdx = guidedStepIndex + 1;
      if (nextIdx >= exp.steps.length) {
        const nextProgress = {
          ...experimentProgress,
          [exp.id]: 'completed' as const,
        };
        writeExperimentProgress(nextProgress);
        set({
          guidedStepIndex: exp.steps.length,
          guidedCompleted: true,
          guidedValidationError: null,
          stepBaselineSnapshot: snapshot,
          experimentProgress: nextProgress,
        });
        return true;
      }

      set({
        guidedStepIndex: nextIdx,
        guidedValidationError: null,
        stepBaselineSnapshot: snapshot,
      });
      return true;
    },

    repeatGuidedStep: () => {
      const { activeExperimentId, guidedStepIndex, guidedCompleted, snapshot } = get();
      if (!activeExperimentId) return;
      const exp = getExperimentById(activeExperimentId);
      if (guidedCompleted) {
        set({
          guidedCompleted: false,
          guidedStepIndex: exp.steps.length - 1,
          guidedValidationError: null,
          stepBaselineSnapshot: snapshot,
        });
        return;
      }
      if (guidedStepIndex === 0) {
        exp.setup(engine);
        const snap = engine.getSnapshot();
        sync({
          guidedStepIndex: 0,
          guidedValidationError: null,
          stepBaselineSnapshot: snap,
        });
        return;
      }
      set({
        guidedStepIndex: Math.max(0, guidedStepIndex - 1),
        guidedValidationError: null,
        stepBaselineSnapshot: snapshot,
      });
    },

    resetActiveExperiment: () => {
      const { activeExperimentId } = get();
      if (activeExperimentId) {
        const exp = getExperimentById(activeExperimentId);
        exp.setup(engine);
        const snap = engine.getSnapshot();
        sync({
          guidedMode: true,
          guidedStepIndex: 0,
          guidedCompleted: false,
          guidedValidationError: null,
          stepBaselineSnapshot: snap,
          selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
        });
      } else {
        engine.reset();
        const snap = engine.getSnapshot();
        sync({
          guidedStepIndex: 0,
          guidedCompleted: false,
          guidedValidationError: null,
          stepBaselineSnapshot: snap,
        });
      }
    },

    syncViewFromHash: () => {
      const rawHash = typeof window !== 'undefined' ? window.location.hash : '';
      if (rawHash === lastWrittenHash && rawHash === '#/workspace') {
        lastWrittenHash = '';
        return;
      }
      const next = parseHashRouteString(rawHash);
      if (next.view !== 'workspace' && engine.getSnapshot().runStatus === 'running') {
        engine.pause();
      }
      if (next.view === 'workspace' && next.hasScenarioQuery && next.scenario) {
        const scenarioSlice = applyScenarioParamsToEngine(next.scenario);
        sync(scenarioSlice);
        return;
      }
      sync({
        activeView: next.view,
        selectedExperimentId: next.experimentId ?? get().selectedExperimentId,
      });
    },

    clearScenarioUrlWarnings: () => set({ scenarioUrlWarnings: [] }),

    getShareableScenarioUrl: () => {
      const { activePresetId, activeExperimentId, algorithm, snapshot, raftDemoMode } =
        get();
      return serializeShareableScenario({
        activePresetId,
        activeExperimentId,
        algorithm,
        snapshot,
        demo: raftDemoMode ? 'raft' : null,
      });
    },

    loadScenarioFromHash: (rawHashOrUrl: string) => {
      const hashIdx = rawHashOrUrl.indexOf('#');
      const normalizedHash =
        hashIdx !== -1
          ? rawHashOrUrl.slice(hashIdx)
          : rawHashOrUrl.startsWith('/')
            ? `#${rawHashOrUrl}`
            : `#/${rawHashOrUrl.replace(/^\?/, 'workspace?')}`;
      const parsed = parseHashRouteString(normalizedHash);
      if (parsed.view !== 'workspace' || !parsed.scenario) {
        return {
          applied: false,
          warnings: parsed.scenario?.warnings ?? ['Not a shareable workspace scenario URL.'],
        };
      }
      const slice = applyScenarioParamsToEngine(parsed.scenario);
      if (typeof window !== 'undefined') {
        lastWrittenHash = normalizedHash;
        if (window.location.hash !== normalizedHash) {
          window.location.hash = normalizedHash;
        }
      }
      sync(slice);
      return {
        applied: true,
        warnings: parsed.scenario.warnings,
      };
    },

    exportFaultTrace: () => {
      const { algorithm, activePresetId } = get();
      return engine.exportFaultTrace(
        algorithm,
        activePresetId !== 'custom' ? activePresetId : undefined
      );
    },

    exportFaultTraceJson: () => {
      return JSON.stringify(get().exportFaultTrace(), null, 2);
    },

    importFaultTrace: (rawJsonOrObj, autoStart = true) => {
      const validated = validateAndParseFaultTrace(rawJsonOrObj);
      if (!validated.valid) {
        return { ok: false as const, errors: validated.errors };
      }
      const trace = engine.loadFaultTrace(validated.trace, autoStart);
      const snap = engine.getSnapshot();
      writeHashRoute('workspace');
      sync({
        activeView: 'workspace',
        playgroundMode: 'free',
        hasActiveSession: true,
        liveDemoMode: false,
        raftDemoMode: false,
        guidedMode: false,
        activeExperimentId: null,
        activePresetId: trace.initialConfiguration.presetId ?? 'custom',
        algorithm: trace.algorithm,
        experimentName: `Trace Replay (Seed ${trace.seed})`,
        loadedFaultTrace: trace,
        toolMode: 'select',
        connectSourceId: null,
        selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
      });
      return { ok: true as const, trace };
    },

    replayFaultTrace: (autoStart = true) => {
      const { loadedFaultTrace } = get();
      const traceToRun = loadedFaultTrace ?? get().exportFaultTrace();
      const trace = engine.loadFaultTrace(traceToRun, autoStart);
      const snap = engine.getSnapshot();
      sync({
        activeView: 'workspace',
        playgroundMode: 'free',
        hasActiveSession: true,
        liveDemoMode: false,
        guidedMode: false,
        activeExperimentId: null,
        activePresetId: trace.initialConfiguration.presetId ?? 'custom',
        algorithm: trace.algorithm,
        experimentName: `Trace Replay (Seed ${trace.seed})`,
        loadedFaultTrace: trace,
        toolMode: 'select',
        connectSourceId: null,
        selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
      });
      return true;
    },

    clearLoadedFaultTrace: () => set({ loadedFaultTrace: null }),

    enterFreePlayground: (presetId = 'mesh') => {
      if (presetId === 'custom') {
        engine.clearNetwork();
      } else {
        engine.loadPreset(presetId);
      }
      const snap = engine.getSnapshot();
      writeHashRoute('workspace');
      sync({
        activeView: 'workspace',
        playgroundMode: 'free',
        hasActiveSession: true,
        activePresetId: presetId,
        activeExperimentId: null,
        experimentName:
          presetId === 'custom'
            ? 'Free Sandbox (Custom)'
            : `Free Sandbox (${presetId.toUpperCase()})`,
        guidedMode: false,
        liveDemoMode: false,
        raftDemoMode: false,
        visualPace: 1,
        toolMode: 'select',
        connectSourceId: null,
        selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
      });
    },

    resumeWorkspace: () => {
      writeHashRoute('workspace');
      set({ activeView: 'workspace', hasActiveSession: true });
    },

    startGuidedExperiment: () => {
      engine.setAlgorithm('bully');
      engine.loadPreset('mesh');
      const snap = engine.getSnapshot();
      writeHashRoute('workspace');
      sync({
        activeView: 'workspace',
        playgroundMode: 'structured',
        algorithm: 'bully',
        hasActiveSession: true,
        activePresetId: 'mesh',
        activeExperimentId: null,
        experimentName: 'Guided Bully Election (5 Servers)',
        guidedMode: true,
        liveDemoMode: false,
        raftDemoMode: false,
        selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
      });
    },

    startCustomNetwork: () => {
      engine.clearNetwork();
      writeHashRoute('workspace');
      sync({
        activeView: 'workspace',
        playgroundMode: 'free',
        hasActiveSession: true,
        activePresetId: 'custom',
        experimentName: 'Custom Network Lab',
        guidedMode: false,
        liveDemoMode: false,
        raftDemoMode: false,
        selection: null,
      });
    },

    exploreSampleSimulation: () => {
      engine.loadPreset('mesh');
      engine.start();
      engine.triggerElection();
      const snap = engine.getSnapshot();
      writeHashRoute('workspace');
      sync({
        activeView: 'workspace',
        playgroundMode: 'free',
        hasActiveSession: true,
        activePresetId: 'mesh',
        experimentName: 'Sample 5-Server Cluster',
        guidedMode: false,
        liveDemoMode: false,
        raftDemoMode: false,
        selection: snap.nodes[4] ? { kind: 'node', id: snap.nodes[4].id } : null,
      });
    },

    launchLiveDemo: () => {
      engine.setAlgorithm('bully');
      engine.loadPreset('mesh');
      engine.start();
      engine.triggerElection('n1');
      const snap = engine.getSnapshot();
      writeHashRoute('workspace');
      sync({
        activeView: 'workspace',
        playgroundMode: 'free',
        algorithm: 'bully',
        hasActiveSession: true,
        activePresetId: 'mesh',
        activeExperimentId: null,
        experimentName: 'Live Demo // 5-Node Election',
        speed: 1,
        visualPace: 0.25,
        guidedMode: false,
        liveDemoMode: true,
        raftDemoMode: false,
        loadedFaultTrace: null,
        toolMode: 'select',
        connectSourceId: null,
        selection: snap.nodes[4] ? { kind: 'node', id: snap.nodes[4].id } : null,
      });
    },

    resetLiveDemo: () => {
      get().launchLiveDemo();
    },

    exploreFromLiveDemo: () => {
      set({
        liveDemoMode: false,
        visualPace: 1,
        experimentName: 'Free Sandbox (MESH)',
      });
    },

    launchRaftDemo: () => {
      const trace = buildRaftActionDemoTrace();
      engine.loadFaultTrace(trace, true);
      const snap = engine.getSnapshot();
      writeHashRoute('workspace');
      sync({
        activeView: 'workspace',
        playgroundMode: 'free',
        algorithm: 'raft',
        hasActiveSession: true,
        activePresetId: 'mesh',
        activeExperimentId: null,
        experimentName: 'Raft in Action // 5-Node Consensus',
        speed: 1,
        visualPace: 0.5,
        guidedMode: false,
        liveDemoMode: false,
        raftDemoMode: true,
        loadedFaultTrace: trace,
        toolMode: 'select',
        connectSourceId: null,
        selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
      });
    },

    resetRaftDemo: (autoStart = false) => {
      const trace = buildRaftActionDemoTrace();
      engine.loadFaultTrace(trace, autoStart);
      const snap = engine.getSnapshot();
      sync({
        activeView: 'workspace',
        playgroundMode: 'free',
        algorithm: 'raft',
        hasActiveSession: true,
        activePresetId: 'mesh',
        activeExperimentId: null,
        experimentName: 'Raft in Action // 5-Node Consensus',
        speed: 1,
        visualPace: 0.5,
        guidedMode: false,
        liveDemoMode: false,
        raftDemoMode: true,
        loadedFaultTrace: trace,
        toolMode: 'select',
        connectSourceId: null,
        selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
      });
    },

    exploreFromRaftDemo: () => {
      set({
        raftDemoMode: false,
        visualPace: 1,
        experimentName: 'Free Sandbox (RAFT)',
      });
    },

    openGuidedExperiment: () => set({ guidedMode: true }),
    closeGuidedExperiment: () => set({ guidedMode: false }),

    setExperimentName: (experimentName) => set({ experimentName }),
    setAlgorithm: (algorithm) => {
      engine.setAlgorithm(algorithm === 'raft' ? 'raft' : 'bully');
      sync({
        algorithm,
        raftDemoMode: false,
        loadedFaultTrace: null,
      });
    },

    setDefaultLatencyMs: (latencyMs) => {
      const clamped = Math.max(10, Math.min(2000, latencyMs));
      sync({ defaultLatencyMs: clamped });
    },

    setDefaultDropRate: (dropRate) => {
      const clamped = Math.max(0, Math.min(1, dropRate));
      sync({ defaultDropRate: clamped });
    },

    applyNetworkConfigToAllLinks: () => {
      const { defaultLatencyMs, defaultDropRate } = get();
      for (const link of engine.getSnapshot().links) {
        engine.updateLink(link.id, {
          latencyMs: defaultLatencyMs,
          dropProbability: defaultDropRate,
        });
      }
      sync();
    },

    start: () => {
      engine.start();
      sync();
    },

    pause: () => {
      engine.pause();
      sync();
    },

    step: () => {
      engine.step();
      sync();
    },

    reset: () => {
      const { activeExperimentId, guidedMode, liveDemoMode, raftDemoMode } = get();
      if (raftDemoMode) {
        get().resetRaftDemo(false);
        return;
      }
      if (liveDemoMode) {
        get().resetLiveDemo();
        return;
      }
      if (activeExperimentId && guidedMode) {
        get().resetActiveExperiment();
        return;
      }
      engine.reset();
      sync({
        guidedStepIndex: 0,
        guidedCompleted: false,
        guidedValidationError: null,
      });
    },

    tick: (wallDeltaMs: number) => {
      const { speed, visualPace, snapshot } = get();
      if (snapshot.runStatus !== 'running') return;
      if (snapshot.queuedEventCount === 0 && snapshot.inFlightMessages.length === 0) {
        return;
      }

      const prevSeq = snapshot.events.at(-1)?.sequence ?? 0;
      const prevBucket = Math.floor(snapshot.simTimeMs / 200);
      const prevInFlightSig =
        snapshot.inFlightMessages.length === 0
          ? ''
          : `${snapshot.inFlightMessages.length}:${snapshot.inFlightMessages[0].id}:${snapshot.inFlightMessages.at(-1)!.id}`;

      // Cap wall delta against tab-switch spikes while honoring speed * visualPace exactly
      const clampedWall = Math.min(wallDeltaMs, 80);
      engine.advanceBy(clampedWall * speed * visualPace);

      // Update SVG packet transforms directly at full RAF frame rate (0 React re-renders)
      publishFrameClock(engine.getExactSimTimeMs());

      const nextSnap = engine.getSnapshot();
      const nextSeq = nextSnap.events.at(-1)?.sequence ?? 0;
      const nextBucket = Math.floor(nextSnap.simTimeMs / 200);
      const nextInFlightSig =
        nextSnap.inFlightMessages.length === 0
          ? ''
          : `${nextSnap.inFlightMessages.length}:${nextSnap.inFlightMessages[0].id}:${nextSnap.inFlightMessages.at(-1)!.id}`;

      // Only trigger React state update when events, in-flight packet set, or 200ms clock bucket changes
      if (
        nextSeq === prevSeq &&
        nextInFlightSig === prevInFlightSig &&
        nextBucket === prevBucket
      ) {
        return;
      }

      const {
        activePresetId,
        defaultLatencyMs,
        defaultDropRate,
        activeExperimentId,
        guidedMode,
        guidedStepIndex,
        guidedValidationError,
        stepBaselineSnapshot,
      } = get();

      let nextError = guidedValidationError;
      if (guidedMode && activeExperimentId && nextError) {
        const exp = getExperimentById(activeExperimentId);
        const curStep = exp.steps[guidedStepIndex];
        if (curStep && curStep.isCompleted(nextSnap, stepBaselineSnapshot ?? undefined)) {
          nextError = null;
        }
      }

      const prevState = get();
      const networkChanged =
        nextSnap.nodes !== prevState.snapshot.nodes ||
        nextSnap.links !== prevState.snapshot.links ||
        activePresetId !== prevState.activePresetId ||
        defaultLatencyMs !== prevState.defaultLatencyMs ||
        defaultDropRate !== prevState.defaultDropRate;

      set({
        snapshot: nextSnap,
        simStatus: nextSnap.runStatus,
        isRunning: nextSnap.runStatus === 'running',
        guidedValidationError: nextError,
        networkConfig: networkChanged
          ? buildNetworkConfig(
            nextSnap,
            activePresetId,
            defaultLatencyMs,
            defaultDropRate
          )
          : prevState.networkConfig,
      });
    },

    setSpeed: (speed: number) => set({ speed }),
    setVisualPace: (visualPace: number) => set({ visualPace }),

    loadPreset: (presetId: string) => {
      engine.loadPreset(presetId);
      const snap = engine.getSnapshot();
      sync({
        activePresetId: presetId,
        liveDemoMode: false,
        selection: snap.nodes[0] ? { kind: 'node', id: snap.nodes[0].id } : null,
      });
    },

    selectNode: (nodeId: string) => set({ selection: { kind: 'node', id: nodeId } }),
    selectLink: (linkId: string) => set({ selection: { kind: 'link', id: linkId } }),
    clearSelection: () => set({ selection: null }),

    addNode: (position?: NodePosition, deviceType?: DeviceType) => {
      const created = engine.addNode({
        position,
        deviceType: deviceType ?? get().activeDeviceType,
      });
      sync({ selection: { kind: 'node', id: created.id } });
      return created.id;
    },

    clearNetwork: () => {
      engine.clearNetwork();
      sync({ activePresetId: 'custom', liveDemoMode: false, selection: null });
    },

    removeNode: (nodeId: string) => {
      engine.removeNode(nodeId);
      const { selection } = get();
      const nextSelection =
        selection?.kind === 'node' && selection.id === nodeId
          ? null
          : selection?.kind === 'link' &&
            !engine.getSnapshot().links.some((l) => l.id === selection.id)
            ? null
            : selection;
      sync({ selection: nextSelection });
    },

    updateNodePosition: (nodeId: string, position: NodePosition) => {
      engine.updateNodePosition(nodeId, position);
      sync();
    },

    updateNodeConfig: (nodeId, patch) => {
      const ok = engine.updateNodeConfig(nodeId, patch);
      sync();
      return ok;
    },

    addLink: (sourceId: string, targetId: string, latencyMs?: number) => {
      const { defaultLatencyMs, defaultDropRate } = get();
      const link = engine.addLink(
        sourceId,
        targetId,
        latencyMs ?? defaultLatencyMs,
        defaultDropRate
      );
      if (link) {
        sync({ selection: { kind: 'link', id: link.id } });
      }
    },

    removeLink: (linkId: string) => {
      engine.removeLink(linkId);
      const { selection } = get();
      sync({
        selection:
          selection?.kind === 'link' && selection.id === linkId ? null : selection,
      });
    },

    updateLink: (linkId, patch) => {
      engine.updateLink(linkId, patch);
      sync();
    },

    crashNode: (nodeId: string) => {
      engine.crashNode(nodeId);
      sync();
    },

    restartNode: (nodeId: string) => {
      engine.restartNode(nodeId);
      sync();
    },

    triggerElection: (nodeId?: string) => {
      if (engine.getSnapshot().runStatus === 'ready') {
        engine.start();
      }
      engine.triggerElection(nodeId);
      sync();
    },

    sendMessage: (originId, destinationId, kind, payload) => {
      engine.sendMessage(originId, destinationId, kind, payload);
      sync();
    },

    submitRaftCommand: (command: string, targetNodeId?: string) => {
      if (engine.getSnapshot().runStatus === 'ready') {
        engine.start();
      }
      const ok = engine.submitRaftCommand(command, targetNodeId);
      sync();
      return ok;
    },
  };
});
