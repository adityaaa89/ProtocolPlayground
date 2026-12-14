import { ArrowLeft, ArrowRight, Check, Compass, Wrench } from 'lucide-react';
import { PixelButton, PixelStar } from '../components/ui';
import { useSimulationStore } from '../store/useSimulationStore';

const FREE_FEATURES = [
  'Add virtual devices',
  'Connect servers and clients',
  'Configure links and latency',
  'Send messages',
  'Crash and restart devices',
  'Experiment freely',
];

const STRUCTURED_FEATURES = [
  'Step-by-step scenarios',
  'Preconfigured networks',
  'Learning objectives',
  'Guided failure injection',
  'Results and explanations',
];

function FreeSandboxIllustration() {
  return (
    <div
      aria-hidden="true"
      className="relative h-28 w-full bg-[#060911] border-2 border-[#1f362d] overflow-hidden px-4 flex items-center justify-between"
    >
      <PixelStar size={8} color="#34f59a" className="absolute top-2 right-2 opacity-60" />
      <svg
        viewBox="0 0 280 90"
        className="w-full h-full"
        fill="none"
      >
        {/* Editable dashed connection */}
        <line
          x1="76"
          y1="45"
          x2="204"
          y2="45"
          stroke="#34f59a"
          strokeWidth="2"
          strokeDasharray="5 5"
          className="animate-dash-flow"
        />
        {/* Moving pixel packet */}
        <rect width="7" height="7" fill="#34f59a" stroke="#06070d" strokeWidth="1.5">
          <animateMotion dur="2.2s" repeatCount="indefinite" path="M76,41.5 L198,41.5" />
        </rect>

        {/* Left pixel server */}
        <g transform="translate(18, 22)">
          <rect width="58" height="46" fill="#101828" stroke="#34f59a" strokeWidth="2" />
          <rect x="6" y="7" width="5" height="5" fill="#34f59a" />
          <rect x="16" y="8" width="28" height="3" fill="#334155" />
          <rect x="6" y="20" width="4" height="10" fill="#1e293b" />
          <rect x="13" y="20" width="4" height="10" fill="#1e293b" />
          <rect x="20" y="20" width="4" height="10" fill="#1e293b" />
          <rect x="34" y="22" width="16" height="6" fill="#163529" />
        </g>

        {/* Latency pill */}
        <g transform="translate(119, 25)">
          <rect width="42" height="14" fill="#0b0e17" stroke="#34f59a" strokeWidth="1" />
          <text
            x="21"
            y="10"
            textAnchor="middle"
            fill="#34f59a"
            fontSize="7.5"
            fontFamily="JetBrains Mono, monospace"
          >
            120ms
          </text>
        </g>

        {/* Right pixel node */}
        <g transform="translate(204, 22)">
          <rect width="58" height="46" fill="#101828" stroke="#38bdf8" strokeWidth="2" />
          <rect x="6" y="7" width="5" height="5" fill="#38bdf8" />
          <rect x="16" y="8" width="28" height="3" fill="#334155" />
          <rect x="6" y="20" width="4" height="10" fill="#1e293b" />
          <rect x="13" y="20" width="4" height="10" fill="#1e293b" />
          <rect x="20" y="20" width="4" height="10" fill="#1e293b" />
          <rect x="34" y="22" width="16" height="6" fill="#122738" />
        </g>
      </svg>
    </div>
  );
}

