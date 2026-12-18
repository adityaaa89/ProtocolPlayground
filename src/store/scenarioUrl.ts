import { STRUCTURED_EXPERIMENTS } from '../data/experiments';
import { SIMULATION_PRESETS } from '../simulation-engine';
import type { SimulationSnapshot } from '../types/simulation';

export type ShareableAppView =
  | 'landing'
  | 'modes'
  | 'demos'
  | 'experiments'
  | 'experiment_intro'
  | 'workspace';

export type ShareableAlgorithmId = 'bully' | 'ring' | 'raft';

export interface ParsedScenarioParams {
  preset?: 'ring' | 'star' | 'mesh';
  algorithm?: ShareableAlgorithmId;
  seed?: number;
  autoStart?: boolean;
  experimentId?: string;
  demo?: 'raft';
  warnings: string[];
}

export interface ParsedHashRoute {
  view: ShareableAppView;
  experimentId: string | null;
  scenario: ParsedScenarioParams | null;
  hasScenarioQuery: boolean;
}

export interface SerializedScenarioResult {
  hash: string;
  url: string;
  limitations: string[];
}

const VALID_PRESETS = new Set(SIMULATION_PRESETS.map((p) => p.id));
const VALID_ALGORITHMS = new Set<ShareableAlgorithmId>(['bully', 'ring', 'raft']);
const MAX_SEED = 0xffffffff;

/**
 * Safely parses and validates query parameters inside `#/workspace?...`.
 * Never throws on malformed percent encodings or invalid parameter values.
 */
export function parseScenarioParams(queryString: string): ParsedScenarioParams {
  const result: ParsedScenarioParams = { warnings: [] };
  if (!queryString) return result;

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(queryString);
  } catch {
    result.warnings.push('Malformed URL query string was ignored.');
    return result;
  }

  const rawPreset = params.get('preset');
  if (rawPreset !== null) {
    const clean = rawPreset.trim().toLowerCase();
    if (VALID_PRESETS.has(clean)) {
      result.preset = clean as 'ring' | 'star' | 'mesh';
    } else if (clean.length > 0) {
      result.warnings.push(`Unsupported preset "${rawPreset}" ignored.`);
    }
  }

  const rawAlgorithm = params.get('algorithm');
  if (rawAlgorithm !== null) {
    const clean = rawAlgorithm.trim().toLowerCase();
    if (VALID_ALGORITHMS.has(clean as ShareableAlgorithmId)) {
      result.algorithm = clean as ShareableAlgorithmId;
    } else if (clean.length > 0) {
      result.warnings.push(`Unsupported algorithm "${rawAlgorithm}" ignored.`);
    }
  }

  const rawSeed = params.get('seed');
  if (rawSeed !== null) {
    const trimmed = rawSeed.trim();
    const parsed = Number(trimmed);
    if (
      trimmed.length > 0 &&
      Number.isInteger(parsed) &&
      parsed >= 0 &&
      parsed <= MAX_SEED
    ) {
      result.seed = parsed;
    } else {
      result.warnings.push(`Invalid seed "${rawSeed}" ignored (must be integer 0–${MAX_SEED}).`);
    }
  }

  const rawAuto = params.get('auto');
  if (rawAuto !== null) {
    const clean = rawAuto.trim().toLowerCase();
    if (clean === '1' || clean === 'true') {
      result.autoStart = true;
    } else if (clean === '0' || clean === 'false') {
      result.autoStart = false;
    } else if (clean.length > 0) {
      result.warnings.push(`Invalid auto flag "${rawAuto}" ignored.`);
    }
  }

  const rawExperiment = params.get('experiment');
  if (rawExperiment !== null) {
    const clean = rawExperiment.trim();
    if (STRUCTURED_EXPERIMENTS.some((e) => e.id === clean)) {
      result.experimentId = clean;
    } else if (clean.length > 0) {
      result.warnings.push(`Unknown experiment "${rawExperiment}" ignored.`);
    }
  }

  const rawDemo = params.get('demo');
  if (rawDemo !== null) {
    const clean = rawDemo.trim().toLowerCase();
    if (clean === 'raft') {
      result.demo = 'raft';
    } else if (clean.length > 0) {
      result.warnings.push(`Unsupported demo "${rawDemo}" ignored.`);
    }
  }

  return result;
}

/**
 * Parses `window.location.hash` while preserving all existing routes and
 * safely supporting `#/workspace?...` scenario parameters.
 */
