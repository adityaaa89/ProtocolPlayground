# Protocol Playground

An interactive, browser-based distributed systems simulator powered by a deterministic discrete-event engine and a retro pixel-art visual workspace.

Build virtual server-and-client topologies, inject crashes, packet loss, and network partitions, watch real simulation events drive live packet travel, and learn core distributed concepts through guided scenarios.

---

## Live Demo

- **Live Demo:** `<LIVE_DEMO_URL>` *(deployment link placeholder)*
- **Source Repository:** `<GITHUB_REPO_URL>`

---

## Screenshots & Demo

> Replace these placeholders with captured screenshots or an animated GIF once hosted.

- `[Screenshot Placeholder: Landing Page & Mode Selection]`
- `[GIF Placeholder: 5-Server Bully Leader Election, Crash Failover & Recovery]`
- `[Screenshot Placeholder: Free Playground Canvas, Inspector & Event Timeline]`

---

## Key Features

- **Two Distinct Experiences**
  - **Free Playground:** Interactive network builder with drag-and-drop or click-to-place virtual devices (`Application Server`, `Database Server`, `Replica Server`, `Client`, `User Request Generator`), handle-drag or two-click linking, preset topologies (`Ring`, `Star`, `Fully Connected`), and `localStorage` topology save/restore.
  - **Structured Experiments:** Six guided, state-verified missions spanning Network Communication, Leader Election, Consensus Under Failure, Data Replication Latency, Network Partitions, and Crash Recovery—each with an intro briefing, step-by-step verification against live engine state, repeat/reset controls, and a post-run summary.
- **Deterministic Simulation Clock & Controls**
  - `Start`, `Pause`, discrete single-event `Step`, `Reset`, speed multipliers (`0.5x`, `1x`, `2x`, `4x`), and a visual packet pacing toggle (`Packets: 1x` real-time vs. `Packets: 0.25x` slow-motion inspection).
- **Real-Time Event-Driven Visuals**
  - Moving pixel packets scaled by link latency and speed, delivery flash animations, link/node drop indicators with exact drop reasons (`packet loss`, `link disconnected`, `target crashed`, `no onward route`, `hop limit exceeded`), crashed chassis states, and election/leader indicators.
- **Fault Injection & Observability**
  - Crash/restart individual nodes, adjust per-link latency (`10ms–5000ms` in engine, `10ms–1500ms` slider) and packet drop probability (`0%–100%`), toggle individual links, or partition/heal the cluster by canvas layout.
  - Collapsible bottom telemetry panel with filterable **Event Timeline** (`ALL`, `ELECTION`, `MSG`, `FAULT`, `SYS`), **Packet Activity** (active in-flight packets + ETAs), and **Metrics** (delivery rate, last election duration, leader shifts, crashes, per-device TX/RX).

---

## Architecture Overview

```mermaid
flowchart TD
    UI["User Interface (Pages, Canvas, Inspector, Bottom Panel)"]
    Store["Simulation Store (Zustand: useSimulationStore & frameClock)"]
    Engine["Simulation Engine (SimulationEngine.ts)"]
    Queue["Event Queue (Min-Heap ordered by simTimeMs, sequence)"]
    Protocol["Protocol Logic (Bully Election & Multi-Hop Dijkstra Routing)"]
    Events["Simulation Events (Display Log, Milestone History, Protocol State)"]
    Visuals["UI Visualization (React Flow Nodes & Direct-SVG Packet Animation)"]

    UI --> Store
    Store --> Engine
    Engine --> Queue
    Queue --> Protocol
    Protocol --> Events
    Events --> Store
    Store --> Visuals
```

The simulation core under [`src/simulation-engine/`](src/simulation-engine/) is pure TypeScript with zero React or DOM dependencies, allowing headless testing via Vitest and deterministic stepping independent of the UI.

---

## Simulation Engine Explanation

### Deterministic Discrete-Event Execution

1. **Ordered Min-Heap Scheduler ([`EventQueue.ts`](src/simulation-engine/EventQueue.ts)):** Every scheduled hop delivery (`DELIVER_HOP`) and protocol timer (`BULLY_TIMER`) is pushed into a binary min-heap ordered by `(simTimeMs, sequence)`. Simultaneous events always resolve in deterministic FIFO sequence order.
2. **Reproducible PRNG ([`SeededRng.ts`](src/simulation-engine/SeededRng.ts)):** Probabilistic link packet drops use a seeded Mulberry32 generator (`new SimulationEngine(seed)`), resetting cleanly on `reset()` and `clearAll()`.
3. **Virtual Clock & Speed Scaling ([`SimulationEngine.ts`](src/simulation-engine/SimulationEngine.ts), [`useSimulationStore.ts`](src/store/useSimulationStore.ts)):** While running, `requestAnimationFrame` clamps wall-clock deltas (`<= 80ms`) and advances virtual time via `engine.advanceBy(clampedWall * speed * visualPace)`. Discrete `step()` pops and executes exactly one queued event at a time.
4. **Multi-Hop Routing & Loop Guards:** `sendMessage()` delivers over an enabled direct link or computes the lowest-latency online path via Dijkstra (`findNextHop()`), re-evaluating onward paths at intermediate relays with a hop-limit guard (`hops` capped at `max(16, nodes.size * 2)`) and validated link latency bounds (`10ms–5000ms`).
5. **Separated Log Retention & Validation State:** Display events (`snapshot.events`) are bounded to the latest `1,000` entries, while milestone history (`snapshot.milestoneEvents`, capped at `500`) and monotonic `snapshot.protocolState` track crash/restart sequences, partition flags, multi-hop deliveries, and per-pair deliveries so guided experiment validation never breaks if chatty packet traffic rotates out of the display timeline.

