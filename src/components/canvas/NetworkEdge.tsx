import { memo, useEffect, useMemo, useRef } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getStraightPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { getFrameClock, subscribeFrameClock } from '../../store/frameClock';
import { useSimulationStore } from '../../store/useSimulationStore';
import type { InFlightMessage, MessageKind, NetworkLink } from '../../types/simulation';

export interface NetworkEdgeData extends Record<string, unknown> {
  link: NetworkLink;
  inFlight: InFlightMessage[];
  simTimeMs: number;
  isSelected: boolean;
  lastDropSeq: number;
  lastDropReason?: string;
}

export type NetworkFlowEdge = Edge<NetworkEdgeData, 'network'>;

const PACKET_COLORS: Record<MessageKind, string> = {
  ELECTION: '#ff4fa3',
  OK: '#38bdf8',
  COORDINATOR: '#fde047',
  HEARTBEAT: '#34f59a',
  PING: '#c084fc',
  PONG: '#34f59a',
  DATA: '#f472b6',
  REQUEST_VOTE: '#ff4fa3',
  REQUEST_VOTE_RESPONSE: '#38bdf8',
  APPEND_ENTRIES: '#34f59a',
  APPEND_ENTRIES_RESPONSE: '#fde047',
};

interface PacketPlacement {
  msg: InFlightMessage;
  forward: boolean;
  laneOffsetPx: number;
  labelBelow: boolean;
}

/**
 * Computes ordered, non-overlapping perpendicular lanes for simultaneous packets
 * traveling along the same link so multiple packets never collapse onto one spot.
 */
function computePacketPlacements(
  messages: InFlightMessage[],
  link: NetworkLink | undefined
): PacketPlacement[] {
  const ordered = [...messages].sort((a, b) => a.sequence - b.sequence);
  const forwardList = ordered.filter((m) => (link ? m.sourceId === link.sourceId : true));
  const reverseList = ordered.filter((m) => (link ? m.sourceId !== link.sourceId : false));
  const hasBidirectional = forwardList.length > 0 && reverseList.length > 0;

  const placements: PacketPlacement[] = [];

  const assignLanes = (group: InFlightMessage[], forward: boolean) => {
    group.forEach((msg, idx) => {
      // Base separation between forward & reverse traffic, plus lane spread for queued bursts
      const baseOffset = hasBidirectional ? (forward ? -10 : 10) : 0;
      const burstSpread =
        group.length > 1 ? (idx - (group.length - 1) / 2) * 14 : 0;
      const laneOffsetPx = baseOffset + (hasBidirectional ? (forward ? -idx * 12 : idx * 12) : burstSpread);
      placements.push({
        msg,
        forward,
        laneOffsetPx,
        labelBelow: laneOffsetPx > 0,
      });
    });
  };

  assignLanes(forwardList, true);
  assignLanes(reverseList, false);
  return placements;
}

function computePacketPoint(
  placement: PacketPlacement,
  exactSimTimeMs: number,
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  nx: number,
  ny: number
): { x: number; y: number } {
  const { msg, forward, laneOffsetPx } = placement;
  const duration = Math.max(1, msg.deliverAt - msg.sentAt);
  const rawProgress = Math.min(1, Math.max(0, (exactSimTimeMs - msg.sentAt) / duration));
  const t = forward ? rawProgress : 1 - rawProgress;

  const x = sourceX + (targetX - sourceX) * t + nx * laneOffsetPx;
  const y = sourceY + (targetY - sourceY) * t + ny * laneOffsetPx;
  return { x, y };
}

