import { AlertTriangle, Bug, Trash2, Wand2 } from 'lucide-react';
import type { DiagnosticItem } from '../types';

interface DebugPanelProps {
  breakpoints: Array<{ file: string; line: number }>;
  diagnostics: DiagnosticItem[];
  onRemoveBreakpoint: (file: string, line: number) => void;
  onJumpToLocation: (file: string, line?: number) => void;
  onClearDiagnostics: () => void;
  onAutoFixDiagnostic?: (d: DiagnosticItem) => void;
  fixingErrorId?: string | null;
}

export function DebugPanel({
  breakpoints,
  diagnostics,
  onRemoveBreakpoint,
  onJumpToLocation,
  onClearDiagnostics,
  onAutoFixDiagnostic,
  fixingErrorId,
}: DebugPanelProps) {
  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">
            Error Intelligence &amp; Debugging Centre
          </h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
            {diagnostics.length} captured issue(s) · {breakpoints.length} active breakpoint(s)
          </p>
        </div>
        {diagnostics.length > 0 && (
          <button
            onClick={onClearDiagnostics}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Issues
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-8">
        <section>
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">
              Unified Errors &amp; Warnings
            </h2>
          </div>
          {diagnostics.length === 0 ? (
            <div className="p-6 rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-xs text-[#4e635d] dark:text-[#8aa39c]">
              No errors collected from the terminal, build runs, or browser console yet. Run a test or trigger a browser console error to see it linked here automatically.
            </div>
          ) : (
            <div className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] divide-y divide-[#d5e1dc] dark:divide-[#213832]">
              {diagnostics.map((item) => (
                <div
                  key={item.id}
                  className="w-full px-4 py-3 flex items-start justify-between gap-3 hover:bg-[#f7faf8] dark:hover:bg-[#162622] transition-colors"
                >
                  <button
                    onClick={() => {
                      if (item.file) onJumpToLocation(item.file, item.line);
                    }}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <p className="text-xs font-mono text-[#0f1f1b] dark:text-[#e6f2ef] break-words">
                      {item.message}
                    </p>
                    <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] mt-1 tabular-nums">
                      {item.severity} · {item.source}
                      {item.file ? ` · ${item.file}${item.line ? `:${item.line}` : ''}` : ''} · {item.timestamp}
                    </p>
                  </button>
                  {onAutoFixDiagnostic && item.severity === 'error' && (
                    <button
                      onClick={() => onAutoFixDiagnostic(item)}
                      disabled={fixingErrorId === item.id}
                      className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <Wand2 className="w-3 h-3" />
                      {fixingErrorId === item.id ? 'Fixing...' : 'Auto-Fix'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="flex items-center gap-2 mb-3">
            <Bug className="w-4 h-4 text-[#0f766e] dark:text-[#2dd4bf]" />
            <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Breakpoints</h2>
          </div>
          {breakpoints.length === 0 ? (
            <div className="p-6 rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-xs text-[#4e635d] dark:text-[#8aa39c]">
              Click any line gutter in the code editor to place or remove a breakpoint.
            </div>
          ) : (
            <div className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] divide-y divide-[#d5e1dc] dark:divide-[#213832]">
              {breakpoints.map((bp) => (
                <div
                  key={`${bp.file}:${bp.line}`}
                  className="px-4 py-2.5 flex items-center justify-between text-xs"
                >
                  <button
                    onClick={() => onJumpToLocation(bp.file, bp.line)}
                    className="font-mono text-[#0f1f1b] dark:text-[#e6f2ef] hover:text-[#14b8a6] cursor-pointer"
                  >
                    {bp.file}:{bp.line}
                  </button>
                  <button
                    onClick={() => onRemoveBreakpoint(bp.file, bp.line)}
                    className="text-[11px] text-[#4e635d] hover:text-red-500 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