### Decoupled 60fps Packet Animation via `frameClock`

Rendering animated packets directly through React state on every animation frame would force full tree reconciliation at 60Hz. Instead, Protocol Playground decouples visual interpolation from React state:

1. **Snapshot Throttling ([`useSimulationStore.ts`](src/store/useSimulationStore.ts)):** `tick(wallDeltaMs)` updates Zustand (`set(...)`) only when a new simulation event is emitted, the in-flight packet set changes, or simulated time crosses a `200ms` bucket boundary. `SimulationEngine.getSnapshot()` also performs structural caching so unchanged `VirtualNode`, `NetworkLink`, and log arrays preserve object identity for memoized components (`ServerNode`, `NetworkEdge`).
2. **Direct DOM Transform Channel ([`frameClock.ts`](src/store/frameClock.ts) & [`NetworkEdge.tsx`](src/components/canvas/NetworkEdge.tsx)):** Every animation frame during playback, `tick()` calls `publishFrameClock(engine.getExactSimTimeMs())`. Each active `NetworkEdge` subscribes via `subscribeFrameClock()` and computes packet interpolation `t = (simTime - sentAt) / (deliverAt - sentAt)` to mutate `<g>` SVG `transform="translate(x, y)"` attributes directly in place—producing smooth, latency-accurate packet motion without triggering React re-renders.

---

## Technology Stack

Verified directly against [`package.json`](package.json):

| Layer | Technology | Version |
| :--- | :--- | :--- |
| UI Framework | React & React DOM | `^19.1.0` |
| Language | TypeScript | `~5.8.3` |
| Build Tooling | Vite (`@vitejs/plugin-react`) | `7.3.8` / `^4.4.1` |
| Network Canvas | `@xyflow/react` | `^12.6.0` |
| State Management | Zustand | `^5.0.5` |
| Styling & Icons | Tailwind CSS (`@tailwindcss/vite`), `lucide-react` | `^4.1.7`, `^0.511.0` |
| Testing | Vitest | `^3.1.4` |

---

## Installation

**Prerequisites:** Node.js (LTS recommended) and `npm`.

```bash
git clone <GITHUB_REPO_URL>
cd SentinalNetwork
npm install
```

---

## Development Commands

| Command | Script | Description |
| :--- | :--- | :--- |
| `npm run dev` | `vite` | Starts the local development server (default `http://localhost:5173/`). |
| `npm run build` | `tsc -b && vite build` | Type-checks with TypeScript project references and bundles production assets into `dist/`. |
| `npm run preview` | `vite preview` | Serves the compiled `dist/` production bundle locally for inspection. |

---

## Testing Instructions

All simulation, protocol, clock/speed, network builder, Free Playground, and Structured Experiment validation tests run headlessly with Vitest:

```bash
# Single run across all test suites (currently 8 test files, 39 tests)
npm test

# Interactive watch mode during development
npm run test:watch
```

Test suites live under [`src/simulation-engine/__tests__/`](src/simulation-engine/__tests__/):
- `SimulationEngine.test.ts` — delivery, latency, drops, multi-hop routing, P0 regression guards, and snapshot reference reuse
- `BullyElection.test.ts` — priority uniqueness, Bully election, crash failover, node restart reclamation, link toggles
- `ClockAndSpeed.test.ts` — virtual clock scaling (`0.5x–4x` and `visualPace`)
- `NetworkBuilder.test.ts` — adding/removing nodes, links, and presets
- `FreePlayground.test.ts` — custom device types, partitioning, and save/load persistence
- `GuidedOnboarding.test.ts` — onboarding step progression state
- `StructuredExperiments.test.ts` — all 6 structured mission workflows and strict step validators
- `MvpEndToEndFlow.test.ts` — end-to-end store lifecycle checks
- `RaftProtocol.test.ts` — 7-stage incremental Raft protocol unit and safety tests (`RequestVote`, `AppendEntries`, log consistency, quorum, partitions, reconciliation)
- `FaultTrace.test.ts` — deterministic JSON fault trace export, schema validation, and replay tests
- `ChaosSuite.test.ts` — 60-seed deterministic chaos testing across Bully and live Raft scenarios

---

## Current Protocol Implementation Status

