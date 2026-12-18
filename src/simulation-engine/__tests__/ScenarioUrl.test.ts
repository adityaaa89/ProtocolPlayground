import { describe, expect, it } from 'vitest';
import {
  parseHashRouteString,
  parseScenarioParams,
  serializeShareableScenario,
} from '../../store/scenarioUrl';
import { useSimulationStore } from '../../store/useSimulationStore';

describe('Shareable Scenario URLs', () => {
  it('preserves existing hash routes without scenario query parameters', () => {
    expect(parseHashRouteString('')).toEqual({
      view: 'landing',
      experimentId: null,
      scenario: null,
      hasScenarioQuery: false,
    });
    expect(parseHashRouteString('#/modes').view).toBe('modes');
    expect(parseHashRouteString('#/demos').view).toBe('demos');
    expect(parseHashRouteString('#/experiments').view).toBe('experiments');
    expect(parseHashRouteString('#/experiment/leader-election')).toEqual({
      view: 'experiment_intro',
      experimentId: 'leader-election',
      scenario: null,
      hasScenarioQuery: false,
    });
    expect(parseHashRouteString('#/experiment/nonexistent')).toEqual({
      view: 'experiments',
      experimentId: null,
      scenario: null,
      hasScenarioQuery: false,
    });
    expect(parseHashRouteString('#/workspace')).toEqual({
      view: 'workspace',
      experimentId: null,
      scenario: null,
      hasScenarioQuery: false,
    });
  });

  it('parses and validates supported workspace URL parameters safely', () => {
    const parsed = parseHashRouteString(
      '#/workspace?preset=ring&algorithm=raft&seed=1337&auto=1'
    );
    expect(parsed.view).toBe('workspace');
    expect(parsed.hasScenarioQuery).toBe(true);
    expect(parsed.scenario).toEqual({
      preset: 'ring',
      algorithm: 'raft',
      seed: 1337,
      autoStart: true,
      warnings: [],
    });

    const expParsed = parseHashRouteString(
      '#/workspace?experiment=leader-election&seed=7&auto=false'
    );
    expect(expParsed.scenario).toEqual({
      experimentId: 'leader-election',
      seed: 7,
      autoStart: false,
      warnings: [],
    });
  });

  it('never crashes on invalid or malformed URL parameters and emits warnings', () => {
    const invalid = parseScenarioParams(
      'preset=invalid&algorithm=paxos&seed=-5&auto=maybe&experiment=missing-lab'
    );
    expect(invalid.preset).toBeUndefined();
    expect(invalid.algorithm).toBeUndefined();
    expect(invalid.seed).toBeUndefined();
    expect(invalid.autoStart).toBeUndefined();
    expect(invalid.experimentId).toBeUndefined();
    expect(invalid.warnings).toHaveLength(5);

    const floatSeed = parseScenarioParams('seed=42.75');
    expect(floatSeed.seed).toBeUndefined();
    expect(floatSeed.warnings).toHaveLength(1);

    const malformed = parseHashRouteString('#/workspace?preset=mesh&bad=%E0%A4%A');
    expect(malformed.view).toBe('workspace');
    expect(malformed.scenario?.preset).toBe('mesh');
  });

  it('restores preset and structured experiment scenarios deterministically through store', () => {
    const store = useSimulationStore.getState();

    // Load preset scenario with seed & auto-start
    const presetRes = store.loadScenarioFromHash(
      '#/workspace?preset=ring&seed=1337&auto=1'
    );
    expect(presetRes.applied).toBe(true);
    expect(presetRes.warnings).toHaveLength(0);

    let state = useSimulationStore.getState();
    expect(state.activeView).toBe('workspace');
    expect(state.playgroundMode).toBe('free');
    expect(state.activePresetId).toBe('ring');
    expect(state.snapshot.seed).toBe(1337);
    expect(state.snapshot.nodes).toHaveLength(5);
    expect(state.snapshot.links).toHaveLength(5);
    expect(state.simStatus).toBe('running');

    // Load structured experiment scenario reproducibly
    const expRes = store.loadScenarioFromHash(
      '#/workspace?experiment=leader-election&seed=99&auto=1'
    );
    expect(expRes.applied).toBe(true);
    state = useSimulationStore.getState();
    expect(state.playgroundMode).toBe('structured');
    expect(state.activeExperimentId).toBe('leader-election');
    expect(state.guidedMode).toBe(true);
    expect(state.snapshot.seed).toBe(99);
    expect(state.simStatus).toBe('running');

    // Trigger election and assert deterministic replay when reloaded with the exact same URL
    store.triggerElection('n1');
    for (let i = 0; i < 60; i++) store.tick(60);
    const run1Events = useSimulationStore
      .getState()
      .snapshot.events.map((e) => `${e.simTimeMs}:${e.type}`);

    store.loadScenarioFromHash(
      '#/workspace?experiment=leader-election&seed=99&auto=1'
    );
    store.triggerElection('n1');
    for (let i = 0; i < 60; i++) store.tick(60);
    const run2Events = useSimulationStore
      .getState()
      .snapshot.events.map((e) => `${e.simTimeMs}:${e.type}`);
    expect(run2Events).toEqual(run1Events);

    // Invalid params do not crash store and expose warnings
    const badRes = store.loadScenarioFromHash(
      '#/workspace?preset=mesh&seed=notanumber'
    );
    expect(badRes.applied).toBe(true);
    expect(badRes.warnings.length).toBeGreaterThan(0);
    expect(useSimulationStore.getState().scenarioUrlWarnings.length).toBeGreaterThan(0);
  });

  it('serializes current supported config and reports unserializable state honestly', () => {
    const store = useSimulationStore.getState();

    // Clean preset produces warning-free shareable link
    store.enterFreePlayground('mesh');
    let shared = store.getShareableScenarioUrl();
    expect(shared.hash).toBe('#/workspace?preset=mesh&algorithm=bully&seed=42&auto=0');
    expect(shared.limitations).toHaveLength(0);

    // Raft preset produces warning-free shareable link now that Raft is implemented
    store.setAlgorithm('raft');
    store.enterFreePlayground('mesh');
    shared = store.getShareableScenarioUrl();
    expect(shared.hash).toBe('#/workspace?preset=mesh&algorithm=raft&seed=42&auto=0');
    expect(shared.limitations).toHaveLength(0);

    // Custom network and unimplemented algorithm (ring) explicitly surface serialization limitations
    store.setAlgorithm('bully');
    store.enterFreePlayground('custom');
    store.addNode(undefined, 'app_server');
    const customShared = serializeShareableScenario({
      activePresetId: 'custom',
      activeExperimentId: null,
      algorithm: 'ring',
      snapshot: useSimulationStore.getState().snapshot,
      originWithPath: 'https://example.test/',
    });
    expect(customShared.url).toBe(
      'https://example.test/#/workspace?algorithm=ring&seed=42&auto=0'
    );
    expect(customShared.limitations.some((l) => l.includes('Custom network'))).toBe(
      true
    );
    expect(customShared.limitations.some((l) => l.includes('ring'))).toBe(true);
  });
});
