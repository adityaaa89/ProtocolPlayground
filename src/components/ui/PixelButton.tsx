import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type PixelButtonVariant =
  | 'mint'
  | 'pink'
  | 'cyan'
  | 'yellow'
  | 'danger'
  | 'neutral';

export type PixelButtonSize = 'xs' | 'sm' | 'md';

interface PixelButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: PixelButtonVariant;
  size?: PixelButtonSize;
  active?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<PixelButtonVariant, string> = {
  mint: 'bg-[#34f59a]/14 border-[#34f59a] text-[#34f59a] hover:bg-[#34f59a]/26',
  pink: 'bg-[#ff4fa3]/16 border-[#ff4fa3] text-[#ff85c2] hover:bg-[#ff4fa3]/28',
  cyan: 'bg-[#38bdf8]/14 border-[#38bdf8] text-[#38bdf8] hover:bg-[#38bdf8]/26',
  yellow: 'bg-[#fde047]/15 border-[#fde047] text-[#fde047] hover:bg-[#fde047]/28',
  danger: 'bg-[#fb7185]/16 border-[#fb7185] text-[#fb7185] hover:bg-[#fb7185]/28',
  neutral: 'bg-[#111426] border-slate-600 text-slate-200 hover:border-[#34f59a] hover:text-[#34f59a]',
};

const ACTIVE_CLASSES: Record<PixelButtonVariant, string> = {
  mint: 'bg-[#34f59a] text-[#05050a] border-[#34f59a]',
  pink: 'bg-[#ff4fa3] text-[#05050a] border-[#ff4fa3]',
  cyan: 'bg-[#38bdf8] text-[#05050a] border-[#38bdf8]',
  yellow: 'bg-[#fde047] text-[#05050a] border-[#fde047]',
  danger: 'bg-[#fb7185] text-[#05050a] border-[#fb7185]',
  neutral: 'bg-slate-200 text-[#05050a] border-slate-200',
};

const SIZE_CLASSES: Record<PixelButtonSize, string> = {
  xs: 'px-2 py-0.5 text-[10px] gap-1',
  sm: 'px-2.5 py-1.5 text-xs gap-1.5',
  md: 'px-3.5 py-2 text-xs gap-2',
};

export function PixelButton({
  variant = 'neutral',
  size = 'sm',
  active = false,
  type = 'button',
  className = '',
  children,
  ...rest
}: PixelButtonProps) {
  const palette = active ? ACTIVE_CLASSES[variant] : VARIANT_CLASSES[variant];

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center font-semibold border-2 transition-all cursor-pointer select-none shadow-[2px_2px_0_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-40 disabled:cursor-not-allowed disabled:active:translate-x-0 ${palette} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