| Capability | Status | Details in Current Engine |
| :--- | :--- | :--- |
| **Bully Leader Election** | **Implemented** | Implemented via `BullyProtocolDriver` (`ELECTION` → `OK` → `COORDINATOR` flow, periodic `HEARTBEAT`s, float-drift-safe `HEARTBEAT_TIMEOUT` failover, leader-deletion failover, and higher-priority restart reclamation). |
| **Raft Consensus** | **Implemented** | Implemented separately via `RaftProtocolDriver` (`Follower`/`Candidate`/`Leader`, terms, `votedFor`, randomized simulated election timeouts `[900, 1600]ms`, `REQUEST_VOTE`, `APPEND_ENTRIES` heartbeats & log replication, `commitIndex`, majority quorum, `prevLogIndex`/`prevLogTerm` log consistency checks, leader failure reelection, and partition reconciliation). Exposed alongside Bully in the workspace protocol selector. |
| **Multi-Hop Routing & Faults** | **Implemented** | Shortest-latency Dijkstra forwarding (`findNextHop`), hop-limit protection, node crash/restart, probabilistic packet loss, link disable/reconnect, and left/right partition/heal. |
| **PING / PONG Health Checks** | **Implemented** | Delivering a `PING` automatically dispatches a `PONG` reply back to the sender. |
| **Ring Election** | **Not Implemented** | `'ring'` exists in URL/trace metadata types and as a visual *Ring* graph topology preset, but is not exposed in the protocol selector and falls back to Bully execution. |
| **Client `READ` & Request Generator** | **Experimental / UI-Driven** | In Raft mode, `Replicate` and `DATA` payloads sent to the Raft leader replicate via `AppendEntries`; `READ` queries and `User Request Generator` remain one-way traffic triggers rather than linearizable read-index state-machine queries. |
| **`db_server` & `replica_server` Roles** | **Visual Archetypes Only** | All server `deviceType` variants participate identically in Bully and Raft quorum calculations (`client` and `request_generator` nodes are excluded from elections/voting). |

---

## Raft Assumptions & Limitations

- **Static Quorum Membership:** Majority quorum (`Math.floor(N / 2) + 1`) is computed from the current set of configured server devices (`app_server`, `db_server`, `replica_server`). Joint consensus (`C_old,new`) configuration changes during live log replication are not modeled; adding/removing servers changes `N` immediately.
- **Timing Assumptions:** Default simulated Raft timings (`raftHeartbeatIntervalMs = 250ms`, `raftElectionTimeoutMinMs = 900ms`, `raftElectionTimeoutMaxMs = 1600ms`) assume healthy links have latencies meaningfully lower than election timeout bounds; artificially setting link latencies above `~800ms` will intentionally induce repeated re-elections.
- **Command Submission & Reads:** Writes (`submitRaftCommand` or `DATA` delivered to the active leader) are rejected on non-leader nodes with a warning rather than automatically forwarded/redirected from clients. Read-only linearizability (`ReadIndex` / lease reads) and log compaction/snapshotting are not implemented.
- **In-Memory Persistence Model:** Crashed nodes preserve `currentTerm`, `votedFor`, and `log[]` in simulated memory across crashes/restarts; deleting a node (`removeNode`) permanently removes it from the topology.

---

## Known Limitations

- **Bully Split-Brain & Edge Cases:** `OK` handling does not validate `epoch`, non-leader higher-priority nodes reset their heartbeat timeout on lower-priority heartbeats, and `getSnapshot()` reports a single `metrics.currentLeaderId` (Bully is not partition-tolerant, unlike Raft quorum).
- **Direct-Link Routing Preference:** `sendMessage()` prioritizes an enabled direct link over a potentially lower-latency multi-hop path.
- **Session Persistence Scope:** Free Playground persistence uses a single browser `localStorage` key (`pp-saved-network-config`) rather than named slots, and refreshing directly on `#/workspace` falls back to the default sandbox mesh rather than restoring mid-run in-memory state.
- **UI & Tooling Coverage:** Current automated tests cover the simulation engine, store, chaos properties, and guided experiment state logic via Vitest; DOM/browser E2E tests (e.g., Playwright) and ESLint are not configured yet.

---

## Roadmap

1. **Ring Protocol Implementation:** Add a `RingProtocolDriver` (token/election ring message passing) behind `ProtocolDriver` and enable `'ring'` in the protocol selector.
2. **Linearizable Reads & Background Traffic:** Add `ReadIndex` / state-machine KV read responses for Raft and an engine-scheduled `WORKLOAD_TICK` generator for `request_generator`.
3. **Bully Split-Brain Visibility & Snapshot Compaction:** Expose multi-leader partition status (`leaderIds[]`) in snapshots and optional Raft log snapshotting/install-snapshot RPCs.
4. **Browser E2E Verification:** Add ESLint and Playwright smoke tests alongside GitHub Actions CI.

---

## License

License not yet assigned. Add a `LICENSE` file (for example, MIT) before public distribution.