function StructuredLabIllustration() {
  return (
    <div
      aria-hidden="true"
      className="relative h-28 w-full bg-[#090611] border-2 border-[#3b1d33] overflow-hidden px-4 flex items-center justify-between"
    >
      <PixelStar size={8} color="#ff4fa3" className="absolute top-2 right-2 opacity-70" />
      <svg viewBox="0 0 280 90" className="w-full h-full" fill="none">
        {/* Step checklist tracks */}
        <g transform="translate(16, 16)">
          <rect width="126" height="12" fill="#130d1d" stroke="#34f59a" strokeWidth="1.5" />
          <rect x="4" y="3" width="6" height="6" fill="#34f59a" />
          <rect x="15" y="5" width="70" height="2.5" fill="#34f59a" fillOpacity="0.65" />

          <rect y="20" width="126" height="12" fill="#130d1d" stroke="#ff4fa3" strokeWidth="1.5" />
          <rect x="4" y="23" width="6" height="6" fill="#ff4fa3">
            <animate attributeName="opacity" values="1;0.35;1" dur="1.6s" repeatCount="indefinite" />
          </rect>
          <rect x="15" y="25" width="84" height="2.5" fill="#ff7ec0" fillOpacity="0.7" />

          <rect y="40" width="126" height="12" fill="#100c18" stroke="#2d2340" strokeWidth="1.5" />
          <rect x="4" y="43" width="6" height="6" fill="#334155" />
          <rect x="15" y="45" width="62" height="2.5" fill="#475569" />
        </g>

        {/* Mini cluster preview on right */}
        <line
          x1="210"
          y1="28"
          x2="178"
          y2="64"
          stroke="#ff4fa3"
          strokeOpacity="0.55"
          strokeWidth="1.5"
          strokeDasharray="4 4"
          className="animate-dash-flow"
        />
        <line
          x1="210"
          y1="28"
          x2="244"
          y2="64"
          stroke="#34f59a"
          strokeOpacity="0.55"
          strokeWidth="1.5"
          strokeDasharray="4 4"
          className="animate-dash-flow"
        />

        {/* Green leader node */}
        <g transform="translate(193, 12)">
          <rect width="34" height="22" fill="#0d2219" stroke="#34f59a" strokeWidth="1.5" />
          <rect x="4" y="4" width="4" height="4" fill="#34f59a" />
          <rect x="12" y="5" width="16" height="2" fill="#34f59a" />
          <rect x="4" y="13" width="24" height="4" fill="#183b2c" />
        </g>

        {/* Follower nodes */}
        <g transform="translate(161, 56)">
          <rect width="32" height="20" fill="#131024" stroke="#ff4fa3" strokeWidth="1.5" />
          <rect x="4" y="4" width="4" height="4" fill="#fde047" />
          <rect x="11" y="5" width="15" height="2" fill="#64748b" />
        </g>
        <g transform="translate(228, 56)">
          <rect width="32" height="20" fill="#131024" stroke="#334155" strokeWidth="1.5" />
          <rect x="4" y="4" width="4" height="4" fill="#34f59a" />
          <rect x="11" y="5" width="15" height="2" fill="#64748b" />
        </g>
      </svg>
    </div>
  );
}

