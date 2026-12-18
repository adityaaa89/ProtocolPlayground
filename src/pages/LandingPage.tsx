import { ArrowRight, Compass, Crown, MessageSquare, Play, ShieldAlert } from 'lucide-react';
import { PixelBorder, PixelButton, PixelCursorField, PixelStar } from '../components/ui';
import { useSimulationStore } from '../store/useSimulationStore';

function PixelServerClusterArt() {
  return (
    <div className="relative w-full max-w-md mx-auto select-none" aria-hidden="true">
      <PixelBorder
        accent="muted"
        className="p-5 bg-[#080b14]/90 overflow-hidden"
      >
        {/* Subtle corner pixel stars */}
        <PixelStar size={10} color="#fde047" className="absolute top-3 right-3 opacity-75" />
        <PixelStar size={8} color="#ff4fa3" className="absolute bottom-4 left-4 opacity-60" />

        {/* Animated SVG topology backdrop inside preview frame */}
        <div className="relative h-56 sm:h-64 w-full">
          <svg
            viewBox="0 0 360 220"
            className="absolute inset-0 w-full h-full"
            fill="none"
          >
            {/* Dashed animated links */}
            <line
              x1="180"
              y1="52"
              x2="78"
              y2="168"
              stroke="#34f59a"
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeDasharray="6 6"
              className="animate-dash-flow"
            />
            <line
              x1="180"
              y1="52"
              x2="282"
              y2="168"
              stroke="#ff4fa3"
              strokeOpacity="0.5"
              strokeWidth="2"
              strokeDasharray="6 6"
              className="animate-dash-flow"
            />
            <line
              x1="78"
              y1="168"
              x2="282"
              y2="168"
              stroke="#38bdf8"
              strokeOpacity="0.35"
              strokeWidth="2"
              strokeDasharray="6 6"
              className="animate-dash-flow"
            />

            {/* Traveling pixel packets */}
            <rect width="7" height="7" fill="#34f59a" stroke="#06070d" strokeWidth="1.5">
              <animateMotion
                dur="2.8s"
                repeatCount="indefinite"
                path="M176,48 L74,164"
              />
            </rect>
            <rect width="7" height="7" fill="#ff4fa3" stroke="#06070d" strokeWidth="1.5">
              <animateMotion
                dur="3.2s"
                repeatCount="indefinite"
                path="M278,164 L176,48"
              />
            </rect>
            <rect width="6" height="6" fill="#fde047" stroke="#06070d" strokeWidth="1.5">
              <animateMotion
                dur="3.6s"
                repeatCount="indefinite"
                path="M74,164 L278,164"
              />
            </rect>
          </svg>

          {/* Top Floating Pixel Leader Server */}
          <div className="absolute left-1/2 -translate-x-1/2 top-2 w-40 bg-[#0d1d17] border-2 border-[#34f59a] px-2.5 py-2 shadow-[3px_3px_0_#000] animate-float-slow">
            <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-[#1d3f31]">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 bg-[#34f59a] shadow-[0_0_6px_#34f59a]" />
                <span className="font-pixel text-[10px] text-slate-100">SRV-01</span>
              </div>
              <span className="text-[9px] font-bold text-[#34f59a]">LEADER</span>
            </div>
            <div className="flex items-center justify-between pt-1.5">
              <div className="flex gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="w-[3px] h-2.5 bg-[#1f4234]" />
                ))}
              </div>
              <span className="text-[9px] text-slate-300 tabular-nums">HB: 800ms</span>
            </div>
          </div>

          {/* Bottom-Left Floating Follower Server */}
          <div className="absolute left-1.5 sm:left-4 bottom-2 w-[45%] sm:w-36 bg-[#101526] border-2 border-[#333d5c] px-2 sm:px-2.5 py-2 shadow-[3px_3px_0_#000] animate-float-delayed">
            <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-[#252c45]">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 bg-[#34f59a]" />
                <span className="font-pixel text-[10px] text-slate-100">SRV-02</span>
              </div>
              <span className="text-[9px] text-slate-400">P20</span>
            </div>
            <div className="flex items-center justify-between pt-1.5">
              <div className="flex gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="w-[3px] h-2.5 bg-[#202942]" />
                ))}
              </div>
              <span className="text-[9px] text-[#38bdf8]">FOLLOWER</span>
            </div>
          </div>

          {/* Bottom-Right Floating Election Server */}
          <div className="absolute right-1.5 sm:right-4 bottom-2 w-[45%] sm:w-36 bg-[#191124] border-2 border-[#ff4fa3]/85 px-2 sm:px-2.5 py-2 shadow-[3px_3px_0_#000] animate-float-slow">
            <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-[#3a1f36]">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 bg-[#fde047] animate-pulse" />
                <span className="font-pixel text-[10px] text-slate-100">SRV-03</span>
              </div>
              <span className="text-[9px] text-[#ff7ec0]">P30</span>
            </div>
            <div className="flex items-center justify-between pt-1.5">
              <div className="flex gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="w-[3px] h-2.5 bg-[#2f1a33]" />
                ))}
              </div>
              <span className="text-[9px] text-[#ff7ec0]">ELECTION</span>
            </div>
          </div>
        </div>
      </PixelBorder>
    </div>
  );
}

