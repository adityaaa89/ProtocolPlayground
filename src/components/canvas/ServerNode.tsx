import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Laptop, Send } from 'lucide-react';
import type { DeviceType, VirtualNode } from '../../types/simulation';

export interface ServerNodeData extends Record<string, unknown> {
  simNode: VirtualNode;
  isSelected: boolean;
  isConnectSource: boolean;
  isActiveTx: boolean;
  isActiveRx: boolean;
  lastDeliveredSeq: number;
  lastDropSeq: number;
  lastDropReason?: string;
}

export type ServerFlowNode = Node<ServerNodeData, 'server'>;

const DEVICE_SHORT_TAG: Record<DeviceType, string> = {
  app_server: 'APP',
  db_server: 'DB',
  replica_server: 'REP',
  client: 'CLIENT',
  request_generator: 'REQ-GEN',
};

function PixelCrownIcon() {
  return (
    <svg
      width="11"
      height="9"
      viewBox="0 0 11 9"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="0" y="2" width="2" height="5" fill="#34f59a" />
      <rect x="4" y="0" width="3" height="7" fill="#34f59a" />
      <rect x="9" y="2" width="2" height="5" fill="#34f59a" />
      <rect x="0" y="6" width="11" height="3" fill="#10b981" />
    </svg>
  );
}

