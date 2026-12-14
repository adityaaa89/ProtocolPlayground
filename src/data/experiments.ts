import type { SimulationEngine } from '../simulation-engine';
import type { SimulationEvent, SimulationSnapshot } from '../types/simulation';

export type ExperimentDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export type ExperimentProgressStatus =
  | 'not_started'
  | 'in_progress'
  | 'completed';

export interface ExperimentStep {
  id: string;
  title: string;
  task: string;
  explanation: string;
  actionHint: string;
  quickActionLabel?: string;
  isCompleted: (snapshot: SimulationSnapshot, stepBaseline?: SimulationSnapshot) => boolean;
}

export interface ExperimentSummary {
  whatHappened: string;
  whyItHappened: string;
  importantEvents: SimulationEvent[];
}

export interface ExperimentDefinition {
  id: string;
  missionNumber: string;
  category: string;
  categoryAccent: 'mint' | 'pink' | 'cyan' | 'yellow';
  title: string;
  difficulty: ExperimentDifficulty;
  duration: string;
  objective: string;
  shortExplanation: string;
  /** Fixed topologies block arbitrary add/connect shortcuts during guided labs. */
  allowTopologyEditing?: boolean;
  initialSetup: {
    summary: string;
    devices: string[];
    linksNote: string;
  };
  steps: ExperimentStep[];
  setup: (engine: SimulationEngine) => void;
  buildSummary: (snapshot: SimulationSnapshot) => ExperimentSummary;
}

function pickImportantEvents(snapshot: SimulationSnapshot): SimulationEvent[] {
  const sourceEvents =
    snapshot.milestoneEvents.length > 0 ? snapshot.milestoneEvents : snapshot.events;
  const headlineTypes = new Set([
    'NODE_CRASHED',
    'NODE_RESTARTED',
    'LEADER_ELECTED',
    'TOPOLOGY_CHANGED',
  ]);
  const secondaryTypes = new Set([
    'LEADER_TIMEOUT',
    'ELECTION_STARTED',
    'MESSAGE_DROPPED',
    'MESSAGE_DELIVERED',
  ]);

  const headlines = sourceEvents.filter((e) => headlineTypes.has(e.type)).slice(-4);
  const selectedSeqs = new Set(headlines.map((e) => e.sequence));
  const selected = [...headlines];

  const secondary = sourceEvents
    .filter((e) => !selectedSeqs.has(e.sequence) && secondaryTypes.has(e.type))
    .slice(-(6 - selected.length));
  selected.push(...secondary);

  if (selected.length === 0) {
    return snapshot.events
      .filter((e) => headlineTypes.has(e.type) || secondaryTypes.has(e.type))
      .slice(-6);
  }

  return selected.sort((a, b) => a.sequence - b.sequence);
}

