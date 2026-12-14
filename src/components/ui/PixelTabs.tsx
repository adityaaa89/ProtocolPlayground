import { useRef, type KeyboardEvent } from 'react';

export interface PixelTabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number;
}

interface PixelTabsProps<T extends string = string> {
  items: Array<PixelTabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  accent?: 'mint' | 'pink' | 'cyan' | 'yellow';
  ariaLabel?: string;
  className?: string;
}

const ACTIVE_TAB: Record<'mint' | 'pink' | 'cyan' | 'yellow', string> = {
  mint: 'bg-[#34f59a] text-[#05050a] border-[#34f59a]',
  pink: 'bg-[#ff4fa3] text-[#05050a] border-[#ff4fa3]',
  cyan: 'bg-[#38bdf8] text-[#05050a] border-[#38bdf8]',
  yellow: 'bg-[#fde047] text-[#05050a] border-[#fde047]',
};

export function PixelTabs<T extends string = string>({
  items,
  value,
  onChange,
  accent = 'cyan',
  ariaLabel = 'Tabs',
  className = '',
}: PixelTabsProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (items.length === 0) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % items.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + items.length) % items.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = items.length - 1;

    if (nextIdx === null) return;
    e.preventDefault();
    onChange(items[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  return (
    <div
      className={`inline-flex items-center gap-1 ${className}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      {items.map((item, idx) => {
        const isActive = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            tabIndex={isActive ? 0 : -1}
            aria-selected={isActive}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`px-2 py-0.5 text-[10px] font-bold uppercase border transition-colors cursor-pointer ${
              isActive
                ? ACTIVE_TAB[accent]
                : 'bg-black/50 text-slate-300 border-slate-700 hover:text-slate-100 hover:border-slate-500'
            }`}
          >
            {item.label}
            {item.count !== undefined && (
              <span className="ml-1 opacity-80 tabular-nums">({item.count})</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
