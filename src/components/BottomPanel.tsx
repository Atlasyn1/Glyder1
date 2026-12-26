import { useRef, useState } from 'react';
import {
  AlertCircle,
  Play,
  ShieldCheck,
  Terminal as TerminalIcon,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { BottomPanelTab, BrowserLog, DiagnosticItem } from '../types';

export interface TerminalEntry {
  id: string;
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
}

interface BottomPanelProps {
  activeTab: BottomPanelTab;
  onSelectTab: (tab: BottomPanelTab) => void;
  onClose: () => void;
  terminalEntries: TerminalEntry[];
  runningCommand: boolean;
  onRunCommand: (cmd: string) => Promise<void>;
  onClearTerminal: () => void;
  diagnostics: DiagnosticItem[];
  onClearDiagnostics: () => void;
  browserLogs: BrowserLog[];
  onClearBrowserLogs: () => void;
  outputLog: string[];
  onClearOutput: () => void;
  onJumpToLocation: (file: string, line?: number) => void;
  onAutoFixDiagnostic?: (d: DiagnosticItem) => void;
  fixingErrorId?: string | null;
  onScanActiveFile?: () => void;
}

export function BottomPanel({
  activeTab,
  onSelectTab,
  onClose,
  terminalEntries,
  runningCommand,
  onRunCommand,
  onClearTerminal,
  diagnostics,
  onClearDiagnostics,
  browserLogs,
  onClearBrowserLogs,
  outputLog,
  onClearOutput,
  onJumpToLocation,
  onAutoFixDiagnostic,
  fixingErrorId,
  onScanActiveFile,
}: BottomPanelProps) {
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>([
    'ls -la',
    'node --test',
    'python3 --version',
    'git status',
  ]);
  const [histIdx, setHistIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = command.trim();
    if (!cmd || runningCommand) return;
    setHistory((prev) => [cmd, ...prev.filter((c) => c !== cmd)].slice(0, 30));
    setHistIdx(-1);
    setCommand('');
    await onRunCommand(cmd);
  };

  const tabs: Array<{ id: BottomPanelTab; label: string; count?: number }> = [
    { id: 'terminal', label: 'Terminal' },
    { id: 'problems', label: 'Problems', count: diagnostics.length },
    { id: 'console', label: 'Browser Console', count: browserLogs.length },
    { id: 'output', label: 'Output' },
  ];

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#101c19] border-t border-[#d5e1dc] dark:border-[#213832]">
      <div className="h-9 px-2 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] font-medium'
                    : 'text-[#4e635d] dark:text-[#8aa39c] hover:text-[#0f1f1b] dark:hover:text-[#e6f2ef]'
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-[#0f766e] dark:text-[#2dd4bf]">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTab === 'terminal' && (
            <button
              onClick={onClearTerminal}
              title="Clear terminal"
              className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {activeTab === 'problems' && (
            <>
              {onScanActiveFile && (
                <button
                  onClick={onScanActiveFile}
                  title="Scan active file for syntax errors"
                  className="flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer"
                >
                  <ShieldCheck className="w-3 h-3" />
                  Scan File
                </button>
              )}
              <button
                onClick={onClearDiagnostics}
                title="Clear problems"
                className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {activeTab === 'console' && (
            <button
              onClick={onClearBrowserLogs}
              title="Clear console"
              className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {activeTab === 'output' && (
            <button
              onClick={onClearOutput}
              title="Clear output"
              className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={onClose}
            title="Hide panel"
            className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {activeTab === 'terminal' && (
        <div
          className="flex-1 flex flex-col min-h-0 bg-[#f4f8f6] dark:bg-[#0b1412]"
          onClick={() => inputRef.current?.focus()}
        >
          <div className="flex-1 overflow-y-auto px-3 py-2 font-mono text-xs space-y-3">
            {terminalEntries.length === 0 && (
              <div className="text-[#4e635d] dark:text-[#8aa39c] space-y-2 py-1">
                <p>Real bash shell connected to the active project directory.</p>
                <div className="flex flex-wrap gap-2">
                  {['ls -la', 'git status', 'node -v', 'python3 --version'].map((sample) => (
                    <button
                      key={sample}
                      onClick={(e) => {
                        e.stopPropagation();
                        void onRunCommand(sample);
                      }}
                      className="px-2 py-1 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#c8ddd7] hover:border-[#14b8a6] cursor-pointer"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {terminalEntries.map((entry) => (
              <div key={entry.id} className="space-y-1">
                <div className="flex items-center justify-between text-[#0f1f1b] dark:text-[#e6f2ef]">
                  <span className="flex items-center gap-1.5 font-medium">
                    <TerminalIcon className="w-3 h-3 text-[#0f766e] dark:text-[#2dd4bf]" />
                    <span>{entry.command}</span>
                  </span>
                  <span className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                    exit {entry.exitCode ?? '?'} · {entry.durationMs}ms
                  </span>
                </div>
                {entry.stdout && (
                  <pre className="whitespace-pre-wrap break-words text-[#1f2937] dark:text-[#c8ddd7] pl-4">
                    {entry.stdout}
                  </pre>
                )}
                {entry.stderr && (
                  <pre className="whitespace-pre-wrap break-words text-red-600 dark:text-red-400 pl-4">
                    {entry.stderr}
                  </pre>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={handleSubmit}
            className="h-9 px-3 flex items-center gap-2 border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0"
          >
            <span className="font-mono text-xs text-[#0f766e] dark:text-[#2dd4bf] shrink-0">$</span>
            <input
              ref={inputRef}
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' && history.length > 0) {
                  e.preventDefault();
                  const next = Math.min(histIdx + 1, history.length - 1);
                  setHistIdx(next);
                  setCommand(history[next]);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  const next = histIdx - 1;
                  if (next < 0) {
                    setHistIdx(-1);
                    setCommand('');
                  } else {
                    setHistIdx(next);
                    setCommand(history[next]);
                  }
                }
              }}
              placeholder={runningCommand ? 'Running command...' : 'Enter shell command (e.g. node --test, python3 main.py, git status)'}
              disabled={runningCommand}
              className="flex-1 bg-transparent font-mono text-xs text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none"
            />
            <button
              type="submit"
              disabled={runningCommand || !command.trim()}
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer"
            >
              <Play className="w-3 h-3" />
              Run
            </button>
          </form>
        </div>
      )}

      {activeTab === 'problems' && (
        <div className="flex-1 overflow-y-auto divide-y divide-[#d5e1dc] dark:divide-[#213832] bg-[#f4f8f6] dark:bg-[#0b1412]">
          {diagnostics.length === 0 ? (
            <p className="px-4 py-4 text-xs text-[#4e635d] dark:text-[#8aa39c]">
              No problems detected across terminal, build output, or browser console. Click Scan File to run a free local syntax check.
            </p>
          ) : (
            diagnostics.map((d) => (
              <div
                key={d.id}
                className="w-full text-left px-4 py-2 flex items-start justify-between gap-3 hover:bg-[#ebf2ef] dark:hover:bg-[#162622] transition-colors"
              >
                <button
                  onClick={() => {
                    if (d.file) onJumpToLocation(d.file, d.line);
                  }}
                  className="flex items-start gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <AlertCircle
                    className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                      d.severity === 'error' ? 'text-red-500' : 'text-amber-500'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-mono text-[#0f1f1b] dark:text-[#e6f2ef] break-words">
                      {d.message}
                    </p>
                    <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] mt-0.5 tabular-nums">
                      {d.source}
                      {d.file ? ` · ${d.file}${d.line ? `:${d.line}` : ''}` : ''}
                      {` · ${d.timestamp}`}
                    </p>
                  </div>
                </button>
                {onAutoFixDiagnostic && d.severity === 'error' && (
                  <button
                    onClick={() => onAutoFixDiagnostic(d)}
                    disabled={fixingErrorId === d.id}
                    className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <Wand2 className="w-3 h-3" />
                    {fixingErrorId === d.id ? 'Fixing...' : 'Auto-Fix'}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'console' && (
        <div className="flex-1 overflow-y-auto divide-y divide-[#d5e1dc] dark:divide-[#213832] bg-[#f4f8f6] dark:bg-[#0b1412] font-mono text-xs">
          {browserLogs.length === 0 ? (
            <p className="px-4 py-4 font-sans text-xs text-[#4e635d] dark:text-[#8aa39c]">
              Logs and errors from the Live Browser preview appear here. Click any error with a source location to jump to the editor.
            </p>
          ) : (
            browserLogs.map((log) => {
              const clickable = Boolean(log.file);
              return (
                <div
                  key={log.id}
                  onClick={() => {
                    if (log.file) onJumpToLocation(log.file, log.line);
                  }}
                  className={`px-4 py-1.5 flex items-start justify-between gap-3 ${
                    log.level === 'error'
                      ? 'text-red-600 dark:text-red-400 bg-red-500/5'
                      : log.level === 'warn'
                      ? 'text-amber-600 dark:text-amber-400 bg-amber-500/5'
                      : 'text-[#1f2937] dark:text-[#c8ddd7]'
                  } ${clickable ? 'cursor-pointer hover:bg-[#ebf2ef] dark:hover:bg-[#162622]' : ''}`}
                >
                  <span className="break-words">{log.text}</span>
                  <span className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] shrink-0 tabular-nums">
                    {log.file ? `${log.file}${log.line ? `:${log.line}` : ''}` : log.timestamp}
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'output' && (
        <div className="flex-1 overflow-y-auto px-4 py-2 font-mono text-xs bg-[#f4f8f6] dark:bg-[#0b1412] whitespace-pre-wrap text-[#1f2937] dark:text-[#c8ddd7]">
          {outputLog.length === 0
            ? 'Run output will appear here when you execute files or test suites.'
            : outputLog.join('\n')}
        </div>
      )}
    </div>
  );
}