export function parseHashRouteString(rawHash: string): ParsedHashRoute {
  const hash = typeof rawHash === 'string' ? rawHash : '';
  const qIndex = hash.indexOf('?');
  const pathPart = qIndex === -1 ? hash : hash.slice(0, qIndex);
  const queryPart = qIndex === -1 ? '' : hash.slice(qIndex + 1);

  if (pathPart === '#/modes') {
    return { view: 'modes', experimentId: null, scenario: null, hasScenarioQuery: false };
  }
  if (pathPart === '#/demos') {
    return { view: 'demos', experimentId: null, scenario: null, hasScenarioQuery: false };
  }
  if (pathPart === '#/experiments') {
    return {
      view: 'experiments',
      experimentId: null,
      scenario: null,
      hasScenarioQuery: false,
    };
  }
  if (pathPart.startsWith('#/experiment/')) {
    const id = pathPart.slice('#/experiment/'.length);
    if (STRUCTURED_EXPERIMENTS.some((e) => e.id === id)) {
      return {
        view: 'experiment_intro',
        experimentId: id,
        scenario: null,
        hasScenarioQuery: false,
      };
    }
    return {
      view: 'experiments',
      experimentId: null,
      scenario: null,
      hasScenarioQuery: false,
    };
  }
  if (pathPart === '#/workspace') {
    const hasQuery = queryPart.trim().length > 0;
    return {
      view: 'workspace',
      experimentId: null,
      scenario: hasQuery ? parseScenarioParams(queryPart) : null,
      hasScenarioQuery: hasQuery,
    };
  }

  return { view: 'landing', experimentId: null, scenario: null, hasScenarioQuery: false };
}

/**
 * Serializes supported simulation parameters into `#/workspace?...` and
 * explicitly lists any workspace edits/state that cannot be represented in URLs.
 */
export function serializeShareableScenario(input: {
  activePresetId: string;
  activeExperimentId: string | null;
  algorithm: ShareableAlgorithmId;
  snapshot: SimulationSnapshot;
  demo?: 'raft' | null;
  originWithPath?: string;
}): SerializedScenarioResult {
  const { activePresetId, activeExperimentId, algorithm, snapshot, demo, originWithPath } =
    input;
  const params = new URLSearchParams();
  const limitations: string[] = [];

  if (activeExperimentId) {
    params.set('experiment', activeExperimentId);
  } else if (VALID_PRESETS.has(activePresetId)) {
    params.set('preset', activePresetId);
  } else {
    limitations.push(
      'Custom network devices, positions, and links cannot be serialized into a URL yet (use Save for local browser persistence); link falls back to default topology.'
    );
  }

  params.set('algorithm', algorithm);
  params.set('seed', String(snapshot.seed));
  if (demo === 'raft') {
    params.set('demo', 'raft');
  }
  params.set('auto', snapshot.runStatus === 'running' ? '1' : '0');

  if (algorithm === 'ring') {
    limitations.push(
      `Algorithm "${algorithm}" is preserved in the URL parameter, but the simulation engine currently supports Bully and Raft execution.`
    );
  }

  // Detect workspace/link modifications vs built-in preset baseline
  if (!activeExperimentId && VALID_PRESETS.has(activePresetId)) {
    const basePreset = SIMULATION_PRESETS.find((p) => p.id === activePresetId);
    if (basePreset) {
      const nodesModified =
        snapshot.nodes.length !== basePreset.nodes.length ||
        snapshot.nodes.some(
          (n, idx) =>
            n.id !== basePreset.nodes[idx]?.id ||
            n.label !== basePreset.nodes[idx]?.label ||
            n.priority !== basePreset.nodes[idx]?.priority ||
            n.deviceType !== 'app_server'
        );
      const linksModified =
        snapshot.links.length !== basePreset.links.length ||
        snapshot.links.some(
          (l, idx) =>
            l.id !== basePreset.links[idx]?.id ||
            l.latencyMs !== basePreset.links[idx]?.latencyMs ||
            l.dropProbability !== (basePreset.links[idx]?.dropProbability ?? 0)
        );
      if (nodesModified || linksModified) {
        limitations.push(
          'Manual device, priority, or link latency/loss edits on top of the preset are not encoded in URL parameters.'
        );
      }
    }
  }

  const hasFaultOrProgress =
    snapshot.simTimeMs > 0 ||
    snapshot.nodes.some((n) => n.status === 'crashed') ||
    snapshot.links.some((l) => !l.enabled);
  if (hasFaultOrProgress) {
    limitations.push(
      'Live runtime state (crashed servers, severed links, and elapsed simulation time) resets to T=0ms when opened from the link.'
    );
  }

  const hash = `#/workspace?${params.toString()}`;
  const base =
    originWithPath ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '');

  return {
    hash,
    url: `${base}${hash}`,
    limitations,
  };
}
