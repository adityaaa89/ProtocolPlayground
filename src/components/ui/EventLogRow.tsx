import type { EventSeverity, SimulationEvent } from '../../types/simulation';

interface EventLogRowProps {
  event: SimulationEvent;
}

const SEVERITY_BADGE: Record<EventSeverity, string> = {
  info: 'text-[#38bdf8] border-[#38bdf8]/55 bg-[#38bdf8]/10',
  success: 'text-[#34f59a] border-[#34f59a]/65 bg-[#34f59a]/12',
  warn: 'text-[#fde047] border-[#fde047]/65 bg-[#fde047]/12',
  error: 'text-[#fb7185] border-[#fb7185]/75 bg-[#fb7185]/15',
};

const SEVERITY_BAR: Record<EventSeverity, string> = {
  info: 'border-l-[#38bdf8]',
  success: 'border-l-[#34f59a]',
  warn: 'border-l-[#fde047]',
  error: 'border-l-[#fb7185]',
};

export function EventLogRow({ event }: EventLogRowProps) {
  return (
    <div
      className={`flex items-start gap-2 px-2 py-1 bg-[#0f1221]/95 border border-slate-800 border-l-2 ${
        SEVERITY_BAR[event.severity]
      } hover:border-slate-600 transition-colors font-mono text-[11px]`}
    >
      <span className="text-slate-400 tabular-nums shrink-0 w-16">
        {event.simTimeMs}ms
      </span>
      <span
        className={`px-1.5 py-0 text-[9px] font-bold uppercase border shrink-0 ${
          SEVERITY_BADGE[event.severity]
        }`}
      >
        {event.type}
      </span>
      <span className="text-slate-200 break-words leading-snug">{event.summary}</span>
    </div>
  );
}
