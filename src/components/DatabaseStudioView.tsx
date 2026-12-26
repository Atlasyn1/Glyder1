import { useEffect, useState } from 'react';
import { Download, Play, RefreshCw, Table2 } from 'lucide-react';
import { api } from '../lib/api';
import type { QueryResult, TableSchema } from '../types';

interface DatabaseStudioViewProps {
  projectId: string;
}

export function DatabaseStudioView({ projectId }: DatabaseStudioViewProps) {
  const [tables, setTables] = useState<TableSchema[]>([]);
  const [sql, setSql] = useState('SELECT p.name AS project, t.title, t.priority, t.status, u.name AS assignee\nFROM tasks t\nJOIN projects p ON p.id = t.project_id\nLEFT JOIN users u ON u.id = t.assignee_id\nORDER BY t.id;');
  const [result, setResult] = useState<QueryResult | null>(null);
  const [viewMode, setViewMode] = useState<'results' | 'schema'>('results');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadSchema = async () => {
    try {
      const { tables: list } = await api.dbSchema(projectId);
      setTables(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load SQLite schema.');
    }
  };

  useEffect(() => {
    void loadSchema();
    setResult(null);
  }, [projectId]);

  const runQuery = async (confirmDestructive = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.dbQuery(projectId, sql, confirmDestructive);
      setResult(res);
      setViewMode('results');
      if (!res.warning) {
        void loadSchema();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SQL execution failed.');
    } finally {
      setLoading(false);
    }
  };

  const exportCsv = () => {
    if (!result || result.columns.length === 0) return;
    const header = result.columns.join(',');
    const rows = result.rows.map((row) =>
      result.columns
        .map((c) => `"${String(row[c] ?? '').replace(/"/g, '""')}"`)
        .join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `glyder-${projectId}-query.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Database Studio</h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
            Local SQLite (.chordcode/workspace.db) · {tables.length} tables
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#ebf2ef] dark:bg-[#162622]">
            <button
              onClick={() => setViewMode('results')}
              className={`px-2.5 py-1 text-xs rounded-md cursor-pointer ${
                viewMode === 'results'
                  ? 'bg-white dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef] font-medium'
                  : 'text-[#4e635d] dark:text-[#8aa39c]'
              }`}
            >
              Query Results
            </button>
            <button
              onClick={() => setViewMode('schema')}
              className={`px-2.5 py-1 text-xs rounded-md cursor-pointer ${
                viewMode === 'schema'
                  ? 'bg-white dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef] font-medium'
                  : 'text-[#4e635d] dark:text-[#8aa39c]'
              }`}
            >
              ER Schema
            </button>
          </div>
          <button
            onClick={() => void loadSchema()}
            className="p-1.5 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] hover:border-[#14b8a6] cursor-pointer"
            title="Refresh schema"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 divide-y lg:divide-y-0 lg:divide-x divide-[#d5e1dc] dark:divide-[#213832]">
        {/* Table explorer */}
        <aside className="lg:col-span-3 overflow-y-auto p-4 bg-white dark:bg-[#101c19] space-y-3">
          <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Tables</h2>
          <div className="space-y-2">
            {tables.map((t) => (
              <div
                key={t.name}
                className="rounded border border-[#d5e1dc] dark:border-[#213832] overflow-hidden"
              >
                <button
                  onClick={() => {
                    setSql(`SELECT * FROM "${t.name}" LIMIT 100;`);
                    setViewMode('results');
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between text-xs bg-[#f7faf8] dark:bg-[#162622] hover:bg-[#ebf2ef] dark:hover:bg-[#1d322c] cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 font-mono font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">
                    <Table2 className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#2dd4bf]" />
                    {t.name}
                  </span>
                  <span className="font-mono text-[11px] text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                    {t.rowCount}
                  </span>
                </button>
                <div className="px-3 py-1.5 space-y-0.5 text-[11px] font-mono text-[#4e635d] dark:text-[#8aa39c]">
                  {t.columns.map((col) => (
                    <div key={col.name} className="flex items-center justify-between gap-2">
                      <span className={col.pk ? 'text-[#0f1f1b] dark:text-[#e6f2ef] font-medium' : ''}>
                        {col.name}
                      </span>
                      <span>{col.type || 'ANY'}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* SQL Editor + Results */}
        <div className="lg:col-span-9 flex flex-col min-h-0 overflow-hidden">
          <div className="p-4 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] space-y-2.5 shrink-0">
            <textarea
              rows={5}
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              className="w-full px-3 py-2 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  disabled={loading}
                  onClick={() => void runQuery(false)}
                  className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  {loading ? 'Executing' : 'Run Query'}
                </button>
                {result && result.rows.length > 0 && (
                  <button
                    onClick={exportCsv}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                )}
              </div>
              {result && !result.warning && (
                <span className="text-xs font-mono text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                  {result.rowCount} row(s) · {result.durationMs}ms
                </span>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-auto p-4">
            {error && (
              <div className="p-3 rounded border border-red-500/30 bg-red-500/10 text-xs font-mono text-red-600 dark:text-red-400">
                {error}
              </div>
            )}

            {result?.warning && (
              <div className="p-4 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs space-y-3">
                <p className="text-amber-800 dark:text-amber-200">{result.warning}</p>
                <button
                  onClick={() => void runQuery(true)}
                  className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white font-medium cursor-pointer"
                >
                  Confirm &amp; Execute
                </button>
              </div>
            )}

            {viewMode === 'schema' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {tables.map((t) => (
                  <div
                    key={t.name}
                    className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-hidden"
                  >
                    <div className="px-4 py-2.5 border-b border-[#d5e1dc] dark:border-[#213832] flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">
                        {t.name}
                      </span>
                      <span className="text-[11px] font-mono text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                        {t.rowCount} rows
                      </span>
                    </div>
                    <div className="divide-y divide-[#d5e1dc] dark:divide-[#213832] text-xs font-mono">
                      {t.columns.map((c) => (
                        <div key={c.name} className="px-4 py-1.5 flex items-center justify-between">
                          <span className="text-[#0f1f1b] dark:text-[#e6f2ef]">
                            {c.name}
                            {c.pk ? ' (PK)' : ''}
                          </span>
                          <span className="text-[#4e635d] dark:text-[#8aa39c]">{c.type}</span>
                        </div>
                      ))}
                    </div>
                    {t.foreignKeys.length > 0 && (
                      <div className="px-4 py-2 border-t border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[11px] font-mono text-[#0f766e] dark:text-[#2dd4bf]">
                        {t.foreignKeys.map((fk, idx) => (
                          <div key={idx}>
                            {fk.from} → {fk.table}.{fk.to}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              result &&
              !result.warning && (
                <div className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs font-mono">
                    <thead>
                      <tr className="border-b border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c]">
                        {result.columns.map((col) => (
                          <th key={col} className="py-2 px-3 font-medium whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#d5e1dc] dark:divide-[#213832]">
                      {result.rows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-[#f7faf8] dark:hover:bg-[#162622]">
                          {result.columns.map((col) => (
                            <td
                              key={col}
                              className="py-2 px-3 whitespace-nowrap tabular-nums text-[#0f1f1b] dark:text-[#e6f2ef]"
                            >
                              {row[col] === null || row[col] === undefined ? 'NULL' : String(row[col])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