export const NetworkEdge = memo(function NetworkEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
}: EdgeProps<NetworkFlowEdge>) {
  const link = data?.link;
  const inFlight = data?.inFlight ?? [];
  const fallbackSimTime = data?.simTimeMs ?? 0;
  const isSelected = data?.isSelected ?? false;
  const lastDropSeq = data?.lastDropSeq ?? 0;
  const lastDropReason = data?.lastDropReason;

  const [edgePath, labelX, labelY] = getStraightPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
  });

  const enabled = link?.enabled ?? true;
  const hasTraffic = inFlight.length > 0;

  const strokeColor = !enabled
    ? '#fb7185'
    : isSelected
    ? '#34f59a'
    : hasTraffic
    ? '#60a5fa'
    : '#2e3754';

  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  const angleRad = Math.atan2(dy, dx);

  const placements = useMemo(
    () => computePacketPlacements(inFlight, link),
    [inFlight, link]
  );

  const packetGroupRefs = useRef<Map<string, SVGGElement>>(new Map());
  const fallbackSimTimeRef = useRef(fallbackSimTime);
  fallbackSimTimeRef.current = fallbackSimTime;

  // Drive smooth 60fps packet positions directly via SVG transform without React re-renders
  useEffect(() => {
    if (placements.length === 0) return;

    const applyPositions = (simTime: number) => {
      for (const placement of placements) {
        const el = packetGroupRefs.current.get(placement.msg.id);
        if (!el) continue;
        const pt = computePacketPoint(
          placement,
          simTime,
          sourceX,
          sourceY,
          targetX,
          targetY,
          nx,
          ny
        );
        el.setAttribute('transform', `translate(${pt.x}, ${pt.y})`);
      }
    };

    applyPositions(getFrameClock() || fallbackSimTimeRef.current);
    return subscribeFrameClock(applyPositions);
  }, [placements, sourceX, sourceY, targetX, targetY, nx, ny]);

  const initialSimTime = getFrameClock() || fallbackSimTime;

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        interactionWidth={24}
        style={{
          stroke: strokeColor,
          strokeWidth: isSelected ? 3 : hasTraffic ? 2.5 : 2,
          strokeDasharray: enabled ? undefined : '6 5',
          opacity: enabled ? 0.9 : 0.45,
        }}
      />

      {/* Pixel Packets: initial position + direct RAF DOM transform updates */}
      {placements.map((placement) => {
        const { msg, forward, labelBelow } = placement;
        const pt = computePacketPoint(
          placement,
          initialSimTime,
          sourceX,
          sourceY,
          targetX,
          targetY,
          nx,
          ny
        );
        const color = PACKET_COLORS[msg.kind] ?? '#34f59a';
        const isHeartbeat =
          msg.kind === 'HEARTBEAT' ||
          (msg.kind === 'APPEND_ENTRIES' &&
            Array.isArray(msg.payload?.entries) &&
            msg.payload.entries.length === 0) ||
          (msg.kind === 'APPEND_ENTRIES_RESPONSE' &&
            msg.payload?.entriesCount === 0 &&
            msg.payload?.success === true);
        const packetLabel =
          msg.kind === 'REQUEST_VOTE'
            ? `VOTE? T${String(msg.payload?.term ?? '')}`
            : msg.kind === 'REQUEST_VOTE_RESPONSE'
            ? msg.payload?.voteGranted
              ? 'VOTE YES'
              : 'VOTE NO'
            : msg.kind === 'APPEND_ENTRIES'
            ? `APPEND(${Array.isArray(msg.payload?.entries) ? msg.payload.entries.length : 0})`
            : msg.kind === 'APPEND_ENTRIES_RESPONSE'
            ? msg.payload?.success
              ? 'AE OK'
              : 'AE NACK'
            : msg.kind;
        const size = isHeartbeat ? 6 : 10;
        const dirAngle = forward ? angleRad : angleRad + Math.PI;
        const tailX = -Math.cos(dirAngle) * (isHeartbeat ? 5 : 8);
        const tailY = -Math.sin(dirAngle) * (isHeartbeat ? 5 : 8);

        return (
          <g
            key={msg.id}
            ref={(el) => {
              if (el) {
                packetGroupRefs.current.set(msg.id, el);
              } else {
                packetGroupRefs.current.delete(msg.id);
              }
            }}
            transform={`translate(${pt.x}, ${pt.y})`}
            className="pointer-events-none"
          >
            <rect
              x={tailX - 2}
              y={tailY - 2}
              width={4}
              height={4}
              fill={color}
              fillOpacity={0.45}
            />
            <rect
              x={-size / 2}
              y={-size / 2}
              width={size}
              height={size}
              fill={color}
              stroke="#06070d"
              strokeWidth={1.5}
            />
            {!isHeartbeat && (
              <rect x={-2} y={-2} width={4} height={4} fill="#ffffff" fillOpacity={0.85} />
            )}
            {!isHeartbeat && (
              <text
                y={labelBelow ? 17 : -10}
                textAnchor="middle"
                fill={color}
                fontSize={9}
                fontWeight={700}
                fontFamily="JetBrains Mono, monospace"
              >
                {packetLabel}
              </text>
            )}
          </g>
        );
      })}

      {/* Latency Badge + Event-Driven Drop Indicator */}
      {link && (
        <EdgeLabelRenderer>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              useSimulationStore.getState().selectLink(link.id);
            }}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
            className={`nodrag nopan pointer-events-auto absolute px-1.5 py-0.5 text-[10px] font-semibold border cursor-pointer transition-colors ${
              !enabled
                ? 'bg-[#2a0d16] border-[#fb7185]/80 text-[#fb7185]'
                : isSelected
                ? 'bg-[#0b291e] border-[#34f59a] text-[#34f59a]'
                : 'bg-[#0b0e17]/95 border-[#252c45] text-slate-300 hover:border-[#38bdf8]'
            }`}
          >
            {enabled ? `${link.latencyMs}ms` : 'DOWN'}
          </button>

          {lastDropSeq > 0 && (
            <div
              key={lastDropSeq}
              style={{
                left: `${labelX}px`,
                top: `${labelY - 22}px`,
              }}
              title={lastDropReason ? `Dropped: ${lastDropReason}` : 'Message dropped'}
              className="pointer-events-none absolute px-1.5 py-0.5 bg-[#2a0c14] border border-[#fb7185] text-[#fb7185] text-[9px] font-bold whitespace-nowrap animate-drop-flash"
            >
              ✕ DROP{lastDropReason ? `: ${lastDropReason}` : ''}
            </div>
          )}
        </EdgeLabelRenderer>
      )}
    </>
  );
});
