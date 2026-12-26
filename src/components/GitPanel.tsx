import { useEffect, useState } from 'react';
import { GitBranch, Minus, Plus, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import type { GitOverview } from '../types';

interface GitPanelProps {
  projectId: string;
  onBranchChange: (branch: string) => void;
}

export function GitPanel({ projectId, onBranchChange }: GitPanelProps) {
  const [git, setGit] = useState<GitOverview | null>(null);
  const [commitMsg, setCommitMsg] = useState('');
  const [newBranch, setNewBranch] = useState('');
  const [diffState, setDiffState] = useState<{ path: string; diff: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const data = await api.gitStatus(projectId);
      setGit(data);
      if (data.branch) onBranchChange(data.branch);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Git status.');
    }
  };

  useEffect(() => {
    void load();
    setDiffState(null);
  }, [projectId]);

  const handleAction = async (fn: () => Promise<GitOverview>) => {
    setBusy(true);
    setError('');
    try {
      const next = await fn();
      setGit(next);
      if (next.branch) onBranchChange(next.branch);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Git action failed.');
    } finally {
      setBusy(false);
    }
  };

  const viewDiff = async (filePath: string, staged: boolean) => {
    try {
      const { diff } = await api.gitDiff(projectId, filePath, staged);
      setDiffState({ path: filePath, diff });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load diff.');
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Source Control</h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
            {git?.initialized ? `Branch: ${git.branch} · ${git.changes.length} pending change(s)` : 'Repository not initialized'}
          </p>
        </div>
        <button
          onClick={() => void load()}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="px-5 py-2 text-xs text-red-600 dark:text-red-400 bg-red-500/10 border-b border-red-500/20">
          {error}
        </div>
      )}

      {!git?.initialized ? (
        <div className="p-8 text-center">
          <p className="text-sm text-[#4e635d] dark:text-[#8aa39c] mb-4">
            This project is not yet a Git repository. Initialize Git to track changes, branches, diffs, and commits.
          </p>
          <button
            disabled={busy}
            onClick={() => void handleAction(() => api.gitInit(projectId))}
            className="px-4 py-2 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer"
          >
            Initialize Repository
          </button>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 divide-y lg:divide-y-0 lg:divide-x divide-[#d5e1dc] dark:divide-[#213832]">
          {/* Left column: staging, commit, branches */}
          <div className="lg:col-span-5 flex flex-col min-h-0 overflow-y-auto bg-white dark:bg-[#101c19]">
            <div className="p-4 border-b border-[#d5e1dc] dark:border-[#213832] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Commit Changes</span>
                <button
                  disabled={busy}
                  onClick={() => void handleAction(() => api.gitStage(projectId))}
                  className="text-xs text-[#0f766e] dark:text-[#2dd4bf] hover:underline cursor-pointer"
                >
                  Stage All
                </button>
              </div>
              <textarea
                rows={2}
                value={commitMsg}
                onChange={(e) => setCommitMsg(e.target.value)}
                placeholder="Write a clear commit message..."
                className="w-full px-2.5 py-2 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
              />
              <button
                disabled={busy || !commitMsg.trim()}
                onClick={async () => {
                  await handleAction(() => api.gitCommit(projectId, commitMsg));
                  setCommitMsg('');
                }}
                className="w-full py-1.5 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer"
              >
                Commit Staged Changes
              </button>
            </div>

            {/* Working tree & staged files */}
            <div className="p-4 border-b border-[#d5e1dc] dark:border-[#213832]">
              <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] mb-2">Changes</h2>
              {git.changes.length === 0 ? (
                <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">Working tree clean.</p>
              ) : (
                <div className="divide-y divide-[#d5e1dc] dark:divide-[#213832] border border-[#d5e1dc] dark:border-[#213832] rounded-md">
                  {git.changes.map((c, idx) => (
                    <div
                      key={`${c.path}-${c.staged}-${idx}`}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#f7faf8] dark:hover:bg-[#162622]"
                    >
                      <button
                        onClick={() => void viewDiff(c.path, c.staged)}
                        className="flex items-center gap-2 min-w-0 text-left flex-1 cursor-pointer"
                      >
                        <span
                          className={`font-mono font-semibold w-4 shrink-0 ${
                            c.status === 'D' ? 'text-red-500' : c.staged ? 'text-emerald-500' : 'text-amber-500'
                          }`}
                        >
                          {c.status}
                        </span>
                        <span className="truncate font-mono text-[#0f1f1b] dark:text-[#e6f2ef]">{c.path}</span>
                      </button>
                      <span className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] shrink-0">
                        {c.staged ? 'staged' : 'unstaged'}
                      </span>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void handleAction(() =>
                            c.staged ? api.gitUnstage(projectId, c.path) : api.gitStage(projectId, c.path),
                          )
                        }
                        title={c.staged ? 'Unstage' : 'Stage'}
                        className="p-1 rounded hover:bg-[#d5e1dc] dark:hover:bg-[#28443d] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
                      >
                        {c.staged ? <Minus className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Branches */}
            <div className="p-4 border-b border-[#d5e1dc] dark:border-[#213832] space-y-2.5">
              <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Branches</h2>
              <div className="flex flex-wrap gap-1.5">
                {git.branches.map((b) => (
                  <button
                    key={b}
                    disabled={busy}
                    onClick={() => void handleAction(() => api.gitBranch(projectId, b, 'checkout'))}
                    className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded border cursor-pointer ${
                      b === git.branch
                        ? 'border-[#14b8a6] bg-[#14b8a6]/10 text-[#0f766e] dark:text-[#2dd4bf]'
                        : 'border-[#d5e1dc] dark:border-[#213832] text-[#374151] dark:text-[#c8ddd7] hover:border-[#14b8a6]'
                    }`}
                  >
                    <GitBranch className="w-3 h-3" />
                    {b}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newBranch.trim()) return;
                  void handleAction(() => api.gitBranch(projectId, newBranch.trim(), 'create')).then(() =>
                    setNewBranch(''),
                  );
                }}
                className="flex items-center gap-2"
              >
                <input
                  value={newBranch}
                  onChange={(e) => setNewBranch(e.target.value)}
                  placeholder="New branch name..."
                  className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
                />
                <button
                  type="submit"
                  disabled={busy || !newBranch.trim()}
                  className="px-3 py-1.5 text-xs font-medium rounded border border-[#d5e1dc] dark:border-[#213832] hover:border-[#14b8a6] text-[#0f1f1b] dark:text-[#e6f2ef] cursor-pointer disabled:opacity-50"
                >
                  Create
                </button>
              </form>
            </div>

            {/* Commit history */}
            <div className="p-4">
              <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] mb-2">Recent Commits</h2>
              <div className="divide-y divide-[#d5e1dc] dark:divide-[#213832]">
                {git.commits.map((commit) => (
                  <div key={commit.hash} className="py-2 text-xs">
                    <p className="font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">{commit.message}</p>
                    <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] mt-0.5 font-mono">
                      {commit.hash} · {commit.author} · {commit.date}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right column: visual diff inspector */}
          <div className="lg:col-span-7 flex flex-col min-h-0 overflow-hidden bg-[#f4f8f6] dark:bg-[#0b1412]">
            <div className="h-9 px-4 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
              <span className="text-xs font-mono text-[#0f1f1b] dark:text-[#e6f2ef]">
                {diffState ? `Diff · ${diffState.path}` : 'Select a changed file to inspect diff'}
              </span>
            </div>
            <div className="flex-1 overflow-auto p-4 font-mono text-xs leading-6">
              {!diffState ? (
                <p className="font-sans text-xs text-[#4e635d] dark:text-[#8aa39c]">
                  Click any file in the Changes list to inspect line-by-line additions and removals.
                </p>
              ) : (
                diffState.diff.split(/\r?\n/).map((line, i) => {
                  const isAdd = line.startsWith('+') && !line.startsWith('+++');
                  const isDel = line.startsWith('-') && !line.startsWith('---');
                  const isHunk = line.startsWith('@@');
                  return (
                    <div
                      key={i}
                      className={`px-2 whitespace-pre-wrap break-all ${
                        isAdd
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : isDel
                          ? 'bg-red-500/12 text-red-700 dark:text-red-300'
                          : isHunk
                          ? 'text-[#0f766e] dark:text-[#2dd4bf] bg-[#0f766e]/5'
                          : 'text-[#374151] dark:text-[#c8ddd7]'
                      }`}
                    >
                      {line || ' '}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
