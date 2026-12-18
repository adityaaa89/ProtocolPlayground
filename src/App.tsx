import { lazy, Suspense, useEffect } from 'react';
import { ExperimentIntroPage } from './pages/ExperimentIntroPage';
import { LandingPage } from './pages/LandingPage';
import { LiveDemoSelectionPage } from './pages/LiveDemoSelectionPage';
import { ModeSelectionPage } from './pages/ModeSelectionPage';
import { StructuredExperimentsPage } from './pages/StructuredExperimentsPage';
import { useSimulationStore } from './store/useSimulationStore';

const SimulationWorkspace = lazy(() =>
  import('./pages/SimulationWorkspace').then((m) => ({
    default: m.SimulationWorkspace,
  }))
);

export function App() {
  const activeView = useSimulationStore((s) => s.activeView);
  const syncViewFromHash = useSimulationStore((s) => s.syncViewFromHash);

  useEffect(() => {
    const onHashChange = () => syncViewFromHash();
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [syncViewFromHash]);

  if (activeView === 'landing') {
    return <LandingPage />;
  }

  if (activeView === 'modes') {
    return <ModeSelectionPage />;
  }

  if (activeView === 'demos') {
    return <LiveDemoSelectionPage />;
  }

  if (activeView === 'experiments') {
    return <StructuredExperimentsPage />;
  }

  if (activeView === 'experiment_intro') {
    return <ExperimentIntroPage />;
  }

  return (
    <Suspense
      fallback={
        <div className="h-screen w-screen flex items-center justify-center bg-pixel-space text-[#34f59a] font-pixel text-xs">
          LOADING SIMULATION WORKSPACE...
        </div>
      }
    >
      <SimulationWorkspace />
    </Suspense>
  );
}

export default App;
