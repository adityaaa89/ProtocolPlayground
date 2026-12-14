type ClockListener = (simTimeMs: number) => void;

const listeners = new Set<ClockListener>();
let currentSimTimeMs = 0;

/**
 * Publishes exact simulation time on animation frames so packet SVG elements
 * can update transforms directly without triggering React re-renders.
 */
export function publishFrameClock(simTimeMs: number): void {
  currentSimTimeMs = simTimeMs;
  for (const listener of listeners) {
    listener(simTimeMs);
  }
}

export function getFrameClock(): number {
  return currentSimTimeMs;
}

export function subscribeFrameClock(listener: ClockListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
