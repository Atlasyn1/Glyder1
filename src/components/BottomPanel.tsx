import { useRef, useState } from 'react';
import {
  AlertCircle,
  Maximize2,
  Minimize2,
  PanelBottom,
  PanelRight,
  Play,
  Plus,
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

export interface TerminalSession {
  id: string;
  title: string;
  entries: TerminalEntry[];
  history: string[];
}

const AUTOCOMPLETE_CMDS = [
  'ls -la',
  'dir',
  'pwd',
  'cat ',
  'touch ',
  'mkdir ',
  'cp ',
  'mv ',
  'rm ',
  'grep ',
  'find ',
  'node -v',
  'node ',
  'npm init -y',
  'npm install react',
  'npm install ',
  'npm create vite',
  'npm list',
  'npm run dev',
  'npx create-react-app',
  'python3 --version',
  'pip install node',
  'pip install requests',
  'pip list',
  'git init',
  'git status',
  'git add .',
  'git commit -m "',
  'git branch',
  'git checkout ',
  'git log',
  'git diff',
  'clear',
  'help',
];

interface BottomPanelProps {
  activeTab: BottomPanelTab;
  onSelectTab: (tab: BottomPanelTab) => void;
  onClose: () => void;
  dockPosition?: 'bottom' | 'right';
  onToggleDock?: () => void;
  maximized?: boolean;
  onToggleMaximize?: () => void;
  sessions: TerminalSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onCreateSession: () => void;
  onCloseSession: (id: string) => void;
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
  dockPosition = 'bottom',
  onToggleDock,
  maximized = false,
  onToggleMaximize,
  sessions,
  activeSessionId,
  onSelectSession,
  onCreateSession,
  onCloseSession,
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
  const [histIdx, setHistIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0];
  const entries = activeSession?.entries || [];
  const history = activeSession?.history || [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = command.trim();
    if (!cmd || runningCommand) return;
    setHistIdx(-1);
    setCommand('');
    if (cmd.toLowerCase() === 'clear' || cmd.toLowerCase() === 'cls') {
      onClearTerminal();
      return;
    }
    await onRunCommand(cmd);
  };

  const tabs: Array<{ id: BottomPanelTab; label: string; count?: number }> = [
    { id: 'terminal', label: 'Terminal' },
    { id: 'problems', label: 'Problems', count: diagnostics.length },
    { id: 'console', label: 'Console', count: browserLogs.length },
    { id: 'output', label: 'Output' },
  ];

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#101c19] border-t border-[#d5e1dc] dark:border-[#213832]">
      <div className="h-9 px-2 flex items-center justify-between gap-2 border-b border-[#d5e1dc] dark:border-[#213832] shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto min-w-0">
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

        <div className="flex items-center gap-0.5 shrink-0">
          {activeTab === 'terminal' && (
            <>
              <button
                onClick={onCreateSession}
                title="New terminal session"
                className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={onClearTerminal}
                title="Clear active terminal (Ctrl+L)"
                className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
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
                  Scan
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
          {onToggleDock && (
            <button
              onClick={onToggleDock}
              title={dockPosition === 'bottom' ? 'Move terminal to Right side' : 'Move terminal to Bottom'}
              className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
            >
              {dockPosition === 'bottom' ? <PanelRight className="w-3.5 h-3.5" /> : <PanelBottom className="w-3.5 h-3.5" />}
            </button>
          )}
          {onToggleMaximize && dockPosition === 'bottom' && (
            <button
              onClick={onToggleMaximize}
              title={maximized ? 'Restore panel height' : 'Maximize panel'}
              className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
            >
              {maximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            onClick={onClose}
            title="Hide panel (Ctrl+`)"
            className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {activeTab === 'terminal' && (
        <div className="flex-1 flex min-h-0 bg-[#f4f8f6] dark:bg-[#0b1412]">
          {/* Session List Sidebar (VS Code-style terminal switcher) */}
          {sessions.length > 1 && (
            <div className="w-32 border-r border-[#d5e1dc] dark:border-[#213832] bg-white/70 dark:bg-[#101c19] p-1 space-y-0.5 overflow-y-auto shrink-0">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => onSelectSession(s.id)}
                  className={`group flex items-center justify-between gap-1 px-2 py-1 text-[11px] rounded cursor-pointer ${
                    s.id === activeSession?.id
                      ? 'bg-[#0f766e]/15 text-[#0f1f1b] dark:text-white font-medium'
                      : 'text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#ebf2ef] dark:hover:bg-[#162622]'
                  }`}
                >
                  <span className="flex items-center gap-1 truncate font-mono">
                    <TerminalIcon className="w-3 h-3 shrink-0" />
                    {s.title}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseSession(s.id);
                    }}
                    title="Close session"
                    className="opacity-60 group-hover:opacity-100 hover:text-red-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div
            className="flex-1 flex flex-col min-w-0 min-h-0"
            onClick={() => inputRef.current?.focus()}
          >
            <div className="flex-1 overflow-y-auto px-3 py-2 font-mono text-xs space-y-3">
              {entries.length === 0 && (
                <div className="text-[#4e635d] dark:text-[#8aa39c] space-y-2 py-1">
                  <p>
                    Glyder VS Code-style shell · Supports <span className="font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">node, npm, npx, react, pip, git</span> &amp; file commands (full OS bash/PowerShell on Desktop).
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'npx create-react-app',
                      'npm install react',
                      'pip install node',
                      'node -v',
                      'git status',
                      'ls -la',
                      'help',
                    ].map((sample) => (
                      <button
                        key={sample}
                        onClick={(e) => {
                          e.stopPropagation();
                          void onRunCommand(sample);
                        }}
                        className="px-2 py-1 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#c8ddd7] hover:border-[#14b8a6] cursor-pointer text-[11px]"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {entries.map((entry) => (
                <div key={entry.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[#0f1f1b] dark:text-[#e6f2ef]">
                    <span className="flex items-center gap-1.5 font-medium min-w-0">
                      <TerminalIcon className="w-3 h-3 text-[#0f766e] dark:text-[#2dd4bf] shrink-0" />
                      <span className="truncate">{entry.command}</span>
                    </span>
                    <span className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] tabular-nums shrink-0 ml-2">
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
                  if (e.key === 'l' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    onClearTerminal();
                  } else if (e.key === 'Tab') {
                    e.preventDefault();
                    const cur = command.toLowerCase();
                    const match = AUTOCOMPLETE_CMDS.find((c) => c.startsWith(cur) && c !== command);
                    if (match) setCommand(match);
                  } else if (e.key === 'ArrowUp' && history.length > 0) {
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
                placeholder={runningCommand ? 'Running command...' : 'Run command (Tab autocompletes, Ctrl+L clears)'}
                disabled={runningCommand}
                className="flex-1 bg-transparent font-mono text-xs text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none min-w-0"
              />
              <button
                type="submit"
                disabled={runningCommand || !command.trim()}
                className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Play className="w-3 h-3" />
                Run
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'problems' && (
        <div className="flex-1 overflow-y-auto divide-y divide-[#d5e1dc] dark:divide-[#213832] bg-[#f4f8f6] dark:bg-[#0b1412]">
          {diagnostics.length === 0 ? (
            <p className="px-4 py-4 text-xs text-[#4e635d] dark:text-[#8aa39c]">
              No problems detected across terminal, build output, or browser console. Click Scan to run a free static check.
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
