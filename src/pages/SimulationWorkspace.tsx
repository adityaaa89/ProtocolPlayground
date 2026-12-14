import { useEffect } from 'react';
import { NetworkCanvas } from '../components/canvas/NetworkCanvas';
import { TopHudBar } from '../components/hud/TopHudBar';
import { BottomPanel } from '../components/panels/BottomPanel';
import { InspectorPanel } from '../components/panels/InspectorPanel';
import { LeftDevicePalette } from '../components/panels/LeftDevicePalette';
import { PixelPanel, StatusIndicator } from '../components/ui';
import { useSimulationStore } from '../store/useSimulationStore';

export function SimulationWorkspace() {
  const tick = useSimulationStore((s) => s.tick);
  const nodes = useSimulationStore((s) => s.snapshot.nodes);
  const links = useSimulationStore((s) => s.snapshot.links);
  const selection = useSimulationStore((s) => s.selection);
  const isRunning = useSimulationStore((s) => s.isRunning);
  const algorithm = useSimulationStore((s) => s.algorithm);

  useEffect(() => {
    if (!isRunning) return;
    let frameId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const delta = now - lastTime;
      lastTime = now;
      if (delta > 0) {
        tick(delta);
      }
      frameId = requestAnimationFrame(loop);
    };

    frameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frameId);
  }, [isRunning, tick]);

  const onlineCount = nodes.filter((n) => n.status === 'online').length;
  const hasActiveSelection =
    (selection?.kind === 'node' && nodes.some((n) => n.id === selection.id)) ||
    (selection?.kind === 'link' && links.some((l) => l.id === selection.id));

  return (
    <div className="h-screen w-screen flex flex-col bg-pixel-space text-slate-100 overflow-hidden">
      <TopHudBar />

      <main className="flex-1 min-h-0 p-3 flex flex-col gap-3 overflow-y-auto lg:overflow-hidden">
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
          {/* LEFT DEVICE PALETTE */}
          <aside className="w-full lg:w-64 xl:w-72 shrink-0 min-h-[240px] lg:min-h-0">
            <LeftDevicePalette />
          </aside>

          {/* CENTER NETWORK CANVAS (MAIN FOCUS) */}
          <section className="flex-1 min-w-0 min-h-[360px] lg:min-h-0">
            <PixelPanel
              title="NETWORK CANVAS"
              accent="mint"
              badge={`${onlineCount}/${nodes.length} ONLINE • ${links.length} LINKS`}
              rightSlot={
                <div className="flex items-center gap-2">
                  <span className="hidden sm:inline text-[10px] text-slate-400 uppercase">
                    PROTOCOL: <strong className="text-slate-200">{algorithm}</strong>
                  </span>
                  <StatusIndicator
                    status={isRunning ? 'live' : 'paused'}
                    pulse={isRunning}
                  />
                </div>
              }
              className="h-full"
            >
              <NetworkCanvas />
            </PixelPanel>
          </section>

          {/* CONTEXTUAL RIGHT INSPECTOR (only shown when a device or connection is selected) */}
          {hasActiveSelection && (
            <aside className="w-full lg:w-72 xl:w-80 shrink-0 min-h-[240px] lg:min-h-0">
              <InspectorPanel />
            </aside>
          )}
        </div>

        {/* COLLAPSIBLE BOTTOM PANEL */}
        <section className="shrink-0">
          <BottomPanel />
        </section>
      </main>
    </div>
  );
}