const CONCEPT_CARDS = [
  {
    title: 'Communication',
    description: 'Understand how messages move between servers.',
    accent: 'mint' as const,
    icon: MessageSquare,
    iconColor: 'text-[#34f59a]',
  },
  {
    title: 'Coordination',
    description: 'Explore leader election and consensus.',
    accent: 'yellow' as const,
    icon: Crown,
    iconColor: 'text-[#fde047]',
  },
  {
    title: 'Fault Tolerance',
    description: 'Break networks and observe recovery.',
    accent: 'pink' as const,
    icon: ShieldAlert,
    iconColor: 'text-[#ff7ec0]',
  },
];

export function LandingPage() {
  const navigateToModes = useSimulationStore((s) => s.navigateToModes);
  const navigateToExperiments = useSimulationStore((s) => s.navigateToExperiments);
  const launchLiveDemo = useSimulationStore((s) => s.launchLiveDemo);
  const launchRaftDemo = useSimulationStore((s) => s.launchRaftDemo);

  return (
    <div className="relative min-h-screen w-full flex flex-col bg-pixel-space text-slate-100 overflow-x-hidden">
      {/* Full-Screen Interactive Pixel-Network Cursor Hover Field */}
      <PixelCursorField />

      {/* Subtle Full-Screen Animated Background Network Layer */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 w-full h-full opacity-20"
        preserveAspectRatio="xMidYMid slice"
        viewBox="0 0 1200 800"
      >
        <line
          x1="80"
          y1="140"
          x2="420"
          y2="90"
          stroke="#34f59a"
          strokeWidth="1.5"
          strokeDasharray="6 8"
          className="animate-dash-flow"
        />
        <line
          x1="420"
          y1="90"
          x2="860"
          y2="180"
          stroke="#ff4fa3"
          strokeWidth="1.5"
          strokeDasharray="6 8"
          className="animate-dash-flow"
        />
        <line
          x1="860"
          y1="180"
          x2="1120"
          y2="620"
          stroke="#34f59a"
          strokeWidth="1.5"
          strokeDasharray="6 8"
          className="animate-dash-flow"
        />
        <line
          x1="140"
          y1="660"
          x2="520"
          y2="710"
          stroke="#ff4fa3"
          strokeWidth="1.5"
          strokeDasharray="6 8"
          className="animate-dash-flow"
        />
        <rect x="74" y="134" width="10" height="10" fill="#34f59a" />
        <rect x="415" y="85" width="10" height="10" fill="#ff4fa3" />
        <rect x="855" y="175" width="10" height="10" fill="#34f59a" />
        <rect x="135" y="655" width="10" height="10" fill="#ff4fa3" />
      </svg>

      {/* Minimal Top Brand Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-5 sm:px-8 pt-5 pb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 flex items-center justify-center bg-[#0d1220] border-2 border-[#34f59a]/75 font-pixel text-xs text-[#34f59a] shadow-[2px_2px_0_#000]">
            PP
          </div>
          <span className="font-pixel text-xs text-slate-200 tracking-wider">
            PROTOCOL PLAYGROUND
          </span>
        </div>
        <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[#0b0e17] border border-[#252c45] text-[10px] text-slate-400">
          <span className="w-1.5 h-1.5 bg-[#34f59a]" />
          <span>BROWSER SIMULATOR</span>
        </div>
      </header>

      {/* Main Hero & Concept Cards */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 sm:py-12 flex flex-col justify-center gap-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left Hero Copy */}
          <div className="lg:col-span-7 space-y-5 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[#0b0e17] border border-[#252c45] text-[10px] text-[#ff7ec0] font-semibold">
              <PixelStar size={8} color="#ff4fa3" />
              <span>INTERACTIVE DISTRIBUTED SYSTEMS WORLD</span>
            </div>

            <div className="space-y-3">
              <h1 className="font-pixel text-3xl sm:text-4xl lg:text-5xl text-[#34f59a] tracking-wide leading-tight">
                PROTOCOL PLAYGROUND
              </h1>
              <p className="text-base sm:text-xl font-semibold text-slate-100">
                Build networks. Break systems. Understand what happens.
              </p>
              <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto lg:mx-0 leading-relaxed">
                Explore how distributed systems communicate, coordinate, and recover
                when things go wrong.
              </p>
            </div>

            {/* Hero Actions */}
            <div className="pt-1 flex flex-col items-center lg:items-start">
              <div className="inline-flex flex-col items-center gap-3">
                {/* Primary Row: Existing Main Entry Buttons */}
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <PixelButton
                    variant="mint"
                    size="md"
                    className="px-5 py-2.5 text-sm font-pixel"
                    onClick={navigateToModes}
                  >
                    <span>ENTER PLAYGROUND</span>
                    <ArrowRight className="w-4 h-4" />
                  </PixelButton>

                  <PixelButton
                    variant="pink"
                    size="md"
                    className="px-4 py-2.5 text-xs sm:text-sm"
                    onClick={navigateToExperiments}
                  >
                    <Compass className="w-4 h-4" />
                    <span>Explore Experiments</span>
                  </PixelButton>
                </div>

                {/* Centered Below Main Buttons: 1-Click Live Demos */}
                <div className="flex flex-col items-center gap-1.5">
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <PixelButton
                      variant="cyan"
                      size="md"
                      className="px-4 py-2 text-xs sm:text-sm font-pixel"
                      onClick={launchLiveDemo}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Live Demo: Bully Failover</span>
                    </PixelButton>

                    <PixelButton
                      variant="yellow"
                      size="md"
                      className="px-4 py-2 text-xs sm:text-sm font-pixel"
                      onClick={launchRaftDemo}
                    >
                      <Crown className="w-3.5 h-3.5" />
                      <span>Live Demo: Raft Consensus</span>
                    </PixelButton>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    No setup required — watch election, log replication, and automatic failover in 1 click.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Animated Pixel Cluster Preview */}
          <div className="lg:col-span-5">
            <PixelServerClusterArt />
          </div>
        </div>

        {/* Three Compact Concept Cards */}
        <section
          aria-label="Core Concepts"
          className="grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          {CONCEPT_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <PixelBorder
                key={card.title}
                accent={card.accent}
                className="p-4 transition-all duration-150 hover:-translate-y-1 hover:shadow-[4px_4px_0_#000,0_0_22px_rgba(52,245,154,0.14)]"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-[#06070d] border border-[#252c45] shrink-0">
                    <Icon className={`w-4 h-4 ${card.iconColor}`} />
                  </div>
                  <div>
                    <h2 className="font-pixel text-xs text-slate-100 uppercase">
                      {card.title}
                    </h2>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                </div>
              </PixelBorder>
            );
          })}
        </section>
      </main>
    </div>
  );
}
