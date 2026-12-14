import { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Clock,
  Send,
  AlertTriangle,
} from 'lucide-react';
import { useSimulationStore } from '../../store/useSimulationStore';
import type { EventCategory } from '../../types/simulation';
import {
  EventLogRow,
  PixelBorder,
  PixelMeter,
  PixelTabs,
  type PixelTabItem,
} from '../ui';

type BottomViewTab = 'timeline' | 'messages' | 'metrics';
type FilterKind = 'all' | EventCategory;

const VIEW_TABS: Array<PixelTabItem<BottomViewTab>> = [
  { id: 'timeline', label: 'Event Timeline' },
  { id: 'messages', label: 'Packet Activity' },
  { id: 'metrics', label: 'Metrics' },
];

const FILTER_TABS: Array<PixelTabItem<FilterKind>> = [
  { id: 'all', label: 'ALL' },
  { id: 'election', label: 'ELECTION' },
  { id: 'message', label: 'MSG' },
  { id: 'fault', label: 'FAULT' },
  { id: 'system', label: 'SYS' },
];

export function BottomPanel() {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const [collapsed, setCollapsed] = useState(false);
  const [viewTab, setViewTab] = useState<BottomViewTab>('timeline');
  const [filter, setFilter] = useState<FilterKind>('all');

  const { metrics, nodes, inFlightMessages, events } = snapshot;

  const filteredEvents = events
    .filter((ev) => (filter === 'all' ? true : ev.category === filter))
    .slice()
    .reverse();

  const messageEvents = events
    .filter((ev) => ev.category === 'message' || ev.type === 'MESSAGE_SENT' || ev.type === 'MESSAGE_DELIVERED' || ev.type === 'MESSAGE_DROPPED')
    .slice()
    .reverse();

  const totalAttempted = metrics.messagesDelivered + metrics.messagesDropped;
  const deliveryRate =
    totalAttempted > 0
      ? Math.round((metrics.messagesDelivered / totalAttempted) * 100)
      : 100;

  const maxTraffic = nodes.reduce(
    (max, n) => Math.max(max, n.messagesSent + n.messagesReceived),
    1
  );

  return (
    <PixelBorder
      accent="muted"
      className={`flex flex-col overflow-hidden transition-all duration-150 ${
        collapsed ? 'h-10' : 'h-48 lg:h-52'
      }`}
    >
      {/* Always-visible Header Bar with Tabs, Quick Telemetry & Collapse Toggle */}
      <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#101624] border-b-2 border-[#252c45] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand bottom panel' : 'Collapse bottom panel'}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#06070d] border border-[#2d3654] text-slate-300 hover:border-[#34f59a] hover:text-[#34f59a] cursor-pointer text-[10px] font-bold"
          >
            {collapsed ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            <span>{collapsed ? 'OPEN' : 'HIDE'}</span>
          </button>

          <PixelTabs
            items={VIEW_TABS}
            value={viewTab}
            onChange={(next) => {
              setViewTab(next);
              if (collapsed) setCollapsed(false);
            }}
            accent="mint"
            ariaLabel="Simulation telemetry views"
          />
        </div>

        {/* Always-visible compact telemetry pills */}
        <div className="flex items-center gap-3 text-[11px] tabular-nums">
          <span className="inline-flex items-center gap-1 text-slate-300">
            <Send className="w-3 h-3 text-[#34f59a]" />
            <span className="text-slate-400">Sent:</span>
            <strong className="text-[#34f59a]">{metrics.messagesSent}</strong>
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-slate-300">
            <Activity className="w-3 h-3 text-[#38bdf8]" />
            <span className="text-slate-400">In-Flight:</span>
            <strong className="text-[#38bdf8]">{inFlightMessages.length}</strong>
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300">
            <AlertTriangle className="w-3 h-3 text-[#ff7ec0]" />
            <span className="text-slate-400">Dropped:</span>
            <strong className="text-[#ff7ec0]">{metrics.messagesDropped}</strong>
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300">
            <Clock className="w-3 h-3 text-[#fde047]" />
            <strong className="text-[#fde047]">{snapshot.simTimeMs}ms</strong>
          </span>
        </div>
      </header>

      {/* Expandable Body */}
      {!collapsed && (
        <div className="flex-1 min-h-0 flex flex-col">
          {viewTab === 'timeline' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-1 bg-[#080b13] border-b border-[#1c2236] shrink-0">
                <span className="text-[10px] text-slate-400">
                  Showing {filteredEvents.length} of {events.length} events (newest first)
                </span>
                <PixelTabs
                  items={FILTER_TABS}
                  value={filter}
                  onChange={setFilter}
                  accent="cyan"
                  ariaLabel="Filter events by category"
                />
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
                {events.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-center px-4 text-slate-400 text-xs">
                    No events recorded yet. Start the simulation, trigger an election, or
                    send a message to observe cluster activity.
                  </div>
                ) : filteredEvents.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                    No events recorded for this filter.
                  </div>
                ) : (
                  filteredEvents.map((ev) => <EventLogRow key={ev.sequence} event={ev} />)
                )}
              </div>
            </>
          )}

          {viewTab === 'messages' && (
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-2 p-2 overflow-y-auto md:overflow-hidden">
              {/* Active In-Flight Packets */}
              <div className="md:col-span-5 bg-[#06070d] border border-[#252c45] p-2 flex flex-col min-h-0">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-300 pb-1.5 border-b border-[#1c2236]">
                  <span>IN-FLIGHT PACKETS</span>
                  <span className="text-[#34f59a] tabular-nums">{inFlightMessages.length}</span>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto pt-1.5 space-y-1 text-[11px]">
                  {inFlightMessages.length === 0 ? (
                    <p className="text-slate-500 py-2">No packets currently in transit.</p>
                  ) : (
                    inFlightMessages.map((msg) => {
                      const src = nodes.find((n) => n.id === msg.sourceId)?.label ?? msg.sourceId;
                      const dst = nodes.find((n) => n.id === msg.targetId)?.label ?? msg.targetId;
                      const eta = Math.max(0, Math.round(msg.deliverAt - snapshot.simTimeMs));
                      return (
                        <div
                          key={msg.id}
                          className="flex items-center justify-between px-2 py-1 bg-[#0d111d] border border-[#222940]"
                        >
                          <span className="text-slate-200 truncate">
                            <strong className="text-[#34f59a]">{msg.kind}</strong> {src} → {dst}
                          </span>
                          <span className="text-[10px] text-[#fde047] tabular-nums shrink-0 ml-2">
                            ETA {eta}ms
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Recent Message Events */}
              <div className="md:col-span-7 flex flex-col min-h-0 overflow-y-auto space-y-1">
                {messageEvents.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-slate-500 text-xs">
                    No message events yet. Send a PING/DATA or trigger an election.
                  </div>
                ) : (
                  messageEvents.map((ev) => <EventLogRow key={ev.sequence} event={ev} />)
                )}
              </div>
            </div>
          )}

          {viewTab === 'metrics' && (
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-3 p-3 overflow-y-auto text-xs">
              <div className="md:col-span-5 grid grid-cols-2 gap-2">
                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="text-[10px] text-slate-400 block">DELIVERY RATE</span>
                  <div className="flex items-center justify-between mt-1">
                    <strong className="text-sm text-[#34f59a] tabular-nums">
                      {deliveryRate}%
                    </strong>
                    <span className="text-[10px] text-slate-400">
                      {metrics.messagesDelivered}/{totalAttempted}
                    </span>
                  </div>
                  <PixelMeter
                    value={deliveryRate}
                    max={100}
                    segments={10}
                    accent={deliveryRate >= 80 ? 'mint' : 'pink'}
                    ariaLabel="Packet delivery rate percentage"
                    className="w-full justify-between mt-1"
                  />
                </div>

                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="text-[10px] text-slate-400 block">LAST ELECTION</span>
                  <strong className="text-sm text-[#fde047] tabular-nums block mt-1">
                    {metrics.lastElectionDurationMs !== null
                      ? `${metrics.lastElectionDurationMs}ms`
                      : '—'}
                  </strong>
                  <span className="text-[10px] text-slate-400">
                    {metrics.electionsCompleted}/{metrics.electionsStarted} completed
                  </span>
                </div>

                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="text-[10px] text-slate-400 block">LEADER SHIFTS</span>
                  <strong className="text-sm text-slate-100 tabular-nums block mt-1">
                    {metrics.leaderChanges}
                  </strong>
                </div>

                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="text-[10px] text-slate-400 block">NODE CRASHES</span>
                  <strong className="text-sm text-[#fb7185] tabular-nums block mt-1">
                    {metrics.crashesCount}
                  </strong>
                </div>
              </div>

              <div className="md:col-span-7 bg-[#06070d] border border-[#252c45] p-2.5 space-y-1.5 overflow-y-auto">
                <div className="flex items-center justify-between text-[10px] text-slate-400 pb-1 border-b border-[#1c2236]">
                  <span>DEVICE TRAFFIC DISTRIBUTION</span>
                  <span>{nodes.length} DEVICES</span>
                </div>
                {nodes.map((node) => {
                  const total = node.messagesSent + node.messagesReceived;
                  const pct = Math.round((total / maxTraffic) * 100);
                  return (
                    <div key={node.id} className="grid grid-cols-12 items-center gap-2 text-[10px]">
                      <span
                        className={`col-span-4 truncate ${
                          node.status === 'crashed'
                            ? 'text-[#fb7185] line-through'
                            : node.role === 'leader'
                            ? 'text-[#fde047] font-bold'
                            : 'text-slate-300'
                        }`}
                      >
                        {node.label} (P{node.priority})
                      </span>
                      <div className="col-span-6 h-2 bg-[#0b0e17] border border-[#252c45]">
                        <div
                          className={`h-full transition-all duration-200 ${
                            node.status === 'crashed'
                              ? 'bg-[#fb7185]/60'
                              : node.role === 'leader'
                              ? 'bg-[#fde047]'
                              : 'bg-[#34f59a]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="col-span-2 text-right text-slate-400 tabular-nums">
                        {total}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </PixelBorder>
  );
}
