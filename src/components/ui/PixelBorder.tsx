import type { ReactNode } from 'react';

export type PixelAccent = 'mint' | 'pink' | 'cyan' | 'yellow' | 'muted';

interface PixelBorderProps {
  accent?: PixelAccent;
  withCorners?: boolean;
  className?: string;
  children: ReactNode;
}

const BORDER_STYLE: Record<PixelAccent, { border: string; corner: string }> = {
  mint: { border: 'border-[#34f59a]/55', corner: 'bg-[#34f59a]' },
  pink: { border: 'border-[#ff4fa3]/55', corner: 'bg-[#ff4fa3]' },
  cyan: { border: 'border-[#38bdf8]/45', corner: 'bg-[#38bdf8]' },
  yellow: { border: 'border-[#fde047]/45', corner: 'bg-[#fde047]' },
  muted: { border: 'border-[#252c45]', corner: 'bg-[#475569]' },
};

/**
 * Restrained pixel-framed container with crisp 2px border and subtle corner pins.
 */
export function PixelBorder({
  accent = 'muted',
  withCorners = true,
  className = '',
  children,
}: PixelBorderProps) {
  const theme = BORDER_STYLE[accent];

  return (
    <div
      className={`relative bg-[#0b0e17]/95 border-2 ${theme.border} pixel-shadow-dark ${className}`}
    >
      {withCorners && (
        <>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -top-0.5 -left-0.5 w-1 h-1 ${theme.corner}`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -top-0.5 -right-0.5 w-1 h-1 ${theme.corner}`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -bottom-0.5 -left-0.5 w-1 h-1 ${theme.corner}`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -bottom-0.5 -right-0.5 w-1 h-1 ${theme.corner}`}
          />
        </>
      )}
      {children}
    </div>
  );
}
