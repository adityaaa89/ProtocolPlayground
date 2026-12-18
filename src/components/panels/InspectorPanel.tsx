import { useEffect, useRef, useState } from 'react';
import {
  Power,
  Send,
  Skull,
  Trash2,
  Unlink,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { useSimulationStore } from '../../store/useSimulationStore';
import type { DeviceType } from '../../types/simulation';
import { getGuidedUiHighlights } from '../onboarding/guidedProgress';
import {
  PixelButton,
  PixelPanel,
  SectionHeader,
  StatusIndicator,
} from '../ui';

const DEVICE_LABELS: Record<DeviceType, string> = {
  app_server: 'Application Server',
  db_server: 'Database Server',
  replica_server: 'Replica Server',
  client: 'Client',
  request_generator: 'User Request Generator',
};

type ClientRequestType = 'PING' | 'READ' | 'WRITE' | 'DATA';

export function InspectorPanel() {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const selection = useSimulationStore((s) => s.selection);
  const playgroundMode = useSimulationStore((s) => s.playgroundMode);
  const guidedMode = useSimulationStore((s) => s.guidedMode);
  const activeExperimentId = useSimulationStore((s) => s.activeExperimentId);
  const guidedStepIndex = useSimulationStore((s) => s.guidedStepIndex);
  const guidedCompleted = useSimulationStore((s) => s.guidedCompleted);

  const highlights = getGuidedUiHighlights({
    guidedMode,
    activeExperimentId,
    guidedStepIndex,
    guidedCompleted,
    snapshot,
  });
  const highestOnlineServerId = [...snapshot.nodes]
    .filter(
      (n) =>
        n.status === 'online' &&
        n.deviceType !== 'client' &&
        n.deviceType !== 'request_generator'
    )
    .sort((a, b) => b.priority - a.priority)[0]?.id;

  const clearSelection = useSimulationStore((s) => s.clearSelection);
  const selectNode = useSimulationStore((s) => s.selectNode);
  const updateNodeConfig = useSimulationStore((s) => s.updateNodeConfig);
  const crashNode = useSimulationStore((s) => s.crashNode);
  const restartNode = useSimulationStore((s) => s.restartNode);
  const triggerElection = useSimulationStore((s) => s.triggerElection);
  const sendMessage = useSimulationStore((s) => s.sendMessage);
  const submitRaftCommand = useSimulationStore((s) => s.submitRaftCommand);
  const removeNode = useSimulationStore((s) => s.removeNode);
  const updateLink = useSimulationStore((s) => s.updateLink);
  const removeLink = useSimulationStore((s) => s.removeLink);

  const selectedNode =
    selection?.kind === 'node'
      ? snapshot.nodes.find((n) => n.id === selection.id)
      : undefined;

  const selectedLink =
    selection?.kind === 'link'
      ? snapshot.links.find((l) => l.id === selection.id)
      : undefined;

  const isClient =
    selectedNode?.deviceType === 'client' ||
    selectedNode?.deviceType === 'request_generator';

  const serverTargets = selectedNode
    ? snapshot.nodes.filter(
        (n) =>
          n.id !== selectedNode.id &&
          n.deviceType !== 'client' &&
          n.deviceType !== 'request_generator'
      )
    : [];

  const otherNodes = selectedNode
    ? snapshot.nodes.filter((n) => n.id !== selectedNode.id)
    : [];

  const availableTargets =
    isClient && serverTargets.length > 0 ? serverTargets : otherNodes;

  const [targetNodeId, setTargetNodeId] = useState<string>('');
  const [requestType, setRequestType] = useState<ClientRequestType>('READ');
  const [serverMsgKind, setServerMsgKind] = useState<'PING' | 'DATA'>('PING');
  const [msgText, setMsgText] = useState<string>('hello');
  const [raftCommand, setRaftCommand] = useState<string>('SET x=1');
  const [priorityDraft, setPriorityDraft] = useState<string>('');
  const [priorityError, setPriorityError] = useState<string | null>(null);
  const isEditingPriorityRef = useRef(false);

  const nodeIdsKey = snapshot.nodes.map((n) => n.id).join(',');

  // Reset priority draft strictly on selected-node change or non-focused external reset
  useEffect(() => {
    if (!selectedNode) {
      isEditingPriorityRef.current = false;
      return;
    }
    if (!isEditingPriorityRef.current) {
      setPriorityDraft(String(selectedNode.priority));
      setPriorityError(null);
    }
  }, [selectedNode?.id, selectedNode?.priority]);

  // Clear editing flag whenever node selection switches
  useEffect(() => {
    isEditingPriorityRef.current = false;
    if (selectedNode) {
      setPriorityDraft(String(selectedNode.priority));
      setPriorityError(null);
    }
  }, [selectedNode?.id]);

  // Keep target peer dropdown synchronized when topology membership changes
  useEffect(() => {
    if (!selectedNode) return;
    const defaultTarget = availableTargets[0]?.id ?? '';
    setTargetNodeId((prev) =>
      prev && availableTargets.some((n) => n.id === prev) ? prev : defaultTarget
    );
  }, [selectedNode?.id, nodeIdsKey]);

  const validatePriorityDraft = (
    raw: string,
    currentNodeId: string
  ): { valid: boolean; parsed?: number; error?: string } => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { valid: false, error: 'Enter a priority (1-999)' };
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 999) {
      return { valid: false, error: 'Enter a whole number 1-999' };
    }
    const duplicate = snapshot.nodes.some(
      (n) => n.id !== currentNodeId && n.priority === parsed
    );
    if (duplicate) {
      return { valid: false, error: `Priority P${parsed} already in use` };
    }
    return { valid: true, parsed };
  };

  const commitPriorityDraft = () => {
    if (!selectedNode) return;
    const check = validatePriorityDraft(priorityDraft, selectedNode.id);
    if (!check.valid || check.parsed === undefined) {
      setPriorityError(check.error ?? 'Invalid priority');
      return;
    }
    if (check.parsed !== selectedNode.priority) {
      const ok = updateNodeConfig(selectedNode.id, { priority: check.parsed });
      if (!ok) {
        setPriorityError(`Priority P${check.parsed} already in use`);
        return;
      }
    }
    setPriorityDraft(String(check.parsed));
    setPriorityError(null);
  };

  if (!selectedNode && !selectedLink) {
    return null;
  }

  const dispatchClientRequest = (count = 1) => {
    if (!selectedNode || !targetNodeId) return;
    const kind = requestType === 'PING' ? 'PING' : 'DATA';
    for (let i = 0; i < count; i++) {
      sendMessage(
        selectedNode.id,
        targetNodeId,
        kind,
        kind === 'DATA'
          ? { text: `${requestType}${count > 1 ? ` #${i + 1}` : ''}` }
          : undefined
      );
    }
  };

  return (
    <PixelPanel
      title={
        selectedNode
          ? `${isClient ? 'CLIENT' : 'SERVER'} // ${selectedNode.label}`
          : 'CONNECTION INSPECTOR'
      }
      accent={selectedLink ? 'pink' : isClient ? 'cyan' : 'mint'}
      badge={
        selectedNode
          ? selectedNode.status.toUpperCase()
          : selectedLink?.enabled
          ? `${selectedLink.latencyMs}ms`
          : 'DISCONNECTED'
      }
      rightSlot={
        <button
          type="button"
          onClick={clearSelection}
          className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer"
          aria-label="Close inspector"
          title="Close inspector"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      }
      className="h-full"
      bodyClassName="p-3 overflow-y-auto space-y-3.5 text-xs"
    >
      {selectedNode && !isClient && (
        <>
          {/* Status & Role Summary */}
          <div className="p-2.5 bg-[#06070d] border-2 border-[#252c45] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <StatusIndicator
                status={selectedNode.status === 'crashed' ? 'crashed' : 'online'}
              />
              <StatusIndicator
                status={
                  selectedNode.status === 'crashed' ? 'down' : selectedNode.role
                }
                label={
                  selectedNode.status === 'crashed'
                    ? 'CRASHED'
                    : selectedNode.role.toUpperCase()
                }
                pulse={selectedNode.role === 'candidate'}
              />
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-[#1b2033] text-[11px]">
              <span className="text-slate-400">
                Type:{' '}
                <strong className="text-slate-200">
                  {DEVICE_LABELS[selectedNode.deviceType ?? 'app_server']}
                </strong>
              </span>
              <span className="text-slate-400 tabular-nums">
                {selectedNode.messagesSent} TX / {selectedNode.messagesReceived} RX
              </span>
            </div>

            <div className="text-[11px] text-slate-400">
              Current Leader:{' '}
              <strong className="text-[#34f59a]">
                {selectedNode.leaderId
                  ? snapshot.nodes.find((n) => n.id === selectedNode.leaderId)?.label ??
                    selectedNode.leaderId
                  : 'None'}
              </strong>
            </div>
          </div>

          {/* Server Configuration */}
          <div className="space-y-2">
            <SectionHeader title="Configuration" accent="muted" />
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-[10px] text-slate-400 mb-1">NAME</span>
                <input
                  type="text"
                  aria-label="Server name"
                  value={selectedNode.label}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { label: e.target.value })
                  }
                  className="w-full px-2 py-1.5 bg-[#06070d] border-2 border-[#252c45] text-slate-100 focus:outline-none focus:border-[#34f59a]"
                />
              </label>
              <label className="block">
                <span className="block text-[10px] text-slate-400 mb-1">
                  {selectedNode.raft ? 'NODE RANK' : 'PRIORITY (higher wins)'}
                </span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    aria-label="Server priority"
                    min={1}
                    max={999}
                    value={priorityDraft}
                    onFocus={() => {
                      isEditingPriorityRef.current = true;
                    }}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setPriorityDraft(raw);
                      const check = validatePriorityDraft(raw, selectedNode.id);
                      setPriorityError(check.valid ? null : check.error ?? null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitPriorityDraft();
                        isEditingPriorityRef.current = false;
                        (e.target as HTMLInputElement).blur();
                      } else if (e.key === 'Escape') {
                        isEditingPriorityRef.current = false;
                        setPriorityDraft(String(selectedNode.priority));
                        setPriorityError(null);
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    onBlur={() => {
                      isEditingPriorityRef.current = false;
                      commitPriorityDraft();
                    }}
                    className="w-full px-2 py-1.5 bg-[#06070d] border-2 border-[#252c45] text-slate-100 focus:outline-none focus:border-[#34f59a]"
                  />
                  {priorityDraft.trim() !== String(selectedNode.priority) &&
                    !priorityError && (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          commitPriorityDraft();
                          isEditingPriorityRef.current = false;
                        }}
                        className="px-2 py-1.5 bg-[#34f59a] text-[#05050a] border-2 border-[#34f59a] text-[10px] font-bold uppercase cursor-pointer shrink-0"
                        title="Apply new priority"
                      >
                        Set
                      </button>
                    )}
                </div>
              </label>
            </div>
            {priorityError && (
              <p className="text-[10px] text-[#fb7185] font-semibold">{priorityError}</p>
            )}
          </div>

          {/* Raft Consensus State & Log Replication */}
          {selectedNode.raft && (
            <div className="space-y-2 p-2.5 bg-[#06070d] border-2 border-[#252c45]">
              <SectionHeader
                title="Raft Consensus"
                accent="yellow"
                rightText={`Term ${selectedNode.raft.currentTerm}`}
              />
              <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-300 tabular-nums">
                <div>
                  Term: <strong className="text-[#fde047]">{selectedNode.raft.currentTerm}</strong>
                </div>
                <div>
                  Commit:{' '}
                  <strong className="text-[#34f59a]">
                    {selectedNode.raft.commitIndex}/{selectedNode.raft.log.length}
                  </strong>
                </div>
                <div>
                  Voted For:{' '}
                  <strong className="text-slate-100">
                    {selectedNode.raft.votedFor ?? 'None'}
                  </strong>
                </div>
                <div>
                  Timeout: <strong className="text-slate-200">{selectedNode.raft.electionTimeoutMs}ms</strong>
                </div>
              </div>

              {selectedNode.status === 'online' && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      aria-label="Raft command"
                      value={raftCommand}
                      onChange={(e) => setRaftCommand(e.target.value)}
                      placeholder="Command (e.g. SET x=1)"
                      className="flex-1 min-w-0 px-2 py-1 bg-[#0a0e1a] border border-[#252c45] text-slate-100 text-[11px]"
                    />
                    <PixelButton
                      variant="yellow"
                      size="xs"
                      disabled={!raftCommand.trim() || selectedNode.role !== 'leader'}
                      onClick={() => submitRaftCommand(raftCommand, selectedNode.id)}
                      title={
                        selectedNode.role === 'leader'
                          ? 'Append & replicate log entry across Raft quorum'
                          : 'Select the active Raft LEADER to submit a write'
                      }
                    >
                      <span>Replicate</span>
                    </PixelButton>
                  </div>

                  {selectedNode.role !== 'leader' && (() => {
                    const activeLeader = snapshot.nodes.find(
                      (n) => n.status === 'online' && n.role === 'leader'
                    );
                    return (
                      <div className="flex items-center justify-between gap-2 px-2 py-1 bg-[#0b1020] border border-[#252c45] text-[10px] text-slate-400">
                        {activeLeader ? (
                          <>
                            <span>Only the LEADER accepts writes.</span>
                            <button
                              type="button"
                              onClick={() => selectNode(activeLeader.id)}
                              className="text-[#34f59a] hover:underline font-bold shrink-0 cursor-pointer"
                            >
                              Select {activeLeader.label}
                            </button>
                          </>
                        ) : (
                          <span>No leader yet — press Start or click Start Election below.</span>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              <div className="space-y-1 max-h-28 overflow-y-auto pt-1 border-t border-[#1b2033]">
                {selectedNode.raft.log.length === 0 ? (
                  <p className="text-[10px] text-slate-500">Replicated log is empty.</p>
                ) : (
                  selectedNode.raft.log.map((entry) => {
                    const committed = entry.index <= selectedNode.raft!.commitIndex;
                    return (
                      <div
                        key={entry.index}
                        className="flex items-center justify-between gap-2 px-1.5 py-0.5 bg-[#0b1020] border border-[#1f263d] text-[10px] tabular-nums"
                      >
                        <span className="text-slate-300 truncate">
                          #{entry.index} [T{entry.term}] {entry.command}
                        </span>
                        <span
                          className={
                            committed
                              ? 'text-[#34f59a] font-bold shrink-0'
                              : 'text-[#fde047] shrink-0'
                          }
                        >
                          {committed ? 'COMMITTED' : 'PENDING'}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Crash / Restart & Election Actions */}
          <div className="space-y-2">
            <SectionHeader title="Actions" accent="pink" />
            <div className="grid grid-cols-2 gap-2">
              {selectedNode.status === 'online' ? (
                <PixelButton
                  variant="danger"
                  onClick={() => crashNode(selectedNode.id)}
                  className={
                    highlights.crashLeaderButton &&
                    (selectedNode.role === 'leader' ||
                      selectedNode.id === highestOnlineServerId)
                      ? 'ring-2 ring-[#fb7185] animate-pulse'
                      : ''
                  }
                >
                  <Skull className="w-3.5 h-3.5" />
                  <span>Crash Node</span>
                </PixelButton>
              ) : (
                <PixelButton
                  variant="mint"
                  onClick={() => restartNode(selectedNode.id)}
                  className={
                    highlights.restartNodeButton
                      ? 'ring-2 ring-[#34f59a] animate-pulse'
                      : ''
                  }
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>Restart Node</span>
                </PixelButton>
              )}

              <PixelButton
                variant="pink"
                disabled={selectedNode.status !== 'online'}
                onClick={() => triggerElection(selectedNode.id)}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Start Election</span>
              </PixelButton>
            </div>
          </div>

          {/* Server Messaging */}
          {selectedNode.status === 'online' && (
            <div className="space-y-2">
              <SectionHeader title="Send Message" accent="mint" />
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Destination Node"
                  value={targetNodeId}
                  onChange={(e) => setTargetNodeId(e.target.value)}
                  disabled={otherNodes.length === 0}
                  className="px-2 py-1.5 bg-[#06070d] border-2 border-[#252c45] text-slate-100 disabled:opacity-50"
                >
                  {otherNodes.length === 0 ? (
                    <option value="">Need 2+ devices</option>
                  ) : (
                    otherNodes.map((peer) => (
                      <option key={peer.id} value={peer.id}>
                        To: {peer.label}
                      </option>
                    ))
                  )}
                </select>

                <select
                  aria-label="Message Type"
                  value={serverMsgKind}
                  onChange={(e) => setServerMsgKind(e.target.value as 'PING' | 'DATA')}
                  className="px-2 py-1.5 bg-[#06070d] border-2 border-[#252c45] text-slate-100"
                >
                  <option value="PING">PING</option>
                  <option value="DATA">DATA</option>
                </select>
              </div>

              {serverMsgKind === 'DATA' && (
                <input
                  type="text"
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="Payload text..."
                  className="w-full px-2 py-1.5 bg-[#06070d] border-2 border-[#252c45] text-slate-100"
                />
              )}

              <PixelButton
                variant="cyan"
                className={`w-full ${
                  highlights.sendMessageButton ? 'ring-2 ring-[#38bdf8] animate-pulse' : ''
                }`}
                disabled={!targetNodeId}
                onClick={() =>
                  sendMessage(
                    selectedNode.id,
                    targetNodeId,
                    serverMsgKind,
                    serverMsgKind === 'DATA' ? { text: msgText } : undefined
                  )
                }
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send {serverMsgKind}</span>
              </PixelButton>
            </div>
          )}

          {playgroundMode === 'free' && (
            <div className="pt-2 border-t border-[#252c45]">
              <PixelButton
                variant="neutral"
                size="xs"
                className="w-full"
                onClick={() => removeNode(selectedNode.id)}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove Server</span>
              </PixelButton>
            </div>
          )}
        </>
      )}

      {/* CLIENT / USER REQUEST GENERATOR VIEW */}
      {selectedNode && isClient && (
        <>
          <div className="p-2.5 bg-[#06070d] border-2 border-[#252c45] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <StatusIndicator
                status={selectedNode.status === 'crashed' ? 'crashed' : 'online'}
              />
              <span className="text-[10px] font-bold text-[#38bdf8] uppercase">
                {DEVICE_LABELS[selectedNode.deviceType]}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums">
              Sent: <strong className="text-slate-200">{selectedNode.messagesSent}</strong> •
              Responses:{' '}
              <strong className="text-slate-200">{selectedNode.messagesReceived}</strong>
            </div>
          </div>

          <div className="space-y-2">
            <SectionHeader title="Client Details" accent="cyan" />
            <label className="block">
              <span className="block text-[10px] text-slate-400 mb-1">NAME</span>
              <input
                type="text"
                aria-label="Client name"
                value={selectedNode.label}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { label: e.target.value })
                }
                className="w-full px-2 py-1.5 bg-[#06070d] border-2 border-[#252c45] text-slate-100 focus:outline-none focus:border-[#38bdf8]"
              />
            </label>
          </div>

          <div className="space-y-2">
            <SectionHeader title="Send Request" accent="mint" />
            <label className="block">
              <span className="block text-[10px] text-slate-400 mb-1">REQUEST TYPE</span>
              <select
                aria-label="Request type"
                value={requestType}
                onChange={(e) => setRequestType(e.target.value as ClientRequestType)}
                className="w-full px-2 py-1.5 bg-[#06070d] border-2 border-[#252c45] text-slate-100"
              >
                <option value="READ">READ Query</option>
                <option value="WRITE">WRITE Mutation</option>
                <option value="PING">PING Health Check</option>
                <option value="DATA">Custom DATA</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-[10px] text-slate-400 mb-1">TARGET SERVER</span>
              <select
                aria-label="Target server"
                value={targetNodeId}
                onChange={(e) => setTargetNodeId(e.target.value)}
                disabled={availableTargets.length === 0}
                className="w-full px-2 py-1.5 bg-[#06070d] border-2 border-[#252c45] text-slate-100 disabled:opacity-50"
              >
                {availableTargets.length === 0 ? (
                  <option value="">No target servers</option>
                ) : (
                  availableTargets.map((srv) => (
                    <option key={srv.id} value={srv.id}>
                      {srv.label}
                      {srv.role === 'leader' ? ' (Leader)' : ''}
                    </option>
                  ))
                )}
              </select>
            </label>

            <PixelButton
              variant="mint"
              className={`w-full ${
                highlights.sendMessageButton ? 'ring-2 ring-[#34f59a] animate-pulse' : ''
              }`}
              disabled={selectedNode.status !== 'online' || !targetNodeId}
              onClick={() => dispatchClientRequest(1)}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Request</span>
            </PixelButton>

            {selectedNode.deviceType === 'request_generator' && (
              <PixelButton
                variant="cyan"
                size="xs"
                className="w-full"
                disabled={selectedNode.status !== 'online' || !targetNodeId}
                onClick={() => dispatchClientRequest(3)}
              >
                <Zap className="w-3 h-3" />
                <span>Send Burst (3x)</span>
              </PixelButton>
            )}
          </div>

          <div
            className={`grid ${
              playgroundMode === 'free' ? 'grid-cols-2' : 'grid-cols-1'
            } gap-2 pt-2 border-t border-[#252c45]`}
          >
            {selectedNode.status === 'online' ? (
              <PixelButton
                variant="danger"
                size="xs"
                onClick={() => crashNode(selectedNode.id)}
              >
                <Skull className="w-3 h-3" />
                <span>Crash Device</span>
              </PixelButton>
            ) : (
              <PixelButton
                variant="mint"
                size="xs"
                onClick={() => restartNode(selectedNode.id)}
              >
                <Power className="w-3 h-3" />
                <span>Restart</span>
              </PixelButton>
            )}

            {playgroundMode === 'free' && (
              <PixelButton
                variant="neutral"
                size="xs"
                onClick={() => removeNode(selectedNode.id)}
              >
                <Trash2 className="w-3 h-3" />
                <span>Remove</span>
              </PixelButton>
            )}
          </div>
        </>
      )}

      {/* CONNECTION VIEW */}
      {selectedLink && (
        <>
          <div className="p-2.5 bg-[#06070d] border-2 border-[#252c45] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400">CONNECTION STATE</span>
              <StatusIndicator
                status={selectedLink.enabled ? 'online' : 'down'}
                label={selectedLink.enabled ? 'CONNECTED' : 'DISCONNECTED'}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#1b2033] text-[11px]">
              <div>
                <span className="block text-[9px] text-slate-500">SOURCE</span>
                <strong className="text-slate-100">
                  {snapshot.nodes.find((n) => n.id === selectedLink.sourceId)?.label ??
                    selectedLink.sourceId}
                </strong>
              </div>
              <div>
                <span className="block text-[9px] text-slate-500">DESTINATION</span>
                <strong className="text-slate-100">
                  {snapshot.nodes.find((n) => n.id === selectedLink.targetId)?.label ??
                    selectedLink.targetId}
                </strong>
              </div>
            </div>
          </div>

          <SectionHeader title="Link Parameters" accent="muted" />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400 uppercase">
                Latency (ms)
              </span>
              <input
                type="number"
                aria-label="Connection latency in ms"
                min={10}
                max={1500}
                step={10}
                value={selectedLink.latencyMs}
                onChange={(e) =>
                  updateLink(selectedLink.id, { latencyMs: Number(e.target.value) })
                }
                className="w-20 px-1.5 py-0.5 text-right font-bold bg-[#06070d] border-2 border-[#252c45] text-[#34f59a] tabular-nums focus:outline-none focus:border-[#34f59a]"
              />
            </div>
            <input
              type="range"
              aria-label="Connection latency slider"
              min={10}
              max={1500}
              step={10}
              value={selectedLink.latencyMs}
              onChange={(e) =>
                updateLink(selectedLink.id, { latencyMs: Number(e.target.value) })
              }
              className="w-full accent-[#34f59a] cursor-pointer"
            />
          </div>

          <div
            className={`space-y-1.5 ${
              highlights.linkLossControl ? 'p-2 border border-[#ff4fa3] bg-[#ff4fa3]/5' : ''
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-400 uppercase">
                Message Loss
              </span>
              <span className="font-bold text-[#ff7ec0] tabular-nums">
                {Math.round(selectedLink.dropProbability * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Connection packet drop rate"
              min={0}
              max={100}
              step={5}
              value={Math.round(selectedLink.dropProbability * 100)}
              onChange={(e) =>
                updateLink(selectedLink.id, {
                  dropProbability: Number(e.target.value) / 100,
                })
              }
              className="w-full accent-[#ff4fa3] cursor-pointer"
            />
          </div>

          <div
            className={`grid ${
              playgroundMode === 'free' ? 'grid-cols-2' : 'grid-cols-1'
            } gap-2 pt-2 border-t border-[#252c45]`}
          >
            <PixelButton
              variant={selectedLink.enabled ? 'danger' : 'mint'}
              onClick={() =>
                updateLink(selectedLink.id, { enabled: !selectedLink.enabled })
              }
            >
              {selectedLink.enabled ? (
                <>
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>Disconnect Link</span>
                </>
              ) : (
                <>
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Reconnect Link</span>
                </>
              )}
            </PixelButton>

            {playgroundMode === 'free' && (
              <PixelButton
                variant="neutral"
                onClick={() => removeLink(selectedLink.id)}
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>Delete Link</span>
              </PixelButton>
            )}
          </div>
        </>
      )}
    </PixelPanel>
  );
}
