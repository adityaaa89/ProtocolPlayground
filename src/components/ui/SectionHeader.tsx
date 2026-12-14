import type { ReactNode } from 'react';

interface SectionHeaderProps {
  title: string;
  accent?: 'mint' | 'pink' | 'cyan' | 'yellow' | 'muted';
  rightText?: string;
  icon?: ReactNode;
  className?: string;
}

const TEXT_COLOR = {
  mint: 'text-[#34f59a]',
  pink: 'text-[#ff7ec0]',
  cyan: 'text-[#38bdf8]',
  yellow: 'text-[#fde047]',
  muted: 'text-slate-300',
};

export function SectionHeader({
  title,
  accent = 'muted',
  rightText,
  icon,
  className = '',
}: SectionHeaderProps) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {icon}
          <h3
            className={`font-pixel text-[10px] uppercase tracking-wider truncate ${TEXT_COLOR[accent]}`}
          >
            {title}
          </h3>
        </div>
        {rightText && (
          <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
            {rightText}
          </span>
        )}
      </div>
      <div className={accent === 'pink' ? 'pixel-divider-pink' : 'pixel-divider'} />
    </div>
  );
}
