import { ArrowLeft, ArrowRight, Clock, Play, Shield, Star } from 'lucide-react';
import {
  STRUCTURED_EXPERIMENTS,
  type ExperimentDifficulty,
  type ExperimentProgressStatus,
} from '../data/experiments';
import { PixelBorder, PixelButton, PixelMeter, PixelStar } from '../components/ui';
import { useSimulationStore } from '../store/useSimulationStore';

const DIFFICULTY_STYLE: Record<ExperimentDifficulty, string> = {
  Beginner: 'text-[#34f59a] border-[#34f59a]/60 bg-[#34f59a]/10',
  Intermediate: 'text-[#fde047] border-[#fde047]/65 bg-[#fde047]/10',
  Advanced: 'text-[#ff7ec0] border-[#ff4fa3]/70 bg-[#ff4fa3]/12',
};

const PROGRESS_STYLE: Record<
  ExperimentProgressStatus,
  { label: string; classes: string }
> = {
  not_started: {
    label: 'NOT STARTED',
    classes: 'text-slate-400 border-slate-700 bg-[#06070d]',
  },
  in_progress: {
    label: 'IN PROGRESS',
    classes: 'text-[#38bdf8] border-[#38bdf8]/70 bg-[#38bdf8]/12',
  },
  completed: {
    label: 'COMPLETED',
    classes: 'text-[#34f59a] border-[#34f59a] bg-[#34f59a]/15',
  },
};

export function StructuredExperimentsPage() {
  const experimentProgress = useSimulationStore((s) => s.experimentProgress);
  const navigateToModes = useSimulationStore((s) => s.navigateToModes);
  const openExperimentIntro = useSimulationStore((s) => s.openExperimentIntro);
  const launchRaftDemo = useSimulationStore((s) => s.launchRaftDemo);

  const completedCount = STRUCTURED_EXPERIMENTS.filter(
    (exp) => experimentProgress[exp.id] === 'completed'
  ).length;

  return (
    <div className="min-h-screen w-full flex flex-col bg-pixel-space text-slate-100">
      {/* Retro Mission Select Top HUD */}
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 pt-5 pb-4 flex flex-wrap items-center justify-between gap-4 border-b border-[#252c45]/80">
        <div className="flex items-center gap-3">
          <PixelButton variant="neutral" size="sm" onClick={navigateToModes}>
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Modes</span>
          </PixelButton>
          <div>
            <div className="flex items-center gap-2">
              <PixelStar size={10} color="#ff4fa3" />
              <h1 className="font-pixel text-sm sm:text-base text-[#ff7ec0]">
                MISSION SELECT // STRUCTURED EXPERIMENTS
              </h1>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Select a distributed systems mission to preview objectives and launch the lab.
            </p>
          </div>
        </div>

        {/* Mission Progress Meter */}
        <div className="flex items-center gap-2.5 px-3 py-1.5 bg-[#0b0e17] border-2 border-[#252c45]">
          <Star className="w-3.5 h-3.5 text-[#fde047]" />
          <span className="text-[10px] font-bold text-slate-300 uppercase">
            Missions
          </span>
          <PixelMeter
            value={completedCount}
            max={STRUCTURED_EXPERIMENTS.length}
            segments={STRUCTURED_EXPERIMENTS.length}
            accent="mint"
            ariaLabel="Completed structured experiments"
          />
          <span className="text-[11px] font-bold text-[#34f59a] tabular-nums">
            {completedCount}/{STRUCTURED_EXPERIMENTS.length}
          </span>
        </div>
      </header>

      {/* Featured Interactive Demo + 6 Categorized Mission Cards */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        <PixelBorder
          accent="yellow"
          className="p-4 bg-[#0b0e17]/95 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-1.5 py-0.5 text-[9px] font-bold border border-[#fde047]/70 bg-[#fde047]/15 text-[#fde047]">
                INTERACTIVE DEMO
              </span>
              <span className="font-pixel text-xs sm:text-sm text-slate-100">
                Raft in Action (5-Server Consensus)
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Watch leader election, client write replication, majority commit, leader crash,
              and automatic Term 2 failover on a deterministic seeded mesh.
            </p>
          </div>
          <PixelButton
            variant="yellow"
            size="sm"
            onClick={launchRaftDemo}
            className="shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Launch Raft Demo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </PixelButton>
        </PixelBorder>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
        {STRUCTURED_EXPERIMENTS.map((exp, idx) => {
          const status: ExperimentProgressStatus =
            experimentProgress[exp.id] ?? 'not_started';
          const statusTheme = PROGRESS_STYLE[status];

          return (
            <section key={exp.id} className="flex flex-col gap-2">
              {/* Topic Category Header */}
              <div className="flex items-center justify-between px-1">
                <span className="font-pixel text-[10px] text-slate-400 tracking-wider">
                  CATEGORY {idx + 1}: {exp.category}
                </span>
              </div>

              {/* Mission Card */}
              <PixelBorder
                accent={status === 'completed' ? 'mint' : exp.categoryAccent}
                className="flex-1 p-4 flex flex-col justify-between gap-4 transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div className="space-y-3">
                  {/* Mission Number & Progress Status */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-pixel text-[10px] text-slate-400">
                      MISSION {exp.missionNumber}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 text-[9px] font-bold border ${statusTheme.classes}`}
                    >
                      {statusTheme.label}
                    </span>
                  </div>

                  {/* Title */}
                  <h2 className="font-pixel text-sm text-slate-100 leading-snug">
                    {exp.title}
                  </h2>

                  {/* Difficulty & Estimated Duration */}
                  <div className="flex flex-wrap items-center gap-2 text-[10px]">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 font-semibold border ${DIFFICULTY_STYLE[exp.difficulty]}`}
                    >
                      <Shield className="w-3 h-3" />
                      <span>{exp.difficulty}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-[#252c45] bg-[#06070d] text-slate-300">
                      <Clock className="w-3 h-3 text-[#38bdf8]" />
                      <span>{exp.duration}</span>
                    </span>
                  </div>

                  {/* Short Objective */}
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {exp.objective}
                  </p>
                </div>

                {/* Start Experiment Button -> opens dedicated intro page */}
                <div className="pt-3 border-t border-[#1e253d]">
                  <PixelButton
                    variant={status === 'completed' ? 'mint' : 'pink'}
                    size="sm"
                    className="w-full justify-between"
                    onClick={() => openExperimentIntro(exp.id)}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Play className="w-3.5 h-3.5" />
                      <span>Start Experiment</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </PixelButton>
                </div>
              </PixelBorder>
            </section>
          );
        })}
        </div>
      </main>
    </div>
  );
}
