import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../SimulationEngine';
import { useSimulationStore } from '../../store/useSimulationStore';

function setupRaftMesh(seed = 42, presetId = 'mesh'): SimulationEngine {
  const engine = new SimulationEngine(seed, 'raft');
  engine.loadPreset(presetId);
  engine.start();
  return engine;
}

describe('Genuine Discrete-Event Raft Consensus', () => {
  it('Stage 1: Election & leader establishment with randomized simulated timeouts and majority quorum', () => {
    const engine = setupRaftMesh(42, 'mesh');

    // Timeouts are randomized in [900, 1600] using SeededRng (not real timers)
    const initialNodes = engine.getSnapshot().nodes;
    const timeouts = initialNodes.map((n) => n.raft!.electionTimeoutMs);
    expect(timeouts.every((t) => t >= 900 && t <= 1600)).toBe(true);
    expect(new Set(timeouts).size).toBeGreaterThan(1);

    // Advance simulated time through initial election
    engine.advanceBy(2500);
    const snap = engine.getSnapshot();
    expect(snap.algorithm).toBe('raft');

    const leaders = snap.nodes.filter(
      (n) => n.status === 'online' && n.role === 'leader'
    );
    expect(leaders).toHaveLength(1);
    const leader = leaders[0];
    expect(leader.raft!.currentTerm).toBeGreaterThanOrEqual(1);

    const electedEvents = snap.events.filter((e) => e.type === 'LEADER_ELECTED');
    expect(electedEvents.length).toBeGreaterThanOrEqual(1);
    const lastElection = electedEvents[electedEvents.length - 1];
    expect(Number(lastElection.data?.votes)).toBeGreaterThanOrEqual(3); // majority of 5 = 3
    expect(Number(lastElection.data?.quorum)).toBe(3);

    for (const node of snap.nodes) {
      if (node.id !== leader.id) {
        expect(node.role).toBe('follower');
        expect(node.leaderId).toBe(leader.id);
      }
    }

    // Reproducibility: identical seed produces identical winner and timeline
    const replay = setupRaftMesh(42, 'mesh');
    replay.advanceBy(2500);
    expect(replay.getSnapshot().metrics.currentLeaderId).toBe(leader.id);
    expect(replay.getSnapshot().events).toEqual(snap.events);
  });

  it('Stage 2: Heartbeats maintain leader authority without spurious re-elections', () => {
    const engine = setupRaftMesh(17, 'mesh');
    engine.advanceBy(2500);

    const initialSnap = engine.getSnapshot();
    const leaderId = initialSnap.metrics.currentLeaderId!;
    const initialTerm = initialSnap.nodes.find((n) => n.id === leaderId)!.raft!
      .currentTerm;
    const initialElections = initialSnap.metrics.electionsStarted;

    // Advance 6000ms -> 24 heartbeat intervals should prevent election timeouts
    engine.advanceBy(6000);
    const steadySnap = engine.getSnapshot();
    expect(steadySnap.metrics.currentLeaderId).toBe(leaderId);
    expect(steadySnap.metrics.electionsStarted).toBe(initialElections);
    expect(
      steadySnap.nodes.find((n) => n.id === leaderId)?.raft?.currentTerm
    ).toBe(initialTerm);
    // Quiet empty heartbeats keep event log focused without drowning user events
    const heartbeatSentEvents = steadySnap.events.filter(
      (e) => e.type === 'MESSAGE_SENT' && e.summary.includes('APPEND_ENTRIES')
    );
    expect(heartbeatSentEvents).toHaveLength(0);
  });

  it('Stage 3: Log replication appends commands on leader, rejects followers, and replicates entries to peers', () => {
    const engine = setupRaftMesh(42, 'mesh');
    engine.advanceBy(2500);

    const snapBefore = engine.getSnapshot();
    const leaderId = snapBefore.metrics.currentLeaderId!;
    const followerId = snapBefore.nodes.find((n) => n.id !== leaderId)!.id;

    // Non-leader follower rejects client writes
    expect(engine.submitRaftCommand('SET illegal=1', followerId)).toBe(false);

    // Leader accepts writes and replicates entries via AppendEntries
    expect(engine.submitRaftCommand('SET alpha=10')).toBe(true);
    expect(engine.submitRaftCommand('SET beta=20')).toBe(true);
    engine.advanceBy(1000);

    const snapAfter = engine.getSnapshot();
    for (const node of snapAfter.nodes) {
      expect(node.raft?.log.map((e) => e.command)).toEqual([
        'SET alpha=10',
        'SET beta=20',
      ]);
      expect(node.raft?.log[0].index).toBe(1);
      expect(node.raft?.log[1].index).toBe(2);
    }
  });

  it('Stage 4: Commit advancement commits on majority quorum and stalls when quorum is lost', () => {
    const engine = setupRaftMesh(42, 'mesh');
    engine.advanceBy(2500);

    const leaderId = engine.getSnapshot().metrics.currentLeaderId!;
    const peers = engine
      .getSnapshot()
      .nodes.filter((n) => n.id !== leaderId)
      .map((n) => n.id);

    // Crash 2 peers (3/5 remain online = quorum 3) -> commit advances
    engine.crashNode(peers[0]);
    engine.crashNode(peers[1]);
    expect(engine.submitRaftCommand('SET k1=ok')).toBe(true);
    engine.advanceBy(1200);

    const afterMajority = engine.getSnapshot();
    const leaderNode = afterMajority.nodes.find((n) => n.id === leaderId)!;
    expect(leaderNode.raft?.commitIndex).toBe(1);

    // Crash a 3rd peer (only 2/5 online < quorum 3) -> entry appends to leader log but CANNOT commit
    engine.crashNode(peers[2]);
    expect(engine.submitRaftCommand('SET k2=uncommitted')).toBe(true);
    engine.advanceBy(1500);

    const withoutQuorum = engine.getSnapshot();
    const stalledLeader = withoutQuorum.nodes.find((n) => n.id === leaderId)!;
    expect(stalledLeader.raft?.log).toHaveLength(2);
    expect(stalledLeader.raft?.commitIndex).toBe(1);
  });

  it('Stage 5: Leader failure triggers new term election and preserves committed entries', () => {
    const engine = setupRaftMesh(101, 'mesh');
    engine.advanceBy(2500);

    const oldLeaderId = engine.getSnapshot().metrics.currentLeaderId!;
    const oldTerm = engine
      .getSnapshot()
      .nodes.find((n) => n.id === oldLeaderId)!.raft!.currentTerm;

    expect(engine.submitRaftCommand('SET durable=99')).toBe(true);
    engine.advanceBy(1000);
    expect(
      engine.getSnapshot().nodes.find((n) => n.id === oldLeaderId)?.raft
        ?.commitIndex
    ).toBe(1);

    // Crash current leader -> surviving 4/5 elect new leader in strictly higher term
    engine.crashNode(oldLeaderId);
    engine.advanceBy(3500);

    const snap = engine.getSnapshot();
    const newLeader = snap.nodes.find(
      (n) => n.status === 'online' && n.role === 'leader'
    );
    expect(newLeader).toBeDefined();
    expect(newLeader!.id).not.toBe(oldLeaderId);
    expect(newLeader!.raft!.currentTerm).toBeGreaterThan(oldTerm);
    expect(newLeader!.raft!.log[0]).toMatchObject({
      index: 1,
      command: 'SET durable=99',
    });
  });

  it('Stage 6 & Safety: Minority partition cannot elect or commit while majority partition continues', () => {
    const engine = setupRaftMesh(77, 'mesh');
    engine.advanceBy(2500);

    const initialLeader = engine.getSnapshot().metrics.currentLeaderId!;
    expect(engine.submitRaftCommand('SET base=1')).toBe(true);
    engine.advanceBy(1000);

    // Manually disconnect links so {n1, n2} (minority 2/5) is isolated from {n3, n4, n5} (majority 3/5)
    const snap = engine.getSnapshot();
    const minority = new Set(['n1', 'n2']);
    for (const l of snap.links) {
      if (minority.has(l.sourceId) !== minority.has(l.targetId)) {
        engine.updateLink(l.id, { enabled: false });
      }
    }

    // If old leader happened to be in minority, write to it must fail to commit;
    // majority side elects a leader in >= term and commits writes.
    engine.advanceBy(5000);

    const midSnap = engine.getSnapshot();
    const minorityLeaders = midSnap.nodes.filter(
      (n) => minority.has(n.id) && n.status === 'online' && n.role === 'leader'
    );
    // Even if initialLeader was inside minority before step-down, if we try writing there it CANNOT advance commitIndex beyond 1
    if (minorityLeaders.length > 0 && initialLeader && minority.has(initialLeader)) {
      const mLeader = minorityLeaders[0];
      engine.submitRaftCommand('SET stale=minority', mLeader.id);
      engine.advanceBy(1000);
      expect(
        engine
          .getSnapshot()
          .nodes.find((n) => n.id === mLeader.id)?.raft?.commitIndex
      ).toBe(1);
    }

    // Triggering election explicitly inside minority fails quorum (2/5 < 3)
    engine.triggerElection('n1');
    engine.advanceBy(3000);
    const n1AfterMinorityVote = engine
      .getSnapshot()
      .nodes.find((n) => n.id === 'n1')!;
    expect(n1AfterMinorityVote.role).not.toBe('leader');

    // Majority side {n3, n4, n5} has a valid leader and can commit a new entry
    const majorityLeader = engine
      .getSnapshot()
      .nodes.find((n) => !minority.has(n.id) && n.role === 'leader');
    expect(majorityLeader).toBeDefined();
    expect(engine.submitRaftCommand('SET maj=2', majorityLeader!.id)).toBe(true);
    engine.advanceBy(1200);
    expect(
      engine
        .getSnapshot()
        .nodes.find((n) => n.id === majorityLeader!.id)?.raft?.commitIndex
    ).toBe(2);
  });

  it('Stage 7 & Safety: Recovery reconciles stale uncommitted suffix via log consistency check and preserves committed log safety', () => {
    const engine = setupRaftMesh(55, 'mesh');
    engine.advanceBy(2500);

    // Step 1: commit #1 across all nodes
    expect(engine.submitRaftCommand('SET v=1')).toBe(true);
    engine.advanceBy(1000);

    // Step 2: disconnect current leader from ALL peers (isolated minority of 1/5!)
    const oldLeaderId = engine.getSnapshot().metrics.currentLeaderId!;
    for (const l of engine.getSnapshot().links) {
      if (l.sourceId === oldLeaderId || l.targetId === oldLeaderId) {
        engine.updateLink(l.id, { enabled: false });
      }
    }

    // Old isolated leader appends an uncommitted stale entry #2 in old term
    expect(engine.submitRaftCommand('SET stale_override=BAD', oldLeaderId)).toBe(
      true
    );
    expect(
      engine
        .getSnapshot()
        .nodes.find((n) => n.id === oldLeaderId)?.raft?.log.map((e) => e.command)
    ).toEqual(['SET v=1', 'SET stale_override=BAD']);

    // Majority (4/5) elects a new leader and commits a different entry #2
    engine.advanceBy(4500);
    const midSnap = engine.getSnapshot();
    const newLeader = midSnap.nodes.find(
      (n) => n.id !== oldLeaderId && n.role === 'leader'
    );
    expect(newLeader).toBeDefined();
    expect(engine.submitRaftCommand('SET committed_v2=GOOD', newLeader!.id)).toBe(
      true
    );
    engine.advanceBy(1200);

    expect(
      engine
        .getSnapshot()
        .nodes.find((n) => n.id === newLeader!.id)?.raft?.commitIndex
    ).toBe(2);

    // Step 3: Heal partition -> old leader steps down, truncates uncommitted #2, and reconciles to committed_v2=GOOD
    engine.healPartition();
    engine.advanceBy(3000);

    const healedSnap = engine.getSnapshot();
    const healedOldLeader = healedSnap.nodes.find((n) => n.id === oldLeaderId)!;
    expect(healedOldLeader.role).toBe('follower');
    expect(healedOldLeader.raft?.commitIndex).toBe(2);
    expect(healedOldLeader.raft?.log.map((e) => e.command)).toEqual([
      'SET v=1',
      'SET committed_v2=GOOD',
    ]);

    for (const node of healedSnap.nodes) {
      expect(node.raft?.log.map((e) => e.command)).toEqual([
        'SET v=1',
        'SET committed_v2=GOOD',
      ]);
      expect(node.raft?.commitIndex).toBe(2);
    }
  });

  it('Safety: Never elects conflicting leaders in the same term and integrates with FaultTrace & Store', () => {
    const engine = setupRaftMesh(88, 'mesh');
    engine.advanceBy(2510);
    engine.submitRaftCommand('SET trace=1');
    engine.advanceBy(1010);
    const leaderId = engine.getSnapshot().metrics.currentLeaderId!;
    engine.crashNode(leaderId);
    engine.advanceBy(3000);

    // Verify per-term leader uniqueness in event log
    const leaderByTerm = new Map<number, string>();
    for (const ev of engine.getSnapshot().events) {
      if (ev.type === 'LEADER_ELECTED') {
        const term = Number(ev.data?.term);
        const elected = ev.actorId!;
        const existing = leaderByTerm.get(term);
        if (existing) {
          expect(existing).toBe(elected);
        }
        leaderByTerm.set(term, elected);
      }
    }

    // Export FaultTrace and deterministically replay in Raft mode
    const trace = engine.exportFaultTrace('raft', 'mesh');
    expect(trace.algorithm).toBe('raft');
    const replayEngine = new SimulationEngine(1, 'bully');
    replayEngine.loadFaultTrace(JSON.stringify(trace), true);
    replayEngine.advanceBy(6520);
    expect(replayEngine.getAlgorithm()).toBe('raft');
    expect(replayEngine.getSnapshot().events.slice(2)).toEqual(
      engine.getSnapshot().events.slice(2)
    );
    expect(replayEngine.getSnapshot().metrics).toEqual(
      engine.getSnapshot().metrics
    );

    // Store setAlgorithm switches cleanly and initializes Raft state
    const store = useSimulationStore.getState();
    store.setAlgorithm('raft');
    store.enterFreePlayground('mesh');
    expect(useSimulationStore.getState().algorithm).toBe('raft');
    expect(useSimulationStore.getState().snapshot.algorithm).toBe('raft');
    expect(
      useSimulationStore.getState().snapshot.nodes.every((n) => n.raft !== undefined)
    ).toBe(true);
    store.setAlgorithm('bully');
  });
});