export const STRUCTURED_EXPERIMENTS: ExperimentDefinition[] = [
  {
    id: 'network-communication',
    missionNumber: '01',
    category: 'NETWORK COMMUNICATION',
    categoryAccent: 'mint',
    title: 'Messages Across a Network',
    difficulty: 'Beginner',
    duration: '3 min',
    objective: 'Understand message delivery, latency, and packet loss.',
    shortExplanation:
      'Virtual machines communicate over links that introduce propagation delay and occasional packet loss. Every delivered or dropped message is recorded by the discrete-event clock.',
    initialSetup: {
      summary: '3 devices chained linearly with configurable latency',
      devices: ['Client-1 (Client)', 'App-1 (App Server)', 'DB-1 (Database)'],
      linksNote: 'Client-1 ↔ App-1 (150ms) and App-1 ↔ DB-1 (250ms)',
    },
    steps: [
      {
        id: 'observe',
        title: 'Step 1: Observe the initial network',
        task: 'Inspect the 3-device chain (Client-1 → App-1 → DB-1) and link latencies.',
        explanation:
          'Packets sent from Client-1 to DB-1 must hop through App-1, accumulating both link latencies (150ms + 250ms = 400ms).',
        actionHint: 'Click Next Step once you have inspected the topology.',
        isCompleted: (snap) => snap.nodes.length >= 3 && snap.links.length >= 2,
      },
      {
        id: 'start',
        title: 'Step 2: Start the simulation',
        task: 'Press Start in the top bar so the simulated clock can advance.',
        explanation:
          'While paused or ready, queued packets wait in the Event Queue without moving.',
        actionHint: 'Start the simulation first.',
        quickActionLabel: 'Start Simulation',
        isCompleted: (snap) => snap.runStatus === 'running' || snap.simTimeMs > 0,
      },
      {
        id: 'send',
        title: 'Step 3: Send a message across the network',
        task: 'Send a PING or DATA message from Client-1 to DB-1 and watch it travel.',
        explanation:
          'You will see a pixel packet glide across Client-1 → App-1 → DB-1 and trigger a MESSAGE_DELIVERED event.',
        actionHint: 'Send a PING or DATA message from Client-1 to DB-1 via App-1.',
        quickActionLabel: 'Send PING (Client-1 → DB-1)',
        isCompleted: (snap) =>
          (snap.protocolState.multiHopDeliveredPairs['c1->db1:PING'] ?? 0) >= 1 ||
          (snap.protocolState.multiHopDeliveredPairs['c1->db1:DATA'] ?? 0) >= 1,
      },
      {
        id: 'loss',
        title: 'Step 4: Observe packet loss on an unreliable link',
        task: 'Select a link, increase Message Loss above 0%, and send a message that drops.',
        explanation:
          'Links drop packets probabilistically based on their drop rate, logging a MESSAGE_DROPPED event with the reason.',
        actionHint: 'Increase a link’s Message Loss above 0% and trigger a packet-loss drop.',
        quickActionLabel: 'Inject 100% Loss & Send',
        isCompleted: (snap, stepBaseline) => {
          const hasLossConfigured = snap.links.some((l) => l.dropProbability > 0);
          const minDrops = stepBaseline
            ? stepBaseline.protocolState.droppedDueToLossCount + 1
            : 1;
          return (
            hasLossConfigured &&
            snap.protocolState.droppedDueToLossCount >= minDrops
          );
        },
      },
    ],
    setup: (engine) => {
      engine.clearNetwork();
      const c1 = engine.addNode({
        id: 'c1',
        label: 'Client-1',
        deviceType: 'client',
        priority: 10,
        position: { x: 80, y: 180 },
      });
      const s1 = engine.addNode({
        id: 's1',
        label: 'App-1',
        deviceType: 'app_server',
        priority: 20,
        position: { x: 310, y: 180 },
      });
      const db = engine.addNode({
        id: 'db1',
        label: 'DB-1',
        deviceType: 'db_server',
        priority: 30,
        position: { x: 540, y: 180 },
      });
      engine.addLink(c1.id, s1.id, 150, 0);
      engine.addLink(s1.id, db.id, 250, 0);
    },
    buildSummary: (snap) => ({
      whatHappened: `${snap.metrics.messagesSent} message(s) were sent across the network: ${snap.metrics.messagesDelivered} delivered and ${snap.metrics.messagesDropped} dropped over ${snap.simTimeMs}ms of simulated time.`,
      whyItHappened:
        'Each hop adds the configured link latency to delivery time, while link drop probability or disconnected links cause packets to drop before reaching the destination.',
      importantEvents: pickImportantEvents(snap),
    }),
  },
  {
    id: 'leader-election',
    missionNumber: '02',
    category: 'LEADER ELECTION',
    categoryAccent: 'yellow',
    title: 'Who Becomes the Leader?',
    difficulty: 'Beginner',
    duration: '4 min',
    objective: 'Understand how distributed nodes elect a coordinator.',
    shortExplanation:
      'In the Bully algorithm, every server has a unique priority. When an election begins, nodes challenge higher-priority peers until the highest online server claims leadership and crashes trigger a new election.',
    initialSetup: {
      summary: '5 servers connected in a Full Mesh with priorities P10–P50',
      devices: [
        'Node-1 (P10)',
        'Node-2 (P20)',
        'Node-3 (P30)',
        'Node-4 (P40)',
        'Node-5 (P50)',
      ],
      linksNote: '10 bidirectional links (90ms–210ms latency)',
    },
    steps: [
      {
        id: 'observe',
        title: 'Step 1: Observe the initial server network',
        task: 'Inspect the 5 virtual servers (P10–P50) and their full-mesh links.',
        explanation:
          'Notice that every server currently shows FOLLOWER and no green LEADER has been elected yet.',
        actionHint: 'Click Next Step after observing the cluster.',
        isCompleted: (snap) => snap.nodes.length >= 5,
      },
      {
        id: 'start-election',
        title: 'Step 2: Start the election',
        task: 'Start the simulation and trigger a Bully election from a server.',
        explanation:
          'The initiating server sends ELECTION packets to every server with a higher priority.',
        actionHint: 'Start simulation and trigger an election.',
        quickActionLabel: 'Start & Trigger Election',
        isCompleted: (snap) =>
          snap.runStatus === 'running' && snap.metrics.electionsStarted >= 1,
      },
      {
        id: 'watch-messages',
        title: 'Step 3: Watch the election messages',
        task: 'Observe ELECTION, OK, and COORDINATOR packets moving between servers.',
        explanation:
          'Higher-priority servers reply OK to suppress lower challengers and start their own upward challenges.',
        actionHint: 'Wait for election protocol messages to deliver.',
        isCompleted: (snap) => snap.protocolState.electionMessagesDelivered >= 1,
      },
      {
        id: 'identify-leader',
        title: 'Step 4: Identify the elected leader',
        task: 'Verify that Node-5 (P50) turns green with the LEADER badge.',
        explanation:
          'Because no server outranks P50, Node-5 times out waiting for OKs, declares itself LEADER, and broadcasts COORDINATOR.',
        actionHint: 'Wait until a green LEADER is elected.',
        isCompleted: (snap) =>
          snap.metrics.currentLeaderId === 'n5' &&
          snap.nodes.find((n) => n.id === 'n5')?.role === 'leader' &&
          snap.metrics.electionsCompleted >= 1,
      },
      {
        id: 'crash-leader',
        title: 'Step 5: Crash the leader',
        task: 'Select the green LEADER server and click Crash Node in the inspector.',
        explanation:
          'Crashing the leader stops its periodic heartbeats, simulating an unexpected server outage.',
        actionHint: 'Crash the active leader node (Node-5).',
        quickActionLabel: 'Crash Current Leader',
        isCompleted: (snap) =>
          snap.nodes.find((n) => n.id === 'n5')?.status === 'crashed',
      },
      {
        id: 'replacement',
        title: 'Step 6: Observe the replacement election',
        task: 'Wait for followers to detect heartbeat timeout and elect a replacement leader.',
        explanation:
          'Surviving servers detect LEADER_TIMEOUT and run Bully election again, selecting the next highest online server (Node-4, P40).',
        actionHint: 'Wait ~2.5s for Node-4 (P40) to become the replacement LEADER.',
        isCompleted: (snap) =>
          snap.nodes.find((n) => n.id === 'n5')?.status === 'crashed' &&
          snap.metrics.currentLeaderId === 'n4' &&
          snap.protocolState.leaderElectedAfterLastCrash,
      },
    ],
    setup: (engine) => {
      engine.loadPreset('mesh');
    },
    buildSummary: (snap) => {
      const activeLeader = snap.nodes.find(
        (n) => n.id === snap.metrics.currentLeaderId
      );
      return {
        whatHappened: `The cluster ran ${snap.metrics.electionsStarted} election(s) with ${snap.metrics.crashesCount} server crash(es) and ${snap.metrics.leaderChanges} leader change(s). Current leader: ${
          activeLeader ? `${activeLeader.label} (P${activeLeader.priority})` : 'None'
        }.`,
        whyItHappened:
          'Under Bully leader election, Node-5 (P50) initially won because it held the highest priority. When Node-5 crashed and stopped sending heartbeats, followers timed out and dynamically elected the next highest online server (Node-4, P40).',
        importantEvents: pickImportantEvents(snap),
      };
    },
  },
  {
    id: 'consensus-under-failure',
    missionNumber: '03',
    category: 'CONSENSUS',
    categoryAccent: 'pink',
    title: 'Agreement Under Failure',
    difficulty: 'Intermediate',
    duration: '5 min',
    objective: 'Explore how nodes reach agreement when some nodes fail.',
    shortExplanation:
      'Distributed nodes must converge on a single active coordinator even when multiple machines fail mid-operation.',
    initialSetup: {
      summary: '5 servers in a Full Mesh resilient to multiple failures',
      devices: ['Node-1 (P10)', 'Node-2 (P20)', 'Node-3 (P30)', 'Node-4 (P40)', 'Node-5 (P50)'],
      linksNote: '10 full-mesh links with varied latencies',
    },
    steps: [
      {
        id: 'observe',
        title: 'Step 1: Inspect the 5-server cluster',
        task: 'Review the 5 online servers and confirm all links are connected.',
        explanation: 'A full mesh ensures surviving servers can still reach one another when a node crashes.',
        actionHint: 'Click Next Step once ready.',
        isCompleted: (snap) => snap.nodes.length >= 5,
      },
      {
        id: 'elect',
        title: 'Step 2: Reach initial leader agreement',
        task: 'Start simulation and elect an initial leader.',
        explanation: 'All 5 servers agree on Node-5 (P50) via COORDINATOR broadcasts.',
        actionHint: 'Start simulation and elect Node-5 as initial leader.',
        quickActionLabel: 'Start & Elect Leader',
        isCompleted: (snap) =>
          snap.metrics.currentLeaderId === 'n5' && snap.metrics.electionsCompleted >= 1,
      },
      {
        id: 'double-crash',
        title: 'Step 3: Crash the top two servers (Node-5 & Node-4)',
        task: 'Crash the current leader, wait or crash the next highest server so 2 nodes are down.',
        explanation: 'Testing cascading failures verifies that remaining nodes still reach agreement without split-brain.',
        actionHint: 'Crash both Node-5 (P50) and Node-4 (P40).',
        quickActionLabel: 'Crash Next Top Server',
        isCompleted: (snap) =>
          snap.nodes.find((n) => n.id === 'n5')?.status === 'crashed' &&
          snap.nodes.find((n) => n.id === 'n4')?.status === 'crashed',
      },
      {
        id: 'converge',
        title: 'Step 4: Confirm agreement among surviving nodes',
        task: 'Wait for the 3 surviving servers to elect Node-3 (P30) as leader.',
        explanation: 'All remaining online servers adopt Node-3 as their leader.',
        actionHint: 'Wait for Node-3 (P30) to be elected across surviving servers.',
        isCompleted: (snap) => {
          const onlineNodes = snap.nodes.filter((n) => n.status === 'online');
          return (
            snap.nodes.find((n) => n.id === 'n5')?.status === 'crashed' &&
            snap.nodes.find((n) => n.id === 'n4')?.status === 'crashed' &&
            onlineNodes.length >= 1 &&
            snap.metrics.currentLeaderId === 'n3' &&
            snap.protocolState.leaderElectedAfterLastCrash &&
            onlineNodes.every((n) => n.leaderId === 'n3')
          );
        },
      },
    ],
    setup: (engine) => {
      engine.loadPreset('mesh');
    },
    buildSummary: (snap) => {
      const leader = snap.nodes.find((n) => n.id === snap.metrics.currentLeaderId);
      const onlineCount = snap.nodes.filter((n) => n.status === 'online').length;
      return {
        whatHappened: `Despite ${snap.metrics.crashesCount} server crash(es), the ${onlineCount} surviving nodes converged on ${
          leader ? `${leader.label} (P${leader.priority})` : 'no leader'
        } across ${snap.metrics.electionsCompleted} completed election(s).`,
        whyItHappened:
          'Because surviving servers remained mutually reachable and detected missed heartbeats, the Bully protocol eliminated crashed candidates and reached unanimous agreement on the highest surviving priority.',
        importantEvents: pickImportantEvents(snap),
      };
    },
  },
  {
    id: 'data-replication',
    missionNumber: '04',
    category: 'DATA REPLICATION',
    categoryAccent: 'cyan',
    title: 'Keeping Replicas in Sync',
    difficulty: 'Intermediate',
    duration: '5 min',
    objective: 'Understand leader-based replication and consistency.',
    shortExplanation:
      'Writes arrive at a Primary server first and are replicated to backup Replica servers. Different link latencies mean closer replicas catch up sooner than distant replicas.',
    initialSetup: {
      summary: 'Client → Primary-1 → Replica-1 (120ms) & Replica-2 (380ms)',
      devices: ['Client-1', 'Primary-1 (App)', 'Replica-1 (Replica)', 'Replica-2 (Replica)'],
      linksNote: 'Asymmetric replication latencies (120ms vs 380ms)',
    },
    steps: [
      {
        id: 'observe',
        title: 'Step 1: Inspect the replication topology',
        task: 'Notice Replica-1 has a 120ms link while Replica-2 has a slower 380ms link.',
        explanation: 'Asymmetric latency creates temporary lag between replicas.',
        actionHint: 'Click Next Step after inspecting latencies.',
        isCompleted: (snap) => snap.nodes.length >= 4,
      },
      {
        id: 'start',
        title: 'Step 2: Start simulation',
        task: 'Press Start in the top bar.',
        explanation: 'Activates the discrete-event clock for client writes and replication.',
        actionHint: 'Start the simulation.',
        quickActionLabel: 'Start Simulation',
        isCompleted: (snap) => snap.runStatus === 'running' || snap.simTimeMs > 0,
      },
      {
        id: 'write',
        title: 'Step 3: Send a client WRITE to Primary-1',
        task: 'Select Client-1 and send a WRITE request to Primary-1.',
        explanation: 'Primary-1 receives the authoritative write before forwarding to backups.',
        actionHint: 'Deliver a DATA/WRITE message from Client-1 to Primary-1.',
        quickActionLabel: 'Send Client WRITE',
        isCompleted: (snap) =>
          (snap.protocolState.deliveredByPairAndKind['c1->s1:DATA'] ?? 0) >= 1,
      },
      {
        id: 'replicate',
        title: 'Step 4: Replicate state to both backups',
        task: 'From Primary-1, send DATA to Replica-1 and Replica-2 and watch arrival order.',
        explanation: 'Replica-1 receives the update 260ms earlier than Replica-2 due to link latency.',
        actionHint: 'Send DATA from Primary-1 to both Replica-1 and Replica-2.',
        quickActionLabel: 'Replicate to Replica-1 & 2',
        isCompleted: (snap, stepBaseline) => {
          const rep1Delivered =
            (snap.protocolState.deliveredByPairAndKind['s1->r1:DATA'] ?? 0) >= 1;
          const rep2Delivered =
            (snap.protocolState.deliveredByPairAndKind['s1->r2:DATA'] ?? 0) >= 1;
          if (!rep1Delivered || !rep2Delivered) return false;
          if (!stepBaseline) return true;
          return (
            (snap.protocolState.deliveredByPairAndKind['s1->r1:DATA'] ?? 0) >
              (stepBaseline.protocolState.deliveredByPairAndKind['s1->r1:DATA'] ?? 0) &&
            (snap.protocolState.deliveredByPairAndKind['s1->r2:DATA'] ?? 0) >
              (stepBaseline.protocolState.deliveredByPairAndKind['s1->r2:DATA'] ?? 0)
          );
        },
      },
    ],
    setup: (engine) => {
      engine.clearNetwork();
      const client = engine.addNode({
        id: 'c1',
        label: 'Client-1',
        deviceType: 'client',
        priority: 10,
        position: { x: 60, y: 190 },
      });
      const primary = engine.addNode({
        id: 's1',
        label: 'Primary-1',
        deviceType: 'app_server',
        priority: 50,
        position: { x: 290, y: 190 },
      });
      const rep1 = engine.addNode({
        id: 'r1',
        label: 'Replica-1',
        deviceType: 'replica_server',
        priority: 30,
        position: { x: 530, y: 90 },
      });
      const rep2 = engine.addNode({
        id: 'r2',
        label: 'Replica-2',
        deviceType: 'replica_server',
        priority: 20,
        position: { x: 530, y: 290 },
      });
      engine.addLink(client.id, primary.id, 100, 0);
      engine.addLink(primary.id, rep1.id, 120, 0);
      engine.addLink(primary.id, rep2.id, 380, 0);
    },
    buildSummary: (snap) => ({
      whatHappened: `Primary-1 received the client write and replicated updates to both Replica-1 and Replica-2 (${snap.metrics.messagesDelivered} total delivered messages over ${snap.simTimeMs}ms).`,
      whyItHappened:
        'Replica-1 synced first over its 120ms link while Replica-2 lagged behind over its 380ms link, demonstrating replication lag before eventual convergence.',
      importantEvents: pickImportantEvents(snap),
    }),
  },
  {
    id: 'fault-tolerance-partition',
    missionNumber: '05',
    category: 'FAULT TOLERANCE',
    categoryAccent: 'pink',
    title: 'Survive a Network Partition',
    difficulty: 'Intermediate',
    duration: '6 min',
    objective:
      'Observe how a distributed system behaves when communication between groups is interrupted.',
    shortExplanation:
      'When links between two groups of servers break, each side can no longer hear the other. Messages drop across the cut until the partition is healed.',
    initialSetup: {
      summary: '5 servers in a Full Mesh ready for partition testing',
      devices: ['Node-1 (P10)', 'Node-2 (P20)', 'Node-3 (P30)', 'Node-4 (P40)', 'Node-5 (P50)'],
      linksNote: '10 links spanning left and right canvas groups',
    },
    steps: [
      {
        id: 'start-elect',
        title: 'Step 1: Start simulation & elect a leader',
        task: 'Run the simulation and elect a healthy leader before partitioning.',
        explanation: 'Having an active leader makes partition side effects immediately visible.',
        actionHint: 'Start simulation and elect an initial leader.',
        quickActionLabel: 'Start & Elect Leader',
        isCompleted: (snap) =>
          snap.metrics.currentLeaderId !== null && snap.metrics.electionsCompleted >= 1,
      },
      {
        id: 'partition',
        title: 'Step 2: Trigger a Network Partition',
        task: 'Click Network Partition in the left Device Palette to sever cross-group links.',
        explanation: 'Disabled links turn dashed red and block all packets crossing the split.',
        actionHint: 'Partition the network so at least one link is disabled.',
        quickActionLabel: 'Partition Network',
        isCompleted: (snap) =>
          snap.links.some((l) => !l.enabled) && snap.protocolState.hasPartitioned,
      },
      {
        id: 'observe-drops',
        title: 'Step 3: Observe dropped cross-partition traffic',
        task: 'Send a message across the partition (or observe missed heartbeats dropping).',
        explanation: 'The simulation logs MESSAGE_DROPPED and displays ✕ DROP indicators.',
        actionHint: 'Send a message across the severed link while partitioned to observe a drop.',
        quickActionLabel: 'Send Cross-Partition PING',
        isCompleted: (snap, stepBaseline) => {
          const minDropped = stepBaseline
            ? stepBaseline.protocolState.droppedSinceLastPartition + 1
            : 1;
          return (
            snap.protocolState.hasPartitioned &&
            snap.links.some((l) => !l.enabled) &&
            snap.protocolState.droppedSinceLastPartition >= minDropped
          );
        },
      },
      {
        id: 'heal',
        title: 'Step 4: Heal the partition',
        task: 'Click Heal Partition in the left palette to reconnect severed links.',
        explanation: 'Once connectivity returns, servers re-establish a single leader.',
        actionHint: 'Heal all disconnected links after observing the partition.',
        quickActionLabel: 'Heal Partition',
        isCompleted: (snap) =>
          snap.links.length > 0 &&
          snap.links.every((l) => l.enabled) &&
          snap.protocolState.hasPartitioned &&
          snap.protocolState.droppedSinceLastPartition >= 1,
      },
    ],
    setup: (engine) => {
      engine.loadPreset('mesh');
    },
    buildSummary: (snap) => {
      const leader = snap.nodes.find((n) => n.id === snap.metrics.currentLeaderId);
      return {
        whatHappened: `The cluster was split across severed links, recording ${snap.metrics.messagesDropped} dropped message(s), and later healed back to full connectivity with ${
          leader ? `${leader.label} (P${leader.priority})` : 'no leader'
        } coordinating.`,
        whyItHappened:
          'While partitioned, nodes could not route packets across disconnected links. Healing restored paths and allowed Bully heartbeats/elections to unify leadership.',
        importantEvents: pickImportantEvents(snap),
      };
    },
  },
  {
    id: 'recovery-restart',
    missionNumber: '06',
    category: 'RECOVERY',
    categoryAccent: 'mint',
    title: 'Bring the Server Back',
    difficulty: 'Advanced',
    duration: '6 min',
    objective: 'Understand how a restarted node catches up.',
    shortExplanation:
      'When a crashed high-priority server restarts, it re-enters the cluster, initiates an election, and forces the temporary leader to step down.',
    initialSetup: {
      summary: '5 servers in a Full Mesh for crash and restart recovery',
      devices: ['Node-1 (P10)', 'Node-2 (P20)', 'Node-3 (P30)', 'Node-4 (P40)', 'Node-5 (P50)'],
      linksNote: '10 full-mesh links',
    },
    steps: [
      {
        id: 'elect',
        title: 'Step 1: Start & elect Node-5 (P50)',
        task: 'Start simulation and elect Node-5 as initial green LEADER.',
        explanation: 'Node-5 holds the highest priority (P50).',
        actionHint: 'Start simulation and elect Node-5.',
        quickActionLabel: 'Start & Elect Node-5',
        isCompleted: (snap) => snap.metrics.currentLeaderId === 'n5',
      },
      {
        id: 'crash',
        title: 'Step 2: Crash Node-5',
        task: 'Select Node-5 and click Crash Node.',
        explanation: 'Node-5 powers down and stops sending heartbeats.',
        actionHint: 'Crash Node-5.',
        quickActionLabel: 'Crash Node-5',
        isCompleted: (snap) =>
          snap.nodes.find((n) => n.id === 'n5')?.status === 'crashed' &&
          snap.protocolState.lastCrashNodeId === 'n5',
      },
      {
        id: 'failover',
        title: 'Step 3: Wait for replacement leader (Node-4)',
        task: 'Wait ~2.5s until Node-4 (P40) takes over as green LEADER.',
        explanation: 'Surviving followers detect timeout and elect Node-4.',
        actionHint: 'Wait for a replacement leader to be elected.',
        isCompleted: (snap) =>
          snap.nodes.find((n) => n.id === 'n5')?.status === 'crashed' &&
          snap.metrics.crashesCount >= 1 &&
          snap.metrics.currentLeaderId === 'n4' &&
          snap.protocolState.leaderElectedAfterLastCrash,
      },
      {
        id: 'restart',
        title: 'Step 4: Restart Node-5 & observe recovery',
        task: 'Select crashed Node-5 and click Restart Node.',
        explanation: 'Node-5 comes back online, starts an election, and reclaims leadership from Node-4.',
        actionHint: 'Restart Node-5 and wait for it to reclaim leadership.',
        quickActionLabel: 'Restart Node-5',
        isCompleted: (snap) =>
          snap.nodes.find((n) => n.id === 'n5')?.status === 'online' &&
          snap.protocolState.lastRestartNodeId === 'n5' &&
          snap.metrics.currentLeaderId === 'n5' &&
          snap.protocolState.leaderElectedAfterLastRestart,
      },
    ],
    setup: (engine) => {
      engine.loadPreset('mesh');
    },
    buildSummary: (snap) => ({
      whatHappened: `Node-5 led the cluster, crashed (${snap.metrics.crashesCount} crash), failed over to Node-4, and then restarted to reclaim leadership (${snap.metrics.leaderChanges} total leader changes).`,
      whyItHappened:
        'A restarted node initializes as a follower and triggers a Bully election. Because Node-5 (P50) outranks Node-4 (P40), Node-4 stepped down upon receiving Node-5’s COORDINATOR announcement.',
      importantEvents: pickImportantEvents(snap),
    }),
  },
];

export function getExperimentById(id: string | null): ExperimentDefinition {
  return (
    STRUCTURED_EXPERIMENTS.find((e) => e.id === id) ?? STRUCTURED_EXPERIMENTS[1]
  );
}
