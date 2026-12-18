import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Compass,
  Crown,
  Play,
  Shield,
  Zap,
} from 'lucide-react';
import { PixelBorder, PixelButton } from '../components/ui';
import { useSimulationStore } from '../store/useSimulationStore';

const BULLY_HIGHLIGHTS = [
  'Watch ELECTION, OK, and COORDINATOR packets move across a 5-server mesh',
  'See how servers use numeric priority (P10–P50) so Node-5 wins leadership',
  'Crash the Leader with 1 click and watch automatic timeout failover to Node-4',
];

const RAFT_HIGHLIGHTS = [
  'Randomized simulated election timers race until 3/5 servers vote in a leader',
  'Client write ("SET cluster=ready") replicates across followers and commits on quorum',
  'Automatic leader crash at 3600ms triggers Term 2 election with committed log preserved',
];

export function LiveDemoSelectionPage() {
  const hasActiveSession = useSimulationStore((s) => s.hasActiveSession);
  const navigateToLanding = useSimulationStore((s) => s.navigateToLanding);
  const navigateToExperiments = useSimulationStore((s) => s.navigateToExperiments);
  const resumeWorkspace = useSimulationStore((s) => s.resumeWorkspace);
  const launchLiveDemo = useSimulationStore((s) => s.launchLiveDemo);
  const launchRaftDemo = useSimulationStore((s) => s.launchRaftDemo);

  return (
    <div className="min-h-screen w-full flex flex-col bg-pixel-space text-slate-100">
      {/* Header */}
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 pt-5 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#252c45]/70">
        <div className="flex items-center gap-3">
          <PixelButton variant="neutral" size="sm" onClick={navigateToLanding}>
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </PixelButton>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 flex items-center justify-center bg-[#0d1220] border-2 border-[#38bdf8]/70 font-pixel text-xs text-[#38bdf8]">
              PP
            </div>
            <span className="font-pixel text-xs sm:text-sm text-slate-100 tracking-wide">
              PROTOCOL PLAYGROUND
            </span>
          </div>
        </div>

        {hasActiveSession && (
          <PixelButton variant="cyan" size="sm" onClick={resumeWorkspace}>
            <span>Resume Current Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </PixelButton>
        )}
      </header>

      {/* Main Demo Selector */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 sm:py-12 flex flex-col justify-center gap-8">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <p className="font-pixel text-[10px] text-[#38bdf8] uppercase tracking-widest">
            INTERACTIVE LIVE DEMOS // ZERO SETUP
          </p>
          <h1 className="font-pixel text-2xl sm:text-3xl text-slate-100">
            CHOOSE A LIVE DEMO
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
            Both demos run directly on the discrete-event simulation engine with a
            preconfigured 5-server mesh network and step-by-step live commentary.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* DEMO 1: BULLY LEADER ELECTION */}
          <PixelBorder
            accent="cyan"
            className="p-6 bg-[#0b0e17]/95 flex flex-col justify-between gap-5 shadow-[4px_4px_0_#000]"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 flex items-center justify-center bg-[#0c2130] border-2 border-[#38bdf8] text-[#38bdf8] shrink-0">
                    <Zap className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="font-pixel text-[10px] text-[#38bdf8] uppercase block">
                      DEMO 01 // LEADER ELECTION
                    </span>
                    <h2 className="font-pixel text-base sm:text-lg text-slate-100">
                      Bully Election &amp; Failover
                    </h2>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold border border-[#34f59a]/60 bg-[#34f59a]/10 text-[#34f59a]">
                  <Shield className="w-3 h-3" />
                  <span>Beginner</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-300">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#06070d] border border-[#252c45]">
                  <Clock className="w-3 h-3 text-[#38bdf8]" />
                  <span>~1 min • Interactive Crash</span>
                </span>
                <span className="px-2 py-0.5 bg-[#06070d] border border-[#252c45]">
                  5 Servers • Mesh Topology
                </span>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                Ideal if you are new to distributed systems. Servers compare unique numeric
                priorities to pick a coordinator, then detect leader outages via missed
                heartbeats.
              </p>

              <div className="p-3 bg-[#06070d] border border-[#1e263d] space-y-2">
                <p className="text-[10px] font-bold uppercase text-[#38bdf8] tracking-wider">
                  What you will see
                </p>
                <ul className="space-y-1.5 text-xs text-slate-300">
                  {BULLY_HIGHLIGHTS.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#34f59a] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="pt-3 border-t border-[#252c45] flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-400">
                Starts at <strong className="text-slate-200">0.25x slow-motion</strong>
              </span>
              <PixelButton
                variant="cyan"
                size="md"
                onClick={launchLiveDemo}
                className="font-pixel text-xs"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start Bully Demo</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </PixelButton>
            </div>
          </PixelBorder>

          {/* DEMO 2: RAFT CONSENSUS */}
          <PixelBorder
            accent="yellow"
            className="p-6 bg-[#0b0e17]/95 flex flex-col justify-between gap-5 shadow-[4px_4px_0_#000]"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 flex items-center justify-center bg-[#231d08] border-2 border-[#fde047] text-[#fde047] shrink-0">
                    <Crown className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="font-pixel text-[10px] text-[#fde047] uppercase block">
                      DEMO 02 // CONSENSUS &amp; REPLICATION
                    </span>
                    <h2 className="font-pixel text-base sm:text-lg text-slate-100">
                      Raft in Action
                    </h2>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold border border-[#fde047]/65 bg-[#fde047]/10 text-[#fde047]">
                  <Shield className="w-3 h-3" />
                  <span>Intermediate</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-300">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#06070d] border border-[#252c45]">
                  <Clock className="w-3 h-3 text-[#fde047]" />
                  <span>~1 min • Automated Trace</span>
                </span>
                <span className="px-2 py-0.5 bg-[#06070d] border border-[#252c45]">
                  5 Servers • Fixed Seed 42
                </span>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                See real Raft consensus end to end: majority quorum elections, replicated
                write entries (<code className="text-[#fde047]">PENDING</code> →{' '}
                <code className="text-[#38bdf8]">COMMITTED</code>), and Term 2 crash
                recovery.
              </p>

              <div className="p-3 bg-[#06070d] border border-[#1e263d] space-y-2">
                <p className="text-[10px] font-bold uppercase text-[#fde047] tracking-wider">
                  What you will see
                </p>
                <ul className="space-y-1.5 text-xs text-slate-300">
                  {RAFT_HIGHLIGHTS.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#34f59a] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="pt-3 border-t border-[#252c45] flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-400">
                Reproducible via <strong className="text-slate-200">Seed 42</strong>
              </span>
              <PixelButton
                variant="yellow"
                size="md"
                onClick={launchRaftDemo}
                className="font-pixel text-xs"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start Raft Demo</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </PixelButton>
            </div>
          </PixelBorder>
        </div>

        {/* Footer guidance link to structured experiments */}
        <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-400">
          <span>Looking for step-by-step hands-on labs instead?</span>
          <PixelButton variant="pink" size="xs" onClick={navigateToExperiments}>
            <Compass className="w-3.5 h-3.5" />
            <span>Browse All 6 Structured Experiments</span>
          </PixelButton>
        </div>
      </main>
    </div>
  );
}
