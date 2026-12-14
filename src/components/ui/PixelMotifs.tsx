interface PixelStarProps {
  className?: string;
  color?: string;
  size?: number;
}

/** Crisp 8-bit 4-point pixel star using inline SVG (zero external assets). */
export function PixelStar({
  className = '',
  color = '#fde047',
  size = 12,
}: PixelStarProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 8 8"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect x="3" y="0" width="2" height="2" fill={color} />
      <rect x="3" y="6" width="2" height="2" fill={color} />
      <rect x="0" y="3" width="2" height="2" fill={color} />
      <rect x="6" y="3" width="2" height="2" fill={color} />
      <rect x="2" y="2" width="4" height="4" fill={color} />
      <rect x="3" y="3" width="2" height="2" fill="#ffffff" fillOpacity="0.65" />
    </svg>
  );
}

interface PixelSparkProps {
  className?: string;
  color?: string;
  size?: number;
}

/** Tiny 8-bit plus/spark motif for HUD accents and headers. */
export function PixelSpark({
  className = '',
  color = '#34f59a',
  size = 10,
}: PixelSparkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 6 6"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect x="2" y="0" width="2" height="2" fill={color} />
      <rect x="2" y="4" width="2" height="2" fill={color} />
      <rect x="0" y="2" width="2" height="2" fill={color} />
      <rect x="4" y="2" width="2" height="2" fill={color} />
    </svg>
  );
}

interface PixelMeterProps {
  value: number;
  max: number;
  segments?: number;
  accent?: 'mint' | 'pink' | 'yellow' | 'cyan';
  ariaLabel?: string;
  className?: string;
}

const METER_FILL = {
  mint: 'bg-[#34f59a]',
  pink: 'bg-[#ff4fa3]',
  yellow: 'bg-[#fde047]',
  cyan: 'bg-[#38bdf8]',
};

/** Retro segmented HUD progress bar (like classic arcade health/XP meters). */
export function PixelMeter({
  value,
  max,
  segments = 8,
  accent = 'mint',
  ariaLabel = 'Progress meter',
  className = '',
}: PixelMeterProps) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const activeCount = Math.round(ratio * segments);

  return (
    <div
      className={`inline-flex items-center gap-0.5 p-0.5 bg-[#05060b] border-2 border-slate-700 ${className}`}
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuetext={`${value} of ${max}`}
    >
      {Array.from({ length: segments }).map((_, idx) => (
        <span
          key={idx}
          className={`w-2 h-2.5 transition-colors ${
            idx < activeCount ? METER_FILL[accent] : 'bg-slate-800/80'
          }`}
        />
      ))}
    </div>
  );
}
