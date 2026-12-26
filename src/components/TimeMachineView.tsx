import { useCallback, useEffect, useState } from 'react';
import { Camera, History, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type { SnapshotDetail, SnapshotSummary } from '../types';

interface TimeMachineViewProps {
  projectId: string;
  onRestored: (restoredFiles: string[]) => void;
}

const TRIGGER_LABELS: Record<string, string> = {
  manual: 'Manual',
  save: 'Save',
  'ai-patch': 'Before AI fix',
  run: 'Run',
  'restore-backup': 'Pre-restore backup',
};

export function TimeMachineView({ projectId, onRestored }: TimeMachineViewProps) {
  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [detail, setDetail] = useState<SnapshotDetail | null>(null);
  const [activeDiffPath, setActiveDiffPath] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const { snapshots: list } = await api.listSnapshots(projectId);
      setSnapshots(list);
      setSelectedIndex((idx) => (list.length === 0 ? 0 : Math.min(idx, list.length - 1)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load snapshots.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const activeSnap = snapshots[selectedIndex] || null;

  useEffect(() => {
    if (!activeSnap) {
      setDetail(null);
      setActiveDiffPath(null);
      return;
    }
    let cancelled = false;
    api
      .getSnapshot(projectId, activeSnap.id)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        const firstChanged = d.diffs.find((f) => f.status !== 'unchanged') || d.diffs[0];
        setActiveDiffPath(firstChanged?.path || null);
      })
      .catch((err) => {
        if (!cancelled) setErrorMsg(err instanceof Error ? err.message : 'Unable to inspect snapshot.');
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, activeSnap?.id]);

  const handleSaveSnapshot = async () => {
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const { snapshot } = await api.createSnapshot(projectId, label.trim() || 'Checkpoint', 'manual');
      setLabel('');
      await loadList();
      setSelectedIndex(0);
      setStatusMsg(`Saved snapshot "${snapshot.label}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create snapshot.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (filePath?: string) => {
    if (!activeSnap) return;
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await api.restoreSnapshot(projectId, activeSnap.id, filePath);
      await loadList();
      onRestored(res.restoredFiles);
      setStatusMsg(
        filePath
          ? `Restored ${filePath} (backup snapshot created automatically).`
          : `Restored ${res.restoredFiles.length} file(s) (backup snapshot created automatically).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    setErrorMsg('');
    try {
      await api.deleteSnapshot(projectId, id);
      await loadList();
      setStatusMsg('Snapshot deleted.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete snapshot.');
    } finally {
      setBusy(false);
    }
  };

  const selectedFileDiff = detail?.diffs.find((d) => d.path === activeDiffPath) || null;
  const changedCount = detail ? detail.diffs.filter((d) => d.status !== 'unchanged').length : 0;

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      {/* Header */}
      <div className="h-12 px-5 flex items-center justify-between gap-4 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div className="min-w-0">
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] flex items-center gap-2">
            <History className="w-4 h-4 text-[#0f766e] dark:text-[#2dd4bf]" />
            Code Time-Machine
          </h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c] truncate">
            Automatic local snapshots saved before runs, AI patches, and manual checkpoints
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSaveSnapshot();
            }}
            placeholder="Snapshot label..."
            className="w-44 px-2.5 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
          />
          <button
            onClick={() => void handleSaveSnapshot()}
            disabled={busy}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Save Snapshot
          </button>
          <button
            onClick={() => void loadList()}
            title="Refresh snapshots"
            className="p-1.5 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] hover:border-[#14b8a6] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Feedback banners */}
      {(statusMsg || errorMsg) && (
        <div
          className={`px-5 py-2 text-xs border-b shrink-0 ${
            errorMsg
              ? 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20'
              : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
          }`}
        >
          {errorMsg || statusMsg}
        </div>
      )}

      {/* Interactive Timeline Scrubber */}
      {snapshots.length > 0 && (
        <div className="px-5 py-3 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">
              Timeline scrubber
              {activeSnap && (
                <span className="font-normal text-[#4e635d] dark:text-[#8aa39c]">
                  {' '}· {activeSnap.label} ({TRIGGER_LABELS[activeSnap.trigger] || activeSnap.trigger})
                </span>
              )}
            </span>
            <span className="font-mono text-[11px] text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
              {snapshots.length - selectedIndex} / {snapshots.length}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, snapshots.length - 1)}
            value={Math.max(0, snapshots.length - 1 - selectedIndex)}
            onChange={(e) => {
              const sliderVal = Number(e.target.value);
              setSelectedIndex(snapshots.length - 1 - sliderVal);
            }}
            aria-label="Scrub project history timeline"
            className="w-full accent-[#0f766e] cursor-pointer"
          />
          <div className="flex items-center justify-between text-[11px] text-[#4e635d] dark:text-[#8aa39c] mt-1 font-mono tabular-nums">
            <span>Oldest ({new Date(snapshots[snapshots.length - 1].createdAt).toLocaleTimeString()})</span>
            <span>Newest ({new Date(snapshots[0].createdAt).toLocaleTimeString()})</span>
          </div>
        </div>
      )}

      {/* Main split */}
      {snapshots.length === 0 && !loading ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <History className="w-9 h-9 text-[#0f766e] dark:text-[#2dd4bf] mb-3" />
          <h2 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] mb-1">No snapshots yet</h2>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c] max-w-sm mb-4">
            Save a checkpoint now or keep coding — Glyder also creates automatic snapshots whenever you save manually, run files, or apply an AI patch.
          </p>
          <button
            onClick={() => void handleSaveSnapshot()}
            className="px-4 py-2 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer"
          >
            Create First Snapshot
          </button>
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Snapshot list */}
          <aside className="w-64 border-r border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-y-auto shrink-0 divide-y divide-[#d5e1dc] dark:divide-[#213832]">
            {snapshots.map((snap, idx) => {
              const active = idx === selectedIndex;
              return (
                <div
                  key={snap.id}
                  onClick={() => setSelectedIndex(idx)}
                  className={`p-3 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#0f766e]/10 text-[#0f1f1b] dark:text-[#e6f2ef]'
                      : 'hover:bg-[#f7faf8] dark:hover:bg-[#162622]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium truncate">{snap.label}</p>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDelete(snap.id);
                      }}
                      title="Delete snapshot"
                      className="p-0.5 rounded text-[#4e635d] hover:text-red-500 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] mt-1 font-mono tabular-nums">
                    {TRIGGER_LABELS[snap.trigger] || snap.trigger} · {snap.fileCount} files
                  </p>
                  <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                    {new Date(snap.createdAt).toLocaleString()}
                  </p>
                </div>
              );
            })}
          </aside>

          {/* Diff preview & restore controls */}
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
            {activeSnap && detail && (
              <>
                <div className="px-4 py-2.5 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div className="text-xs text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                    <span className="font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">{changedCount}</span> file(s) changed vs current workspace
                  </div>
                  <div className="flex items-center gap-2">
                    {activeDiffPath && selectedFileDiff?.status !== 'added' && selectedFileDiff?.status !== 'unchanged' && (
                      <button
                        onClick={() => void handleRestore(activeDiffPath)}
                        disabled={busy}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore {activeDiffPath.split('/').pop()}
                      </button>
                    )}
                    <button
                      onClick={() => void handleRestore()}
                      disabled={busy}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore Full Snapshot
                    </button>
                  </div>
                </div>

                <div className="flex-1 flex min-h-0 overflow-hidden">
                  {/* File list inside snapshot */}
                  <div className="w-56 border-r border-[#d5e1dc] dark:border-[#213832] overflow-y-auto shrink-0 divide-y divide-[#d5e1dc] dark:divide-[#213832]">
                    {detail.diffs.map((file) => {
                      const active = file.path === activeDiffPath;
                      return (
                        <button
                          key={file.path}
                          onClick={() => setActiveDiffPath(file.path)}
                          className={`w-full text-left px-3 py-2 text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#ebf2ef] dark:bg-[#162622] font-medium text-[#0f1f1b] dark:text-[#e6f2ef]'
                              : 'hover:bg-[#f7faf8] dark:hover:bg-[#162622] text-[#374151] dark:text-[#c8ddd7]'
                          }`}
                        >
                          <p className="font-mono truncate">{file.path}</p>
                          <p className="text-[11px] font-mono tabular-nums mt-0.5 text-[#4e635d] dark:text-[#8aa39c]">
                            {file.status === 'unchanged'
                              ? 'unchanged'
                              : `${file.status} · +${file.added} -${file.removed}`}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Diff body */}
                  <div className="flex-1 overflow-auto p-4 font-mono text-xs bg-[#f4f8f6] dark:bg-[#0b1412]">
                    {!selectedFileDiff ? (
                      <p className="text-[#4e635d] dark:text-[#8aa39c]">Select a file to inspect differences.</p>
                    ) : selectedFileDiff.status === 'unchanged' ? (
                      <p className="font-sans text-[#4e635d] dark:text-[#8aa39c]">
                        {selectedFileDiff.path} matches the current workspace exactly.
                      </p>
                    ) : (
                      <div className="space-y-0.5">
                        {selectedFileDiff.diff.split('\n').map((line, i) => {
                          const isAdd = line.startsWith('+ ');
                          const isDel = line.startsWith('- ');
                          const isSkip = line === '...';
                          return (
                            <div
                              key={i}
                              className={`px-2 py-0.5 whitespace-pre-wrap break-all rounded-sm ${
                                isAdd
                                  ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                                  : isDel
                                  ? 'bg-red-500/15 text-red-800 dark:text-red-300'
                                  : isSkip
                                  ? 'text-[#4e635d] dark:text-[#8aa39c] italic'
                                  : 'text-[#1f2937] dark:text-[#c8ddd7]'
                              }`}
                            >
                              {line}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
