import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import type { RuntimeInfo } from '../types';

interface RuntimeManagerViewProps {
  projectRuntimeHint?: string;
  onRuntimesLoaded?: (runtimes: RuntimeInfo[]) => void;
}

export function RuntimeManagerView({ projectRuntimeHint, onRuntimesLoaded }: RuntimeManagerViewProps) {
  const [runtimes, setRuntimes] = useState<RuntimeInfo[]>([]);
  const [filter, setFilter] = useState<'all' | 'installed' | 'missing'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const scan = async () => {
    setLoading(true);
    setError('');
    try {
      const { runtimes: list } = await api.getRuntimes();
      setRuntimes(list);
      onRuntimesLoaded?.(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan system runtimes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void scan();
  }, []);

  const installedCount = runtimes.filter((r) => r.installed).length;
  const filtered = runtimes.filter((r) => {
    if (filter === 'installed') return r.installed;
    if (filter === 'missing') return !r.installed;
    return true;
  });

  const requiredRuntime = projectRuntimeHint
    ? runtimes.find((r) => r.id === projectRuntimeHint)
    : undefined;

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Runtime Manager</h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
            {loading ? 'Scanning host toolchains...' : `${installedCount} of ${runtimes.length} toolchains detected on this machine`}
          </p>
        </div>
        <button
          onClick={() => void scan()}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Rescan
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {requiredRuntime && !requiredRuntime.installed && (
          <div className="p-4 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200">
            <p className="font-semibold mb-1">
              Project runtime not found: {requiredRuntime.name}
            </p>
            <p>{requiredRuntime.installHint}</p>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="flex items-center gap-1 p-1 w-fit rounded-lg bg-[#ebf2ef] dark:bg-[#162622]">
          {(['all', 'installed', 'missing'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                filter === tab
                  ? 'bg-white dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef] shadow-sm'
                  : 'text-[#4e635d] dark:text-[#8aa39c]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#d5e1dc] dark:border-[#213832] text-[#4e635d] dark:text-[#8aa39c]">
                <th className="py-2.5 px-4 font-medium">Toolchain</th>
                <th className="py-2.5 px-4 font-medium">Language</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Detected Version</th>
                <th className="py-2.5 px-4 font-medium">Binary Path / Setup</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d5e1dc] dark:divide-[#213832]">
              {filtered.map((rt) => (
                <tr key={rt.id} className="hover:bg-[#f7faf8] dark:hover:bg-[#162622]">
                  <td className="py-2.5 px-4 font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">{rt.name}</td>
                  <td className="py-2.5 px-4 text-[#4e635d] dark:text-[#8aa39c]">{rt.language}</td>
                  <td className="py-2.5 px-4">
                    <span className="inline-flex items-center gap-1.5">
                      {rt.installed ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="text-emerald-600 dark:text-emerald-400">Installed</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-3.5 h-3.5 text-[#4e635d]" />
                          <span className="text-[#4e635d] dark:text-[#8aa39c]">Not detected</span>
                        </>
                      )}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px] tabular-nums text-[#374151] dark:text-[#c8ddd7]">
                    {rt.version || '—'}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-[#4e635d] dark:text-[#8aa39c]">
                    {rt.installed ? rt.path : <span className="font-sans">{rt.installHint}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
