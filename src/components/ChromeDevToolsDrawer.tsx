import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Database,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Network,
  Plus,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import type { DomTreeNode, InspectedElementInfo, StorageSnapshot } from '../lib/browserBridge';

export type DevToolsTab = 'console' | 'elements' | 'network' | 'application' | 'api';

export interface ConsoleEntry {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error' | 'input' | 'result';
  text: string;
  valueType?: string;
  expandable?: boolean;
  timestamp: string;
  file?: string;
  line?: number;
}

export interface NetworkEntryItem {
  id: string;
  method: string;
  url: string;
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  bodyPreview: string;
  timestamp: string;
  source: 'app' | 'tester';
}

interface ChromeDevToolsDrawerProps {
  activeTab: DevToolsTab;
  onChangeTab: (tab: DevToolsTab) => void;
  height: number;
  maximized: boolean;
  onToggleMaximize: () => void;
  onStartResize: (e: React.PointerEvent) => void;
  onClose: () => void;
  inspecting: boolean;
  onToggleInspect: () => void;

  // Console
  consoleEntries: ConsoleEntry[];
  knownVars?: string[];
  onEvalCode: (code: string) => void;
  onClearConsole: () => void;
  preserveLog: boolean;
  onTogglePreserveLog: () => void;
  onJumpToFile: (file: string, line?: number) => void;

  // Elements
  domTree: DomTreeNode | null;
  selectedElement: InspectedElementInfo | null;
  onRefreshDom: () => void;
  onSelectDomSelector: (selector: string, highlight?: boolean, scroll?: boolean) => void;
  onEditElement: (selector: string, patch: { styleProp?: string; styleValue?: string; text?: string; className?: string; remove?: boolean }) => void;

  // Network
  networkEntries: NetworkEntryItem[];
  onClearNetwork: () => void;
  onReplayInApi: (method: string, url: string) => void;

  // Application
  storage: StorageSnapshot | null;
  onRefreshStorage: () => void;
  onSetStorage: (area: 'local' | 'session', key: string, value: string) => void;
  onDelStorage: (area: 'local' | 'session', key: string) => void;
  onClearStorage: (area: 'local' | 'session') => void;

  // API Tester renderer
  apiTesterNode: ReactNode;
}

const CONSOLE_SNIPPETS = [
  { label: 'var a = 10', code: 'var a = 10;' },
  { label: 'let b = 20', code: 'let b = 20;' },
  { label: 'console.log(a + b)', code: 'console.log(a + b);' },
  { label: 'title', code: 'document.title' },
  { label: '$("h1")', code: '$("h1")' },
  { label: 'links', code: '$$("a").length' },
  { label: 'viewport', code: '({ w: innerWidth, h: innerHeight })' },
  { label: 'keys($0)', code: 'keys($0)' },
];

