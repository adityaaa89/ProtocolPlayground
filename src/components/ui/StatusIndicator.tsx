export type StatusKind =
  | 'online'
  | 'crashed'
  | 'leader'
  | 'candidate'
  | 'follower'
  | 'live'
  | 'paused'
  | 'down';

interface StatusIndicatorProps {
  status: StatusKind;
  label?: string;
  pulse?: boolean;
  className?: string;
}

const STATUS_STYLE: Record<
  StatusKind,
  { badge: string; dot: string; defaultLabel: string }
> = {
  online: {
    badge: 'bg-[#34f59a]/15 text-[#34f59a] border-[#34f59a]/70',
    dot: 'bg-[#34f59a]',
    defaultLabel: 'ONLINE',
  },
  live: {
    badge: 'bg-[#34f59a]/15 text-[#34f59a] border-[#34f59a]/75',
    dot: 'bg-[#34f59a]',
    defaultLabel: 'LIVE',
  },
  leader: {
    badge: 'bg-[#fde047]/20 text-[#fde047] border-[#fde047]',
    dot: 'bg-[#fde047]',
    defaultLabel: 'LEADER',
  },
  candidate: {
    badge: 'bg-[#ff4fa3]/20 text-[#ff85c2] border-[#ff4fa3]',
    dot: 'bg-[#ff4fa3]',
    defaultLabel: 'ELECTING',
  },
  follower: {
    badge: 'bg-[#38bdf8]/15 text-[#38bdf8] border-[#38bdf8]/65',
    dot: 'bg-[#38bdf8]',
    defaultLabel: 'FOLLOWER',
  },
  paused: {
    badge: 'bg-[#fde047]/15 text-[#fde047] border-[#fde047]/70',
    dot: 'bg-[#fde047]',
    defaultLabel: 'PAUSED',
  },
  crashed: {
    badge: 'bg-[#fb7185]/20 text-[#fb7185] border-[#fb7185]/75',
    dot: 'bg-[#fb7185]',
    defaultLabel: 'CRASHED',
  },
  down: {
    badge: 'bg-[#fb7185]/15 text-[#fb7185] border-[#fb7185]/70',
    dot: 'bg-[#fb7185]',
    defaultLabel: 'DOWN',
  },
};

export function StatusIndicator({
  status,
  label,
  pulse = false,
  className = '',
}: StatusIndicatorProps) {
  const theme = STATUS_STYLE[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 text-[10px] font-bold uppercase border tracking-wider ${theme.badge} ${className}`}
    >
      <span
        className={`w-1.5 h-1.5 ${theme.dot} ${pulse ? 'animate-pulse' : ''}`}
        aria-hidden="true"
      />
      <span>{label ?? theme.defaultLabel}</span>
    </span>
  );
}