export function ModeSelectionPage() {
  const hasActiveSession = useSimulationStore((s) => s.hasActiveSession);
  const navigateToLanding = useSimulationStore((s) => s.navigateToLanding);
  const navigateToExperiments = useSimulationStore((s) => s.navigateToExperiments);
  const enterFreePlayground = useSimulationStore((s) => s.enterFreePlayground);
  const resumeWorkspace = useSimulationStore((s) => s.resumeWorkspace);

  return (
    <div className="min-h-screen w-full flex flex-col bg-pixel-space text-slate-100">
      {/* Clean Minimal Header */}
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 pt-5 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#252c45]/70">
        <div className="flex items-center gap-3">
          <PixelButton variant="neutral" size="sm" onClick={navigateToLanding}>
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </PixelButton>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 flex items-center justify-center bg-[#0d1220] border-2 border-[#34f59a]/70 font-pixel text-xs text-[#34f59a]">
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

      {/* Main Two-Card Selection */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 sm:py-12 flex flex-col justify-center gap-8">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <p className="font-pixel text-[10px] text-[#34f59a] uppercase tracking-widest">
            STEP 02 // SELECT EXPERIENCE
          </p>
          <h1 className="font-pixel text-2xl sm:text-3xl text-slate-100">
            CHOOSE YOUR PLAYGROUND MODE
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Start with an open sandbox to build freely, or follow guided experiments to
            learn distributed protocols step by step.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* CARD 1: FREE PLAYGROUND */}
          <button
            type="button"
            onClick={() => enterFreePlayground('custom')}
            className="group text-left flex flex-col justify-between p-6 bg-[#0b0e17]/95 border-2 border-[#252c45] hover:border-[#34f59a] hover:-translate-y-0.5 focus:outline-none focus-visible:border-[#34f59a] focus-visible:ring-2 focus-visible:ring-[#34f59a]/50 transition-all duration-150 cursor-pointer shadow-[4px_4px_0_#000]"
          >
            <div className="w-full space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#34f59a]/12 border border-[#34f59a]/60 text-[#34f59a] text-[10px] font-bold uppercase">
                    <Wrench className="w-3 h-3" />
                    <span>Open Sandbox</span>
                  </span>
                  <h2 className="font-pixel text-xl text-slate-100 mt-2">
                    Free Playground
                  </h2>
                </div>
                <span className="px-2 py-0.5 text-[10px] font-bold border bg-[#06070d] text-slate-300 border-[#252c45] group-hover:border-[#34f59a] group-hover:text-[#34f59a] transition-colors">
                  SANDBOX
                </span>
              </div>

              <p className="text-sm text-slate-200">
                Build your own distributed network from scratch.
              </p>

              <FreeSandboxIllustration />

              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 pt-1 text-xs text-slate-300">
                {FREE_FEATURES.map((feat) => (
                  <li key={feat} className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#34f59a] shrink-0" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="w-full pt-6 mt-6 border-t border-[#1e253d]">
              <span className="w-full inline-flex items-center justify-between gap-2 py-2.5 px-4 font-pixel text-xs border-2 bg-[#34f59a] text-[#05050a] border-[#34f59a] shadow-[2px_2px_0_#000] group-hover:bg-[#5df9b2] transition-colors">
                <span>Open Playground</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </div>
          </button>

          {/* CARD 2: STRUCTURED EXPERIMENTS */}
          <button
            type="button"
            onClick={navigateToExperiments}
            className="group text-left flex flex-col justify-between p-6 bg-[#0b0e17]/95 border-2 border-[#252c45] hover:border-[#ff4fa3] hover:-translate-y-0.5 focus:outline-none focus-visible:border-[#ff4fa3] focus-visible:ring-2 focus-visible:ring-[#ff4fa3]/50 transition-all duration-150 cursor-pointer shadow-[4px_4px_0_#000]"
          >
            <div className="w-full space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#ff4fa3]/12 border border-[#ff4fa3]/65 text-[#ff7ec0] text-[10px] font-bold uppercase">
                    <Compass className="w-3 h-3" />
                    <span>Guided Labs</span>
                  </span>
                  <h2 className="font-pixel text-xl text-slate-100 mt-2">
                    Structured Experiments
                  </h2>
                </div>
                <span className="px-2 py-0.5 text-[10px] font-bold border bg-[#06070d] text-slate-300 border-[#252c45] group-hover:border-[#ff4fa3] group-hover:text-[#ff7ec0] transition-colors">
                  6 MISSIONS
                </span>
              </div>

              <p className="text-sm text-slate-200">
                Learn distributed systems through guided experiments.
              </p>

              <StructuredLabIllustration />

              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 pt-1 text-xs text-slate-300">
                {STRUCTURED_FEATURES.map((feat) => (
                  <li key={feat} className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#ff7ec0] shrink-0" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="w-full pt-6 mt-6 border-t border-[#1e253d]">
              <span className="w-full inline-flex items-center justify-between gap-2 py-2.5 px-4 font-pixel text-xs border-2 bg-[#ff4fa3] text-[#05050a] border-[#ff4fa3] shadow-[2px_2px_0_#000] group-hover:bg-[#ff72b6] transition-colors">
                <span>Explore Experiments</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </div>
          </button>
        </div>
      </main>
    </div>
  );
}
