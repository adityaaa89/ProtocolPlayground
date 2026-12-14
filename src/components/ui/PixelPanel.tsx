import type { ReactNode } from 'react';
import { PixelBorder, type PixelAccent } from './PixelBorder';

interface PixelPanelProps {
  title: string;
  accent?: PixelAccent;
  badge?: string;
  rightSlot?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

const HEADER_THEME: Record<
  PixelAccent,
  { bar: string; title: string; dot: string }
> = {
  mint: {
    bar: 'bg-[#101624] border-b-2 border-[#252c45]',
    title: 'text-[#34f59a]',
    dot: 'bg-[#34f59a]',
  },
  pink: {
    bar: 'bg-[#101624] border-b-2 border-[#252c45]',
    title: 'text-[#ff7ec0]',
    dot: 'bg-[#ff4fa3]',
  },
  cyan: {
    bar: 'bg-[#101624] border-b-2 border-[#252c45]',
    title: 'text-[#38bdf8]',
    dot: 'bg-[#38bdf8]',
  },
  yellow: {
    bar: 'bg-[#101624] border-b-2 border-[#252c45]',
    title: 'text-[#fde047]',
    dot: 'bg-[#fde047]',
  },
  muted: {
    bar: 'bg-[#101624] border-b-2 border-[#252c45]',
    title: 'text-slate-200',
    dot: 'bg-slate-400',
  },
};

export function PixelPanel({
  title,
  accent = 'muted',
  badge,
  rightSlot,
  children,
  className = '',
  bodyClassName = '',
}: PixelPanelProps) {
  const theme = HEADER_THEME[accent];

  return (
    <PixelBorder accent={accent} className={`flex flex-col overflow-hidden ${className}`}>
      <header
        className={`flex items-center justify-between gap-2 px-3 py-2 ${theme.bar} shrink-0`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 ${theme.dot} shrink-0`} aria-hidden="true" />
          <h2 className={`font-pixel text-[11px] uppercase truncate ${theme.title}`}>
            {title}
          </h2>
          {badge && (
            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-[#06070d] border border-[#2d3654] text-slate-300 shrink-0 tabular-nums">
              {badge}
            </span>
          )}
        </div>
        {rightSlot && <div className="flex items-center gap-1.5 shrink-0">{rightSlot}</div>}
      </header>
      <div className={`flex-1 min-h-0 ${bodyClassName}`}>{children}</div>
    </PixelBorder>
  );
}
