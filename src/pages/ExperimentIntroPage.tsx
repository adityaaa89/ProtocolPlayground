import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Cpu,
  Network,
  Play,
  Shield,
} from 'lucide-react';
import { getExperimentById } from '../data/experiments';
import { PixelBorder, PixelButton, PixelStar, SectionHeader } from '../components/ui';
import { useSimulationStore } from '../store/useSimulationStore';

export function ExperimentIntroPage() {
  const selectedExperimentId = useSimulationStore((s) => s.selectedExperimentId);
  const experimentProgress = useSimulationStore((s) => s.experimentProgress);
  const navigateToExperiments = useSimulationStore((s) => s.navigateToExperiments);
  const launchExperiment = useSimulationStore((s) => s.launchExperiment);

  const exp = getExperimentById(selectedExperimentId);
  const status = experimentProgress[exp.id] ?? 'not_started';

  return (
    <div className="min-h-screen w-full flex flex-col bg-pixel-space text-slate-100">
      <header className="w-full max-w-4xl mx-auto px-5 sm:px-8 pt-5 pb-4 flex items-center justify-between gap-3 border-b border-[#252c45]/80">
        <PixelButton variant="neutral" size="sm" onClick={navigateToExperiments}>
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Experiments</span>
        </PixelButton>

        <span className="font-pixel text-[10px] text-slate-400">
          MISSION {exp.missionNumber} // {exp.category}
        </span>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-5 sm:px-8 py-8 flex flex-col justify-center">
        <PixelBorder accent={exp.categoryAccent} className="p-6 sm:p-8 space-y-6">
          {/* 1. Experiment Title & Metadata */}
          <div className="space-y-3 border-b border-[#252c45] pb-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#ff4fa3]/12 border border-[#ff4fa3]/65 text-[#ff7ec0] text-[10px] font-bold">
                <PixelStar size={8} color="#ff4fa3" />
                <span>{exp.category}</span>
              </span>

              <div className="flex items-center gap-2 text-[10px] font-bold">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#06070d] border border-[#252c45] text-slate-200">
                  <Shield className="w-3 h-3 text-[#34f59a]" />
                  {exp.difficulty}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#06070d] border border-[#252c45] text-slate-200">
                  <Clock className="w-3 h-3 text-[#38bdf8]" />
                  {exp.duration}
                </span>
                {status === 'completed' && (
                  <span className="px-2 py-0.5 bg-[#34f59a]/15 border border-[#34f59a] text-[#34f59a]">
                    COMPLETED
                  </span>
                )}
              </div>
            </div>

            <h1 className="font-pixel text-xl sm:text-2xl text-slate-100">
              {exp.title}
            </h1>

            {/* 2. Learning Objective */}
            <div className="p-3 bg-[#06070d] border-l-2 border-[#34f59a]">
              <span className="block font-pixel text-[10px] text-[#34f59a] uppercase">
                Learning Objective
              </span>
              <p className="text-xs sm:text-sm text-slate-100 mt-1">
                {exp.objective}
              </p>
            </div>

            {/* 3. Short Explanation */}
            <div className="space-y-1">
              <span className="block text-[10px] font-bold text-slate-400 uppercase">
                Short Explanation
              </span>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {exp.shortExplanation}
              </p>
            </div>
          </div>

          {/* 4. Initial Network Setup + 5. Step-by-Step Instructions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-2.5">
              <SectionHeader
                title="Initial Network Setup"
                accent="cyan"
                icon={<Network className="w-3.5 h-3.5 text-[#38bdf8]" />}
              />
              <div className="p-3 bg-[#06070d] border border-[#252c45] space-y-2.5 text-xs">
                <p className="text-slate-200 font-medium">{exp.initialSetup.summary}</p>
                <div className="flex flex-wrap gap-1.5">
                  {exp.initialSetup.devices.map((dev) => (
                    <span
                      key={dev}
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#0d1220] border border-[#2a3454] text-[10px] text-slate-200"
                    >
                      <Cpu className="w-2.5 h-2.5 text-[#34f59a]" />
                      {dev}
                    </span>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400">
                  Links: {exp.initialSetup.linksNote}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <SectionHeader title="Step-by-Step Instructions" accent="pink" />
              <ol className="space-y-1.5 text-xs text-slate-300 max-h-56 overflow-y-auto pr-1">
                {exp.steps.map((step) => (
                  <li
                    key={step.id}
                    className="px-2.5 py-2 bg-[#06070d] border border-[#252c45]"
                  >
                    <span className="font-semibold text-slate-100 block">
                      {step.title}
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      {step.task}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* 6. Start Experiment Button */}
          <div className="pt-4 border-t border-[#252c45] flex flex-wrap items-center justify-end gap-3">
            <PixelButton
              variant="mint"
              size="md"
              className="px-6 py-2.5 font-pixel text-xs"
              onClick={() => launchExperiment(exp.id)}
            >
              <Play className="w-4 h-4" />
              <span>Start Experiment</span>
              <ArrowRight className="w-4 h-4" />
            </PixelButton>
          </div>
        </PixelBorder>
      </main>
    </div>
  );
}
