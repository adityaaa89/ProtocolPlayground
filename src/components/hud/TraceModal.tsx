import { useEffect, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileJson,
  Play,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import {
  getFaultTraceMetadata,
  validateAndParseFaultTrace,
} from '../../simulation-engine';
import { useSimulationStore } from '../../store/useSimulationStore';
import type { FaultTrace, FaultTraceAction } from '../../types/simulation';
import { PixelBorder, PixelButton, SectionHeader } from '../ui';

interface TraceModalProps {
  open: boolean;
  onClose: () => void;
}

function formatActionSummary(act: FaultTraceAction): string {
  switch (act.type) {
    case 'CRASH_NODE':
      return `Crash ${act.nodeId}`;
    case 'RESTART_NODE':
      return `Restart ${act.nodeId}`;
    case 'DISCONNECT_LINK':
      return `Disconnect ${act.linkId}`;
    case 'RECONNECT_LINK':
      return `Reconnect ${act.linkId}`;
    case 'CHANGE_PACKET_LOSS':
      return `Loss ${Math.round(act.dropProbability * 100)}% on ${act.linkId}`;
    case 'CHANGE_LATENCY':
      return `Latency ${act.latencyMs}ms on ${act.linkId}`;
    case 'TRIGGER_ELECTION':
      return act.nodeId ? `Trigger election (${act.nodeId})` : 'Trigger election';
    case 'SEND_MESSAGE':
      return `${act.kind} ${act.originId} → ${act.destinationId}`;
    case 'SUBMIT_RAFT_COMMAND':
      return `Raft commit "${act.command}"`;
  }
}

export function TraceModal({ open, onClose }: TraceModalProps) {
  const loadedFaultTrace = useSimulationStore((s) => s.loadedFaultTrace);
  const exportFaultTrace = useSimulationStore((s) => s.exportFaultTrace);
  const importFaultTrace = useSimulationStore((s) => s.importFaultTrace);
  const replayFaultTrace = useSimulationStore((s) => s.replayFaultTrace);

  const [tab, setTab] = useState<'export' | 'import'>('export');
  const [importDraft, setImportDraft] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [previewTrace, setPreviewTrace] = useState<FaultTrace | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setImportErrors([]);
    if (loadedFaultTrace) {
      setPreviewTrace(loadedFaultTrace);
      setImportDraft(JSON.stringify(loadedFaultTrace, null, 2));
    } else {
      const current = exportFaultTrace();
      setPreviewTrace(current);
    }
  }, [open, loadedFaultTrace, exportFaultTrace]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const exportedTrace = exportFaultTrace();
  const exportedJson = JSON.stringify(exportedTrace, null, 2);
  const activeMetadata =
    tab === 'export'
      ? getFaultTraceMetadata(exportedTrace)
      : previewTrace
      ? getFaultTraceMetadata(previewTrace)
      : null;
  const activeActions =
    tab === 'export' ? exportedTrace.actions : previewTrace?.actions ?? [];

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard?.writeText(exportedJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([exportedJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `protocol-trace-seed-${exportedTrace.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setImportDraft(text);
      const checked = validateAndParseFaultTrace(text);
      if (checked.valid) {
        setPreviewTrace(checked.trace);
        setImportErrors([]);
      } else {
        setPreviewTrace(null);
        setImportErrors(checked.errors);
      }
    };
    reader.readAsText(file);
  };

  const handleValidateDraft = (): FaultTrace | null => {
    const checked = validateAndParseFaultTrace(importDraft);
    if (!checked.valid) {
      setPreviewTrace(null);
      setImportErrors(checked.errors);
      return null;
    }
    setPreviewTrace(checked.trace);
    setImportErrors([]);
    return checked.trace;
  };

  const handleReplayImported = () => {
    const res = importFaultTrace(importDraft, true);
    if (!res.ok) {
      setImportErrors(res.errors);
      return;
    }
    setImportErrors([]);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Deterministic Fault Trace Export and Replay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <PixelBorder accent="cyan" className="w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <header className="flex items-center justify-between px-4 py-3 bg-[#101624] border-b-2 border-[#252c45]">
          <div className="flex items-center gap-2">
            <FileJson className="w-4 h-4 text-[#38bdf8]" />
            <h2 className="font-pixel text-xs text-[#38bdf8]">
              FAULT TRACE // DETERMINISTIC EXPORT &amp; REPLAY
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
            aria-label="Close trace modal"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Sub-navigation Tabs */}
        <div className="flex items-center gap-2 px-4 py-2 bg-[#0b0e17] border-b border-[#252c45]">
          <PixelButton
            variant={tab === 'export' ? 'mint' : 'neutral'}
            size="xs"
            active={tab === 'export'}
            onClick={() => setTab('export')}
          >
            <span>Export Current Trace</span>
          </PixelButton>
          <PixelButton
            variant={tab === 'import' ? 'cyan' : 'neutral'}
            size="xs"
            active={tab === 'import'}
            onClick={() => setTab('import')}
          >
            <span>Import &amp; Replay JSON</span>
          </PixelButton>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-xs">
          {/* Trace Metadata Display */}
          {activeMetadata && (
            <div className="space-y-2">
              <SectionHeader title="Trace Metadata" accent="mint" />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="block text-[9px] text-slate-400">VERSIONS</span>
                  <strong className="text-slate-100">
                    Trace v{activeMetadata.traceVersion} / Sim v{activeMetadata.simulationVersion}
                  </strong>
                </div>
                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="block text-[9px] text-slate-400">SEED / ALGO</span>
                  <strong className="text-[#34f59a] tabular-nums">
                    {activeMetadata.seed} • {activeMetadata.algorithm}
                  </strong>
                </div>
                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="block text-[9px] text-slate-400">INITIAL TOPOLOGY</span>
                  <strong className="text-[#38bdf8] tabular-nums">
                    {activeMetadata.nodeCount} nodes / {activeMetadata.linkCount} links
                  </strong>
                </div>
                <div className="p-2 bg-[#06070d] border border-[#252c45]">
                  <span className="block text-[9px] text-slate-400">FAULT ACTIONS</span>
                  <strong className="text-[#fde047] tabular-nums">
                    {activeMetadata.actionCount} ({activeMetadata.durationMs}ms)
                  </strong>
                </div>
              </div>
            </div>
          )}

          {/* Recorded / Imported Timestamped Actions Preview */}
          <div className="space-y-1.5">
            <SectionHeader
              title="Timestamped Fault Actions"
              accent="yellow"
              rightText={`${activeActions.length} total`}
            />
            <div className="max-h-28 overflow-y-auto p-2 bg-[#06070d] border border-[#252c45] space-y-1 font-mono text-[10px]">
              {activeActions.length === 0 ? (
                <p className="text-slate-400">
                  No fault or protocol actions recorded yet. Crash nodes, toggle links, adjust latency/loss, or trigger elections while running.
                </p>
              ) : (
                activeActions.map((act) => (
                  <div
                    key={`${act.seq}-${act.simTimeMs}`}
                    className="flex items-center gap-2 text-slate-200"
                  >
                    <span className="text-[#fde047] tabular-nums w-16 shrink-0">
                      T={act.simTimeMs}ms
                    </span>
                    <span className="px-1 border border-[#252c45] text-[#ff85c2] shrink-0">
                      {act.type}
                    </span>
                    <span className="truncate text-slate-300">
                      {formatActionSummary(act)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {tab === 'export' ? (
            <div className="space-y-2">
              <SectionHeader title="Exported JSON Trace" accent="cyan" />
              <textarea
                readOnly
                aria-label="Exported fault trace JSON"
                value={exportedJson}
                rows={7}
                className="w-full p-2.5 bg-[#06070d] border-2 border-[#252c45] font-mono text-[10px] text-slate-200 focus:outline-none focus:border-[#34f59a]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <PixelButton variant="mint" size="sm" onClick={handleCopyJson}>
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied JSON' : 'Copy JSON'}</span>
                  </PixelButton>
                  <PixelButton variant="cyan" size="sm" onClick={handleDownloadJson}>
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .json</span>
                  </PixelButton>
                </div>

                <PixelButton
                  variant="pink"
                  size="sm"
                  disabled={exportedTrace.initialConfiguration.nodes.length === 0}
                  onClick={() => {
                    replayFaultTrace(true);
                    onClose();
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset &amp; Replay Current</span>
                </PixelButton>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionHeader title="Paste or Upload JSON Trace" accent="cyan" />
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#111426] border-2 border-slate-600 hover:border-[#38bdf8] text-[11px] font-semibold text-slate-200 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#38bdf8]" />
                  <span>Load .json File</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              <textarea
                aria-label="Paste fault trace JSON"
                value={importDraft}
                onChange={(e) => {
                  setImportDraft(e.target.value);
                  setImportErrors([]);
                }}
                placeholder="Paste exported FaultTrace JSON here..."
                rows={7}
                className="w-full p-2.5 bg-[#06070d] border-2 border-[#252c45] font-mono text-[10px] text-slate-200 focus:outline-none focus:border-[#38bdf8]"
              />

              {importErrors.length > 0 && (
                <div
                  role="alert"
                  className="p-2.5 bg-[#2a0c14] border border-[#fb7185] text-[10px] text-[#fb7185] space-y-1"
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Trace validation failed:</span>
                  </div>
                  <ul className="list-disc list-inside space-y-0.5">
                    {importErrors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <PixelButton variant="neutral" size="sm" onClick={handleValidateDraft}>
                  <span>Validate JSON</span>
                </PixelButton>
                <div className="flex items-center gap-2">
                  {loadedFaultTrace && (
                    <PixelButton
                      variant="pink"
                      size="sm"
                      onClick={() => {
                        replayFaultTrace(true);
                        onClose();
                      }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset &amp; Replay</span>
                    </PixelButton>
                  )}
                  <PixelButton variant="mint" size="sm" onClick={handleReplayImported}>
                    <Play className="w-3.5 h-3.5" />
                    <span>Replay Trace</span>
                  </PixelButton>
                </div>
              </div>
            </div>
          )}
        </div>
      </PixelBorder>
    </div>
  );
}
