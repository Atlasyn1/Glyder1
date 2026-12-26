import { useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../lib/api';
import type { SearchMatch } from '../types';

interface SearchPanelProps {
  projectId: string;
  onJumpToFile: (path: string, line?: number) => void;
}

export function SearchPanel({ projectId, onJumpToFile }: SearchPanelProps) {
  const [query, setQuery] = useState('');
  const [regex, setRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [matches, setMatches] = useState<SearchMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      setMatches([]);
      setSearched(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.search(projectId, query, regex, caseSensitive);
      setMatches(res.matches);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#101c19]">
      <div className="h-9 px-3 flex items-center border-b border-[#d5e1dc] dark:border-[#213832] shrink-0">
        <span className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Search Across Files</span>
      </div>

      <form onSubmit={runSearch} className="p-3 border-b border-[#d5e1dc] dark:border-[#213832] space-y-2 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-[#4e635d]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search text or pattern..."
            className="w-full pl-8 pr-2 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
          />
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCaseSensitive((v) => !v)}
              className={`px-2 py-0.5 rounded border cursor-pointer ${
                caseSensitive
                  ? 'border-[#14b8a6] bg-[#14b8a6]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                  : 'border-[#d5e1dc] dark:border-[#213832] text-[#4e635d] dark:text-[#8aa39c]'
              }`}
            >
              Aa
            </button>
            <button
              type="button"
              onClick={() => setRegex((v) => !v)}
              className={`px-2 py-0.5 rounded border font-mono cursor-pointer ${
                regex
                  ? 'border-[#14b8a6] bg-[#14b8a6]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                  : 'border-[#d5e1dc] dark:border-[#213832] text-[#4e635d] dark:text-[#8aa39c]'
              }`}
            >
              .*
            </button>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-2.5 py-1 rounded bg-[#0f766e] hover:bg-[#0d625b] text-white font-medium cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Searching' : 'Search'}
          </button>
        </div>
        {error && <p className="text-[11px] text-red-500">{error}</p>}
      </form>

      <div className="flex-1 overflow-y-auto">
        {searched && matches.length === 0 && (
          <p className="px-3 py-4 text-xs text-[#4e635d] dark:text-[#8aa39c]">No matches found.</p>
        )}
        {matches.length > 0 && (
          <div className="px-3 py-1.5 text-[11px] text-[#4e635d] dark:text-[#8aa39c] border-b border-[#d5e1dc] dark:border-[#213832] tabular-nums">
            {matches.length} result{matches.length === 1 ? '' : 's'}
          </div>
        )}
        <div className="divide-y divide-[#d5e1dc] dark:divide-[#213832]">
          {matches.map((m, idx) => (
            <button
              key={`${m.path}-${m.line}-${idx}`}
              onClick={() => onJumpToFile(m.path, m.line)}
              className="w-full text-left px-3 py-2 hover:bg-[#ebf2ef] dark:hover:bg-[#162622] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-[11px] font-mono mb-0.5">
                <span className="text-[#0f1f1b] dark:text-[#e6f2ef] truncate">{m.path}</span>
                <span className="text-[#4e635d] dark:text-[#8aa39c] shrink-0 tabular-nums">:{m.line}</span>
              </div>
              <p className="text-[11px] font-mono text-[#4e635d] dark:text-[#8aa39c] truncate">{m.preview}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