const BUILTIN_COMPLETIONS = [
  'console.log(',
  'console.warn(',
  'console.error(',
  'console.table(',
  'console.clear()',
  'document.querySelector(',
  'document.querySelectorAll(',
  'document.getElementById(',
  'document.title',
  'document.body',
  'document.body.style.',
  'window.location.href',
  'localStorage.getItem(',
  'localStorage.setItem(',
  'sessionStorage.getItem(',
  'fetch(',
  'await fetch(',
  'JSON.stringify(',
  'JSON.parse(',
  'Object.keys(',
  'Object.values(',
  'Array.from(',
  'keys(',
  'values(',
  'dir(',
  'copy(',
  'clear()',
  '$(',
  '$$(',
  '$0',
  '$_',
  'Math.',
  'Date.now()',
  'setTimeout(',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function statusTone(status: number): string {
  if (status >= 200 && status < 300) return 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10';
  if (status >= 300 && status < 400) return 'text-sky-600 dark:text-sky-400 bg-sky-500/10';
  if (status >= 400 && status < 500) return 'text-amber-600 dark:text-amber-400 bg-amber-500/10';
  return 'text-red-600 dark:text-red-400 bg-red-500/10';
}

function DomNodeRow({
  node,
  depth,
  selectedSelector,
  onSelect,
}: {
  node: DomTreeNode;
  depth: number;
  selectedSelector: string;
  onSelect: (selector: string) => void;
}) {
  const [expanded, setExpanded] = useState(depth < 2);
  const hasKids = node.children.length > 0;
  const active = selectedSelector === node.selector;

  return (
    <div>
      <button
        type="button"
        onClick={() => onSelect(node.selector)}
        style={{ paddingLeft: `${8 + depth * 12}px` }}
        className={`w-full text-left pr-2 py-0.5 font-mono text-[11px] flex items-center gap-1 cursor-pointer rounded-sm transition-colors ${
          active
            ? 'bg-[#0f766e]/20 text-[#0f1f1b] dark:text-white'
            : 'hover:bg-[#f1f6f4] dark:hover:bg-[#162622] text-[#0f1f1b] dark:text-[#d6ece6]'
        }`}
      >
        {hasKids ? (
          <span
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((v) => !v);
            }}
            className="text-[#4e635d] dark:text-[#8aa39c]"
          >
            {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          </span>
        ) : (
          <span className="w-3 inline-block shrink-0" />
        )}
        <span className="truncate">
          <span className="text-[#0f766e] dark:text-[#2dd4bf]">&lt;{node.tag}</span>
          {node.id && <span className="text-amber-600 dark:text-amber-300">#{node.id}</span>}
          {node.className && (
            <span className="text-sky-600 dark:text-sky-300">
              .{node.className.trim().split(/\s+/).slice(0, 2).join('.')}
            </span>
          )}
          <span className="text-[#0f766e] dark:text-[#2dd4bf]">&gt;</span>
          {node.textSnippet && (
            <span className="text-[#4e635d] dark:text-[#8aa39c] ml-1">&quot;{node.textSnippet}&quot;</span>
          )}
        </span>
      </button>
      {hasKids && expanded && (
        <div>
          {node.children.map((ch, idx) => (
            <DomNodeRow
              key={`${ch.selector}-${idx}`}
              node={ch}
              depth={depth + 1}
              selectedSelector={selectedSelector}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ChromeDevToolsDrawer(props: ChromeDevToolsDrawerProps) {
  const {
    activeTab,
    onChangeTab,
    height,
    maximized,
    onToggleMaximize,
    onStartResize,
    onClose,
    inspecting,
    onToggleInspect,
    consoleEntries,
    knownVars = [],
    onEvalCode,
    onClearConsole,
    preserveLog,
    onTogglePreserveLog,
    onJumpToFile,
    domTree,
    selectedElement,
    onRefreshDom,
    onSelectDomSelector,
    onEditElement,
    networkEntries,
    onClearNetwork,
    onReplayInApi,
    storage,
    onRefreshStorage,
    onSetStorage,
    onDelStorage,
    onClearStorage,
    apiTesterNode,
  } = props;

  // Console REPL state
  const [replInput, setReplInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [logFilter, setLogFilter] = useState<'all' | 'error' | 'warn' | 'log' | 'user'>('all');
  const [logSearch, setLogSearch] = useState('');
  const [showTimestamps, setShowTimestamps] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [autoIdx, setAutoIdx] = useState(0);
  const consoleEndRef = useRef<HTMLDivElement | null>(null);
  const replTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Elements live style editor
  const [styleProp, setStyleProp] = useState('color');
  const [styleValue, setStyleValue] = useState('');
  const [editText, setEditText] = useState('');
  const [editClass, setEditClass] = useState('');

  // Network selection
  const [selectedNetId, setSelectedNetId] = useState<string | null>(null);

  // Storage editor
  const [storageArea, setStorageArea] = useState<'local' | 'session'>('local');
  const [newStoreKey, setNewStoreKey] = useState('');
  const [newStoreVal, setNewStoreVal] = useState('');

  useEffect(() => {
    if (selectedElement) {
      setEditText(selectedElement.textPreview);
      setEditClass(selectedElement.className);
    }
  }, [selectedElement?.selector, selectedElement?.textPreview, selectedElement?.className]);

  useEffect(() => {
    if (activeTab === 'console') {
      consoleEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [consoleEntries.length, activeTab]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return consoleEntries.filter((entry) => {
      if (logFilter === 'error' && entry.level !== 'error') return false;
      if (logFilter === 'warn' && entry.level !== 'warn') return false;
      if (logFilter === 'log' && !['log', 'info'].includes(entry.level)) return false;
      if (logFilter === 'user' && !['input', 'result'].includes(entry.level)) return false;
      if (q && !entry.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [consoleEntries, logFilter, logSearch]);

  const currentToken = useMemo(() => {
    const m = replInput.match(/([a-zA-Z_$][\w$.]*)$/);
    return m ? m[1] : '';
  }, [replInput]);

  const suggestions = useMemo(() => {
    if (!currentToken || currentToken.length < 1) return [];
    const q = currentToken.toLowerCase();
    const pool = [...knownVars, ...BUILTIN_COMPLETIONS];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of pool) {
      if (seen.has(item)) continue;
      if (item.toLowerCase().startsWith(q) && item !== currentToken) {
        seen.add(item);
        out.push(item);
        if (out.length >= 6) break;
      }
    }
    return out;
  }, [currentToken, knownVars]);

  useEffect(() => {
    setAutoIdx(0);
  }, [suggestions.length, currentToken]);

  const acceptSuggestion = (s: string) => {
    const next = replInput.replace(/([a-zA-Z_$][\w$.]*)$/, s);
    setReplInput(next);
    replTextareaRef.current?.focus();
  };

  const submitRepl = (raw?: string) => {
    const code = (raw ?? replInput).trim();
    if (!code) return;
    setHistory((prev) => [code, ...prev.filter((h) => h !== code)].slice(0, 60));
    setHistoryIdx(-1);
    onEvalCode(code);
    if (raw === undefined) setReplInput('');
  };

  const selectedNetwork = networkEntries.find((n) => n.id === selectedNetId) || null;
  const errorCount = consoleEntries.filter((e) => e.level === 'error').length;
  const storeRows = storage ? (storageArea === 'local' ? storage.localStorage : storage.sessionStorage) : [];

  return (
    <>
      {!maximized && (
        <div
          onPointerDown={onStartResize}
          title="Drag to resize DevTools"
          className="h-1 bg-[#d5e1dc]/60 dark:bg-[#213832] hover:bg-[#14b8a6] cursor-row-resize shrink-0"
        />
      )}
      <div
        style={maximized ? undefined : { height }}
        className={`${maximized ? 'flex-1 min-h-0' : 'shrink-0'} flex flex-col bg-white dark:bg-[#101c19] border-t border-[#d5e1dc] dark:border-[#213832] overflow-hidden`}
      >
        {/* Chrome DevTools Tab Bar */}
        <div className="h-8 px-1.5 flex items-center justify-between gap-1 border-b border-[#d5e1dc] dark:border-[#213832] bg-[#f4f8f6] dark:bg-[#0d1714] shrink-0 overflow-x-auto">
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onToggleInspect}
              title="Inspect an element on the page (click any element in preview)"
              className={`p-1 rounded cursor-pointer transition-colors ${
                inspecting
                  ? 'bg-[#0f766e] text-white'
                  : 'text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#e3ece8] dark:hover:bg-[#162622]'
              }`}
            >
              <MousePointerClick className="w-3.5 h-3.5" />
            </button>
            <span className="h-4 w-px bg-[#d5e1dc] dark:bg-[#213832] mx-1" />

            {(
              [
                { id: 'elements', label: 'Elements', icon: Code2 },
                { id: 'console', label: `Console${consoleEntries.length ? ` (${consoleEntries.length})` : ''}`, icon: Terminal },
                { id: 'network', label: `Network${networkEntries.length ? ` (${networkEntries.length})` : ''}`, icon: Network },
                { id: 'application', label: 'Application', icon: Database },
                { id: 'api', label: 'API Tester', icon: Webhook },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    onChangeTab(tab.id);
                    if (tab.id === 'elements') onRefreshDom();
                    if (tab.id === 'application') onRefreshStorage();
                  }}
                  className={`flex items-center gap-1 px-2 py-1 text-[11px] rounded cursor-pointer whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#101c19] text-[#0f766e] dark:text-[#2dd4bf] font-semibold shadow-xs'
                      : 'text-[#4e635d] dark:text-[#8aa39c] hover:text-[#0f1f1b] dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{tab.label}</span>
                  {tab.id === 'console' && errorCount > 0 && (
                    <span className="px-1 rounded bg-red-500/20 text-red-600 dark:text-red-400 text-[10px] font-mono">
                      {errorCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onToggleMaximize}
              title={maximized ? 'Restore DevTools size' : 'Maximize DevTools'}
              className="p-1 text-[#4e635d] hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer"
            >
              {maximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close DevTools"
              className="p-1 text-[#4e635d] hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Tab Bodies */}
        <div className="flex-1 min-h-0 overflow-hidden">
          {/* CONSOLE (Chrome-style interactive JS REPL!) */}
          {activeTab === 'console' && (
            <div className="h-full flex flex-col">
              {/* Console toolbar */}
              <div className="px-2 py-1 flex flex-wrap items-center gap-1.5 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
                <button
                  type="button"
                  onClick={onClearConsole}
                  title="Clear console (Ctrl+L)"
                  className="p-1 rounded text-[#4e635d] hover:text-red-500 hover:bg-[#f1f6f4] dark:hover:bg-[#162622] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
                <div className="flex items-center gap-1 px-2 py-0.5 rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]">
                  <Search className="w-3 h-3 text-[#4e635d]" />
                  <input
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Filter"
                    className="w-24 sm:w-32 bg-transparent text-[11px] font-mono text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none"
                  />
                </div>
                {(['all', 'error', 'warn', 'log', 'user'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLogFilter(lvl)}
                    className={`px-1.5 py-0.5 text-[10px] rounded capitalize cursor-pointer ${
                      logFilter === lvl
                        ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf] font-semibold'
                        : 'text-[#4e635d] dark:text-[#8aa39c]'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
                <label className="ml-auto hidden sm:inline-flex items-center gap-1 text-[10px] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preserveLog}
                    onChange={onTogglePreserveLog}
                    className="accent-[#0f766e]"
                  />
                  Preserve log
                </label>
                <label className="hidden md:inline-flex items-center gap-1 text-[10px] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showTimestamps}
                    onChange={() => setShowTimestamps((v) => !v)}
                    className="accent-[#0f766e]"
                  />
                  Timestamps
                </label>
              </div>

              {/* Log & REPL output stream */}
              <div className="flex-1 overflow-y-auto px-2 py-1 font-mono text-[11px] bg-white dark:bg-[#0b1412] space-y-0.5">
                {filteredLogs.length === 0 ? (
                  <p className="py-2 text-[#4e635d] dark:text-[#8aa39c]">
                    Type any JavaScript below (supports <code className="text-[#0f766e] dark:text-[#2dd4bf]">$(&apos;sel&apos;)</code>,{' '}
                    <code className="text-[#0f766e] dark:text-[#2dd4bf]">$$(&apos;sel&apos;)</code>,{' '}
                    <code className="text-[#0f766e] dark:text-[#2dd4bf]">$0</code> inspected element,{' '}
                    <code className="text-[#0f766e] dark:text-[#2dd4bf]">$_</code> last result, and{' '}
                    <code className="text-[#0f766e] dark:text-[#2dd4bf]">clear()</code>).
                  </p>
                ) : (
                  filteredLogs.map((entry) => {
                    const isExp = Boolean(expandedIds[entry.id]);
                    const display =
                      entry.expandable && !isExp ? `${entry.text.slice(0, 96)}...` : entry.text;
                    return (
                      <div
                        key={entry.id}
                        className={`px-2 py-1 rounded flex items-start justify-between gap-2 border-b border-[#d5e1dc]/35 dark:border-[#213832]/35 ${
                          entry.level === 'error'
                            ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                            : entry.level === 'warn'
                            ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                            : entry.level === 'input'
                            ? 'text-[#0f1f1b] dark:text-white bg-[#f4f8f6] dark:bg-[#101c19]'
                            : entry.level === 'result'
                            ? 'text-[#0f766e] dark:text-[#5eead4]'
                            : 'text-[#0f1f1b] dark:text-[#d6ece6]'
                        }`}
                      >
                        <div className="flex items-start gap-1.5 min-w-0 flex-1">
                          <span className="shrink-0 opacity-65 select-none">
                            {entry.level === 'input'
                              ? '›'
                              : entry.level === 'result'
                              ? '‹'
                              : entry.level === 'error'
                              ? '✕'
                              : entry.level === 'warn'
                              ? '!'
                              : '·'}
                          </span>
                          <div className="min-w-0 flex-1">
                            <pre className="whitespace-pre-wrap break-all font-mono">{display}</pre>
                            {entry.expandable && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedIds((p) => ({ ...p, [entry.id]: !isExp }))
                                }
                                className="text-[10px] underline opacity-75 hover:opacity-100 cursor-pointer"
                              >
                                {isExp ? 'Collapse' : 'Expand object'}
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[10px] opacity-70">
                          {entry.file && (
                            <button
                              type="button"
                              onClick={() => onJumpToFile(entry.file!, entry.line)}
                              className="underline hover:opacity-100 cursor-pointer"
                            >
                              {entry.file}{entry.line ? `:${entry.line}` : ''}
                            </button>
                          )}
                          {showTimestamps && <span>{entry.timestamp}</span>}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={consoleEndRef} />
              </div>

              {/* Quick console snippets + persistent scope vars */}
              <div className="px-2 py-1 flex items-center gap-1 overflow-x-auto border-t border-[#d5e1dc]/60 dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0e1916] shrink-0">
                <span className="text-[10px] text-[#4e635d] dark:text-[#8aa39c] shrink-0">Try:</span>
                {CONSOLE_SNIPPETS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => submitRepl(s.code)}
                    className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-white dark:bg-[#162622] border border-[#d5e1dc] dark:border-[#213832] text-[#0f766e] dark:text-[#2dd4bf] hover:border-[#14b8a6] whitespace-nowrap cursor-pointer shrink-0"
                  >
                    {s.label}
                  </button>
                ))}
                {knownVars.length > 0 && (
                  <span className="ml-auto pl-2 text-[10px] font-mono text-[#4e635d] dark:text-[#8aa39c] whitespace-nowrap shrink-0">
                    scope: {knownVars.slice(-5).join(', ')}
                  </span>
                )}
              </div>

              {/* Autocomplete suggestions bar */}
              {suggestions.length > 0 && (
                <div className="px-2 py-1 flex items-center gap-1 overflow-x-auto border-t border-[#14b8a6]/30 bg-[#eef6f3] dark:bg-[#0f211d] shrink-0">
                  <span className="text-[10px] text-[#4e635d] dark:text-[#8aa39c] shrink-0">Tab:</span>
                  {suggestions.map((s, idx) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => acceptSuggestion(s)}
                      className={`px-1.5 py-0.5 text-[10px] font-mono rounded cursor-pointer whitespace-nowrap shrink-0 ${
                        idx === autoIdx
                          ? 'bg-[#0f766e] text-white'
                          : 'bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#d6ece6] border border-[#d5e1dc] dark:border-[#213832]'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}

              {/* Interactive JavaScript REPL Input */}
              <div className="px-2 py-1.5 flex items-start gap-1.5 border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
                <span className="font-mono text-sm font-bold text-[#0f766e] dark:text-[#2dd4bf] leading-5 select-none">›</span>
                <textarea
                  ref={replTextareaRef}
                  rows={Math.min(5, Math.max(1, replInput.split('\n').length))}
                  value={replInput}
                  onChange={(e) => setReplInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Tab' && suggestions.length > 0) {
                      e.preventDefault();
                      acceptSuggestion(suggestions[autoIdx] || suggestions[0]);
                    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      submitRepl();
                    } else if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      submitRepl();
                    } else if (e.key === 'l' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      onClearConsole();
                    } else if (e.key === 'ArrowUp' && !replInput.includes('\n')) {
                      if (history.length > 0 && historyIdx + 1 < history.length) {
                        e.preventDefault();
                        const next = historyIdx + 1;
                        setHistoryIdx(next);
                        setReplInput(history[next]);
                      }
                    } else if (e.key === 'ArrowDown' && !replInput.includes('\n')) {
                      if (historyIdx > 0) {
                        e.preventDefault();
                        const next = historyIdx - 1;
                        setHistoryIdx(next);
                        setReplInput(history[next]);
                      } else if (historyIdx === 0) {
                        e.preventDefault();
                        setHistoryIdx(-1);
                        setReplInput('');
                      }
                    }
                  }}
                  placeholder="Write JavaScript... var/let/const persist! (Enter run, Shift+Enter newline, Tab complete, ↑/↓ history)"
                  spellCheck={false}
                  className="flex-1 min-w-0 max-h-28 bg-transparent font-mono text-[11px] leading-5 text-[#0f1f1b] dark:text-white focus:outline-none resize-none"
                />
                <button
                  type="button"
                  onClick={() => submitRepl()}
                  className="px-2.5 py-0.5 text-[10px] font-semibold rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer shrink-0"
                >
                  Run
                </button>
              </div>
            </div>
          )}

          {/* ELEMENTS (Inspect Element DOM Tree + Live Style/Text Editor) */}
          {activeTab === 'elements' && (
            <div className="h-full grid grid-cols-1 md:grid-cols-12 min-h-0 divide-y md:divide-y-0 md:divide-x divide-[#d5e1dc] dark:divide-[#213832]">
              <div className="md:col-span-6 flex flex-col min-h-0 bg-white dark:bg-[#0b1412]">
                <div className="px-2 py-1 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#101c19] shrink-0">
                  <span className="text-[10px] font-medium text-[#4e635d] dark:text-[#8aa39c]">
                    DOM Tree — click Inspect pointer to pick on page
                  </span>
                  <button
                    type="button"
                    onClick={onRefreshDom}
                    className="p-0.5 text-[#4e635d] hover:text-[#0f766e] cursor-pointer"
                    title="Refresh DOM tree"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                </div>
                <div className="flex-1 overflow-auto p-1">
                  {domTree ? (
                    <DomNodeRow
                      node={domTree}
                      depth={0}
                      selectedSelector={selectedElement?.selector || ''}
                      onSelect={(sel) => onSelectDomSelector(sel, true, true)}
                    />
                  ) : (
                    <p className="p-3 text-xs text-[#4e635d] dark:text-[#8aa39c]">
                      Click Refresh or the Inspect pointer icon to inspect live DOM elements.
                    </p>
                  )}
                </div>
              </div>

              <div className="md:col-span-6 overflow-y-auto p-2.5 bg-[#f7faf8] dark:bg-[#0d1714] space-y-2.5 text-[11px]">
                {!selectedElement ? (
                  <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
                    Select any node from the DOM tree or use the <strong>Inspect</strong> cursor icon to view &amp; edit its styles, classes, and text live.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-[#0f766e] dark:text-[#2dd4bf] truncate">
                        {selectedElement.breadcrumb.slice(-4).join(' > ')}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void navigator.clipboard.writeText(selectedElement.selector)}
                          title="Copy CSS selector"
                          className="p-1 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] hover:border-[#14b8a6] cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditElement(selectedElement.selector, { remove: true })}
                          title="Remove element from preview"
                          className="p-1 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-red-500 hover:border-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <p className="text-[10px] font-mono text-[#4e635d] dark:text-[#8aa39c]">
                      Box: {selectedElement.rect.width}×{selectedElement.rect.height}px · top {selectedElement.rect.top} · left {selectedElement.rect.left} · available in Console as <code className="text-[#0f766e] dark:text-[#2dd4bf]">$0</code>
                    </p>

                    {/* Live inline style editor */}
                    <div className="p-2 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] space-y-1.5">
                      <p className="text-[10px] font-semibold text-[#0f1f1b] dark:text-white">Live Edit Style</p>
                      <div className="flex items-center gap-1.5">
                        <input
                          value={styleProp}
                          onChange={(e) => setStyleProp(e.target.value)}
                          placeholder="property (e.g. color)"
                          className="w-28 px-2 py-1 text-[10px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
                        />
                        <input
                          value={styleValue}
                          onChange={(e) => setStyleValue(e.target.value)}
                          placeholder="value (e.g. #14b8a6)"
                          className="flex-1 min-w-0 px-2 py-1 text-[10px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (styleProp.trim()) {
                              onEditElement(selectedElement.selector, { styleProp: styleProp.trim(), styleValue });
                            }
                          }}
                          className="px-2 py-1 text-[10px] font-medium rounded bg-[#0f766e] text-white cursor-pointer"
                        >
                          Apply
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          value={editClass}
                          onChange={(e) => setEditClass(e.target.value)}
                          placeholder="CSS classes"
                          className="flex-1 min-w-0 px-2 py-1 text-[10px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
                        />
                        <button
                          type="button"
                          onClick={() => onEditElement(selectedElement.selector, { className: editClass })}
                          className="px-2 py-1 text-[10px] rounded border border-[#d5e1dc] dark:border-[#213832] hover:border-[#14b8a6] cursor-pointer"
                        >
                          Set Class
                        </button>
                      </div>
                      {selectedElement.textPreview !== '' && (
                        <div className="flex items-center gap-1.5">
                          <input
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            placeholder="Text content"
                            className="flex-1 min-w-0 px-2 py-1 text-[10px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
                          />
                          <button
                            type="button"
                            onClick={() => onEditElement(selectedElement.selector, { text: editText })}
                            className="px-2 py-1 text-[10px] rounded border border-[#d5e1dc] dark:border-[#213832] hover:border-[#14b8a6] cursor-pointer"
                          >
                            Set Text
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Computed styles */}
                    <div className="space-y-0.5 font-mono text-[10px]">
                      <p className="font-sans font-semibold text-[#0f1f1b] dark:text-white mb-1">Computed Styles</p>
                      {Object.entries(selectedElement.styles).map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-2 border-b border-[#d5e1dc]/40 dark:border-[#213832]/40 py-0.5">
                          <span className="text-[#0f766e] dark:text-[#2dd4bf]">{k}</span>
                          <span className="text-[#374151] dark:text-[#c8ddd7] truncate">{v}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* NETWORK */}
          {activeTab === 'network' && (
            <div className="h-full grid grid-cols-1 md:grid-cols-12 min-h-0 divide-y md:divide-y-0 md:divide-x divide-[#d5e1dc] dark:divide-[#213832]">
              <div className="md:col-span-6 flex flex-col min-h-0">
                <div className="px-2 py-1 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#101c19] shrink-0">
                  <span className="text-[10px] text-[#4e635d] dark:text-[#8aa39c]">fetch() &amp; XMLHttpRequest log</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearNetwork();
                      setSelectedNetId(null);
                    }}
                    className="p-0.5 text-[#4e635d] hover:text-red-500 cursor-pointer"
                    title="Clear network log"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5 font-mono text-[11px]">
                  {networkEntries.length === 0 ? (
                    <p className="p-2 text-[#4e635d] dark:text-[#8aa39c]">
                      All fetch() &amp; XHR calls from your app and API Tester appear here live.
                    </p>
                  ) : (
                    networkEntries.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => setSelectedNetId(n.id)}
                        className={`w-full text-left px-2 py-1.5 rounded flex items-center justify-between gap-2 cursor-pointer ${
                          selectedNetId === n.id
                            ? 'bg-[#0f766e]/15 text-[#0f1f1b] dark:text-white'
                            : 'hover:bg-[#f4f8f6] dark:hover:bg-[#162622] text-[#0f1f1b] dark:text-[#d6ece6]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`px-1 rounded text-[10px] font-semibold shrink-0 ${statusTone(n.status)}`}>
                            {n.status || 'ERR'}
                          </span>
                          <span className="font-semibold shrink-0 text-[10px]">{n.method}</span>
                          <span className="truncate text-[10px]">{n.url}</span>
                        </div>
                        <span className="text-[10px] text-[#4e635d] dark:text-[#8aa39c] tabular-nums shrink-0">
                          {n.durationMs}ms
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
              <div className="md:col-span-6 overflow-y-auto p-2 bg-[#f7faf8] dark:bg-[#0b1412]">
                {selectedNetwork ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-mono text-[#0f1f1b] dark:text-white truncate">
                        {selectedNetwork.method} {selectedNetwork.url}
                      </p>
                      <button
                        type="button"
                        onClick={() => onReplayInApi(selectedNetwork.method, selectedNetwork.url)}
                        className="px-2 py-0.5 text-[10px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer shrink-0"
                      >
                        Replay in API
                      </button>
                    </div>
                    <p className="text-[10px] font-mono text-[#4e635d] dark:text-[#8aa39c]">
                      Status {selectedNetwork.status} {selectedNetwork.statusText} · {selectedNetwork.durationMs}ms · {formatBytes(selectedNetwork.sizeBytes)}
                    </p>
                    <pre className="p-2 rounded bg-white dark:bg-[#101c19] border border-[#d5e1dc] dark:border-[#213832] text-[10px] font-mono text-[#0f1f1b] dark:text-[#d6ece6] whitespace-pre-wrap break-all">
                      {selectedNetwork.bodyPreview || '(Empty response body)'}
                    </pre>
                  </div>
                ) : (
                  <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
                    Select a captured request to inspect its response or replay it in the API Tester.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* APPLICATION (Storage & Cookies Inspector) */}
          {activeTab === 'application' && (
            <div className="h-full flex flex-col bg-white dark:bg-[#0b1412]">
              <div className="px-2 py-1 flex flex-wrap items-center justify-between gap-2 border-b border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#101c19] shrink-0">
                <div className="flex items-center gap-1">
                  {(['local', 'session'] as const).map((area) => (
                    <button
                      key={area}
                      type="button"
                      onClick={() => setStorageArea(area)}
                      className={`px-2 py-0.5 text-[10px] rounded cursor-pointer font-medium ${
                        storageArea === area
                          ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                          : 'text-[#4e635d] dark:text-[#8aa39c]'
                      }`}
                    >
                      {area === 'local' ? 'localStorage' : 'sessionStorage'}
                    </button>
                  ))}
                  {storage && (
                    <span className="text-[10px] font-mono text-[#4e635d] dark:text-[#8aa39c] ml-2">
                      {storage.viewport}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={onRefreshStorage}
                    className="p-1 text-[#4e635d] hover:text-[#0f766e] cursor-pointer"
                    title="Refresh storage"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onClearStorage(storageArea)}
                    className="px-2 py-0.5 text-[10px] rounded text-red-500 hover:bg-red-500/10 cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="px-2 py-1.5 flex items-center gap-1.5 border-b border-[#d5e1dc] dark:border-[#213832] shrink-0">
                <input
                  value={newStoreKey}
                  onChange={(e) => setNewStoreKey(e.target.value)}
                  placeholder="Key"
                  className="w-32 px-2 py-1 text-[10px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#101c19]"
                />
                <input
                  value={newStoreVal}
                  onChange={(e) => setNewStoreVal(e.target.value)}
                  placeholder="Value"
                  className="flex-1 min-w-0 px-2 py-1 text-[10px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#101c19]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newStoreKey.trim()) return;
                    onSetStorage(storageArea, newStoreKey.trim(), newStoreVal);
                    setNewStoreKey('');
                    setNewStoreVal('');
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] rounded bg-[#0f766e] text-white cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Set
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1 font-mono text-[11px]">
                {storeRows.length === 0 ? (
                  <p className="text-[#4e635d] dark:text-[#8aa39c]">
                    No entries in {storageArea === 'local' ? 'localStorage' : 'sessionStorage'} (isolated preview sandbox).
                  </p>
                ) : (
                  storeRows.map((row) => (
                    <div
                      key={row.key}
                      className="px-2 py-1 rounded border border-[#d5e1dc]/60 dark:border-[#213832] flex items-center justify-between gap-2"
                    >
                      <span className="text-[#0f766e] dark:text-[#2dd4bf] shrink-0">{row.key}</span>
                      <span className="flex-1 truncate text-[#374151] dark:text-[#c8ddd7]">{row.value}</span>
                      <button
                        type="button"
                        onClick={() => onDelStorage(storageArea, row.key)}
                        className="text-red-500 cursor-pointer shrink-0"
                        title="Delete key"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* API TESTER */}
          {activeTab === 'api' && apiTesterNode}
        </div>
      </div>
    </>
  );
}