export const ServerNode = memo(
  function ServerNode({ data }: NodeProps<ServerFlowNode>) {
  const {
    simNode,
    isSelected,
    isConnectSource,
    isActiveTx,
    isActiveRx,
    lastDeliveredSeq,
    lastDropSeq,
    lastDropReason,
  } = data;

  const isClient =
    simNode.deviceType === 'client' || simNode.deviceType === 'request_generator';
  const isCrashed = simNode.status === 'crashed';
  const isLeader = !isClient && !isCrashed && simNode.role === 'leader';
  const isElecting =
    !isClient &&
    !isCrashed &&
    (simNode.role === 'candidate' || simNode.electionState !== 'idle');
  const isProcessing = !isCrashed && (isActiveTx || isActiveRx);

  const selectionFrame = isConnectSource
    ? 'ring-2 ring-[#38bdf8] ring-offset-2 ring-offset-[#06070d]'
    : isSelected
    ? 'ring-2 ring-[#fde047] ring-offset-2 ring-offset-[#06070d]'
    : 'hover:border-[#4b5882]';

  // --- CLIENT / USER REQUEST GENERATOR APPEARANCE ---
  if (isClient) {
    const isReqGen = simNode.deviceType === 'request_generator';
    const clientBorder = isCrashed
      ? 'border-[#4a1c24]'
      : isReqGen
      ? 'border-[#c084fc]/80'
      : 'border-[#38bdf8]/80';
    const clientBg = isCrashed
      ? 'bg-gradient-to-b from-[#0b080d] to-[#050407] opacity-70'
      : 'bg-gradient-to-b from-[#13192b] to-[#0b0f1b]';

    return (
      <div className="relative px-1 select-none">
        {lastDropSeq > 0 && (
          <div
            key={`drop-${lastDropSeq}`}
            style={{ left: '50%', top: '-12px' }}
            title={lastDropReason ? `Dropped: ${lastDropReason}` : 'Message dropped'}
            className="pointer-events-none absolute z-20 px-1.5 py-0.5 bg-[#2a0c14] border border-[#fb7185] text-[#fb7185] text-[9px] font-bold whitespace-nowrap animate-drop-flash"
          >
            ✕ DROP
          </div>
        )}

        <div
          className={`relative w-[162px] border-2 ${clientBorder} ${clientBg} ${selectionFrame} shadow-[3px_3px_0_#000] transition-colors duration-150`}
        >
          {!isCrashed && lastDeliveredSeq > 0 && (
            <span
              key={`rx-${lastDeliveredSeq}`}
              aria-hidden="true"
              className="pointer-events-none absolute -inset-[2px] border-2 border-[#34f59a] animate-delivery-flash"
            />
          )}

          <Handle
            type="target"
            position={Position.Top}
            id="top"
            className="!w-3 !h-2 !bg-[#1f293d] !border-2 !border-[#34f59a] !rounded-none !-top-1.5"
          />
          <Handle
            type="source"
            position={Position.Bottom}
            id="bottom"
            className="!w-3 !h-2 !bg-[#1f293d] !border-2 !border-[#38bdf8] !rounded-none !-bottom-1.5"
          />

          <div className="flex items-center justify-between gap-1.5 px-2 py-1 border-b border-[#232c45] bg-[#0a0e19]">
            <div className="flex items-center gap-1.5 min-w-0">
              {isReqGen ? (
                <Send
                  className={`w-3 h-3 shrink-0 ${
                    isCrashed ? 'text-slate-600' : 'text-[#c084fc]'
                  }`}
                />
              ) : (
                <Laptop
                  className={`w-3 h-3 shrink-0 ${
                    isCrashed ? 'text-slate-600' : 'text-[#38bdf8]'
                  }`}
                />
              )}
              <span
                className={`font-pixel text-[10px] truncate ${
                  isCrashed ? 'text-slate-500 line-through' : 'text-slate-100'
                }`}
              >
                {simNode.label}
              </span>
            </div>
            <span className="px-1 py-0 text-[8px] font-bold bg-[#06070d] border border-[#2d3654] text-slate-300 shrink-0">
              {DEVICE_SHORT_TAG[simNode.deviceType]}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 px-2 py-1.5">
            <span
              className={`px-1.5 py-0.5 text-[9px] font-bold uppercase border ${
                isCrashed
                  ? 'bg-[#260b12] text-[#fb7185] border-[#fb7185]/70'
                  : isReqGen
                  ? 'bg-[#1f1333] text-[#c084fc] border-[#c084fc]/60'
                  : 'bg-[#0b1f2e] text-[#38bdf8] border-[#38bdf8]/60'
              }`}
            >
              {isCrashed ? 'OFFLINE' : isReqGen ? 'GENERATOR' : 'CLIENT'}
            </span>
            <span className="text-[9px] text-slate-400 tabular-nums">
              {simNode.messagesSent}↑ {simNode.messagesReceived}↓
            </span>
          </div>
        </div>
      </div>
    );
  }

  // --- MINI RACK SERVER APPEARANCE ---
  let chassisBorder = 'border-[#333d5c]';
  let chassisBg = 'bg-gradient-to-b from-[#171d2f] to-[#0d111d]';
  let powerLed = 'bg-[#34f59a] shadow-[0_0_5px_#34f59a]';
  let roleText = 'FOLLOWER';
  let roleBadge = 'bg-[#090d18] text-slate-300 border-[#2e3856]';

  if (isCrashed) {
    chassisBorder = 'border-[#4a1c24]';
    chassisBg = 'bg-gradient-to-b from-[#0b080d] to-[#050407] opacity-70';
    powerLed = 'bg-[#191116] border border-[#3a2029]';
    roleText = 'CRASHED';
    roleBadge = 'bg-[#260b12] text-[#fb7185] border-[#fb7185]/70';
  } else if (isLeader) {
    chassisBorder = 'border-[#34f59a]';
    chassisBg = 'bg-gradient-to-b from-[#11261f] to-[#0a1714]';
    powerLed = 'bg-[#34f59a] shadow-[0_0_8px_#34f59a]';
    roleText = 'LEADER';
    roleBadge = 'bg-[#0b291e] text-[#34f59a] border-[#34f59a]/85';
  } else if (isElecting) {
    chassisBorder = 'border-[#ff4fa3]/90';
    chassisBg = 'bg-gradient-to-b from-[#1e1529] to-[#100e1c]';
    powerLed = 'bg-[#fde047] shadow-[0_0_7px_#fde047] animate-pulse';
    roleText =
      simNode.electionState === 'awaiting_coordinator' ? 'ELECTION*' : 'ELECTION';
    roleBadge = 'bg-[#2b0f22] text-[#ff85c2] border-[#ff4fa3]/85';
  }

  const shortTag = DEVICE_SHORT_TAG[simNode.deviceType ?? 'app_server'];

  return (
    <div className="relative px-1.5 select-none">
      {lastDropSeq > 0 && (
        <div
          key={`drop-${lastDropSeq}`}
          style={{ left: '50%', top: '-12px' }}
          title={lastDropReason ? `Dropped: ${lastDropReason}` : 'Message dropped'}
          className="pointer-events-none absolute z-20 px-1.5 py-0.5 bg-[#2a0c14] border border-[#fb7185] text-[#fb7185] text-[9px] font-bold whitespace-nowrap animate-drop-flash"
        >
          ✕ DROP
        </div>
      )}

      {/* Left & Right 1U Rack Mounting Ears */}
      <div
        aria-hidden="true"
        className={`absolute left-0 top-1.5 bottom-1.5 w-1.5 border-y-2 border-l-2 ${
          isCrashed ? 'bg-[#100a0e] border-[#3a1a22]' : 'bg-[#1c2338] border-[#3b476b]'
        } flex flex-col justify-between py-1.5 items-center`}
      >
        <span className="w-1 h-1 bg-[#06070d]" />
        <span className="w-1 h-1 bg-[#06070d]" />
      </div>
      <div
        aria-hidden="true"
        className={`absolute right-0 top-1.5 bottom-1.5 w-1.5 border-y-2 border-r-2 ${
          isCrashed ? 'bg-[#100a0e] border-[#3a1a22]' : 'bg-[#1c2338] border-[#3b476b]'
        } flex flex-col justify-between py-1.5 items-center`}
      >
        <span className="w-1 h-1 bg-[#06070d]" />
        <span className="w-1 h-1 bg-[#06070d]" />
      </div>

      {/* Main Rack Server Chassis */}
      <div
        className={`relative w-[178px] border-2 ${chassisBorder} ${chassisBg} ${selectionFrame} shadow-[3px_3px_0_#000] transition-colors duration-150`}
      >
        {!isCrashed && lastDeliveredSeq > 0 && (
          <span
            key={`rx-${lastDeliveredSeq}`}
            aria-hidden="true"
            className="pointer-events-none absolute -inset-[2px] border-2 border-[#34f59a] animate-delivery-flash"
          />
        )}

        <Handle
          type="target"
          position={Position.Top}
          id="top"
          className="!w-3 !h-2 !bg-[#1f293d] !border-2 !border-[#34f59a] !rounded-none !-top-1.5"
        />
        <Handle
          type="source"
          position={Position.Bottom}
          id="bottom"
          className="!w-3 !h-2 !bg-[#1f293d] !border-2 !border-[#ff4fa3] !rounded-none !-bottom-1.5"
        />

        {/* Upper Faceplate */}
        <div
          className={`flex items-center justify-between gap-1 px-2 py-1 border-b ${
            isCrashed ? 'border-[#251218] bg-[#080509]' : 'border-[#252d47] bg-[#0c101c]'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              title={isCrashed ? 'Power Off / Crashed' : 'Online'}
              className={`w-2 h-2 shrink-0 ${powerLed}`}
            />
            <span
              className={`font-pixel text-[10px] truncate ${
                isCrashed ? 'text-slate-500 line-through' : 'text-slate-100'
              }`}
            >
              {simNode.label}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span className="px-1 py-0 text-[8px] font-bold bg-[#06070d] border border-[#2d3654] text-slate-400">
              {shortTag}
            </span>
            <span className="px-1 py-0 text-[9px] font-bold bg-[#06070d] border border-[#2d3654] text-slate-300 tabular-nums">
              {simNode.raft ? `T${simNode.raft.currentTerm}` : `P${simNode.priority}`}
            </span>
          </div>
        </div>

        {/* Middle Hardware Bay: Vents + TX/RX LEDs */}
        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <div
            className="flex items-center gap-[3px] px-1.5 py-1 bg-[#070911] border border-[#1f263d]"
            aria-hidden="true"
          >
            {[0, 1, 2, 3, 4, 5].map((slot) => (
              <span
                key={slot}
                className={`w-[3px] h-3 ${
                  isCrashed ? 'bg-[#120d11]' : 'bg-[#202942]'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex flex-col items-center gap-0.5">
              <span
                className={`w-2 h-1.5 transition-colors ${
                  isCrashed
                    ? 'bg-[#120c10]'
                    : isActiveTx
                    ? 'bg-[#34f59a] shadow-[0_0_5px_#34f59a]'
                    : 'bg-[#1f293d]'
                }`}
                title="TX Activity"
              />
              <span className="text-[7px] leading-none text-slate-500">TX</span>
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <span
                className={`w-2 h-1.5 transition-colors ${
                  isCrashed
                    ? 'bg-[#120c10]'
                    : isActiveRx
                    ? 'bg-[#ff4fa3] shadow-[0_0_5px_#ff4fa3]'
                    : 'bg-[#1f293d]'
                }`}
                title="RX Activity"
              />
              <span className="text-[7px] leading-none text-slate-500">RX</span>
            </div>
            <div className="w-6 h-2 bg-[#06070d] border border-[#1f263d] overflow-hidden">
              {isCrashed ? (
                <div className="h-full w-0" />
              ) : isProcessing ? (
                <div className="h-full w-full bg-gradient-to-r from-[#34f59a] via-[#fde047] to-[#ff4fa3] animate-pulse" />
              ) : (
                <div
                  className={`h-full ${
                    isLeader ? 'w-2/3 bg-[#34f59a]/75' : 'w-1/3 bg-[#34f59a]/35'
                  }`}
                />
              )}
            </div>
          </div>
        </div>

        {/* Lower Status Bar */}
        <div className="flex items-center justify-between gap-1.5 px-2 pb-1.5">
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-bold uppercase border tracking-wider ${roleBadge}`}
          >
            {isLeader && <PixelCrownIcon />}
            <span>{roleText}</span>
          </span>
          <span className="text-[9px] text-slate-400 tabular-nums">
            {isCrashed
              ? 'OFFLINE'
              : simNode.raft
              ? `CMT ${simNode.raft.commitIndex}/${simNode.raft.log.length}`
              : `${simNode.messagesSent}↑ ${simNode.messagesReceived}↓`}
          </span>
        </div>

        {/* Raft Log Entry Visual Distinction Bar */}
        {simNode.raft && simNode.raft.log.length > 0 && (
          <div
            className={`px-2 py-1 border-t text-[8.5px] font-mono flex items-center justify-between gap-1 ${
              simNode.raft.commitIndex >= simNode.raft.log.length
                ? 'bg-[#071f2b] border-[#38bdf8]/50 text-[#38bdf8]'
                : 'bg-[#221c07] border-[#fde047]/60 text-[#fde047]'
            }`}
          >
            <span className="truncate">
              #{simNode.raft.log[simNode.raft.log.length - 1].index}:{' '}
              {simNode.raft.log[simNode.raft.log.length - 1].command}
            </span>
            <span className="font-bold shrink-0">
              {simNode.raft.commitIndex >= simNode.raft.log.length
                ? 'COMMITTED'
                : 'PENDING'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
  },
  (prev, next) =>
    prev.selected === next.selected &&
    prev.data.simNode === next.data.simNode &&
    prev.data.isSelected === next.data.isSelected &&
    prev.data.isConnectSource === next.data.isConnectSource &&
    prev.data.isActiveTx === next.data.isActiveTx &&
    prev.data.isActiveRx === next.data.isActiveRx &&
    prev.data.lastDeliveredSeq === next.data.lastDeliveredSeq &&
    prev.data.lastDropSeq === next.data.lastDropSeq &&
    prev.data.lastDropReason === next.data.lastDropReason
);
