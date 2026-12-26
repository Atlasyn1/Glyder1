import { useEffect, useMemo, useRef } from 'react';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { oneDark } from '@codemirror/theme-one-dark';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { java } from '@codemirror/lang-java';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { sql } from '@codemirror/lang-sql';
import { markdown } from '@codemirror/lang-markdown';
import { cpp } from '@codemirror/lang-cpp';
import { rust } from '@codemirror/lang-rust';
import { php } from '@codemirror/lang-php';
import { xml } from '@codemirror/lang-xml';
import { EditorView, gutter, GutterMarker } from '@codemirror/view';
import { StateEffect, StateField, RangeSet } from '@codemirror/state';
import { Check, Columns2, FileCode2, Save, ShieldCheck, Wand2, X } from 'lucide-react';
import type { AutoFixProposal, EditorSettings, OpenTab } from '../types';

const toggleBreakpointEffect = StateEffect.define<{ pos: number; on: boolean }>();

class BreakpointMarker extends GutterMarker {
  toDOM() {
    const dot = document.createElement('div');
    dot.className = 'w-2.5 h-2.5 rounded-full bg-red-500 mx-auto my-1';
    return dot;
  }
}

const breakpointMarker = new BreakpointMarker();

function createBreakpointExtension(
  filePath: string,
  onToggle?: (filePath: string, line: number) => void,
) {
  const breakpointState = StateField.define<RangeSet<GutterMarker>>({
    create() {
      return RangeSet.empty;
    },
    update(set, tr) {
      set = set.map(tr.changes);
      for (const e of tr.effects) {
        if (e.is(toggleBreakpointEffect)) {
          if (e.value.on) {
            set = set.update({ add: [breakpointMarker.range(e.value.pos)] });
          } else {
            set = set.update({ filter: (from) => from !== e.value.pos });
          }
        }
      }
      return set;
    },
  });

  return [
    breakpointState,
    gutter({
      class: 'cm-breakpoint-gutter',
      markers: (v) => v.state.field(breakpointState),
      initialSpacer: () => breakpointMarker,
      domEventHandlers: {
        mousedown(view, line) {
          const linePos = line.from;
          const lineNumber = view.state.doc.lineAt(linePos).number;
          let exists = false;
          view.state.field(breakpointState).between(linePos, linePos, () => {
            exists = true;
          });
          view.dispatch({
            effects: toggleBreakpointEffect.of({ pos: linePos, on: !exists }),
          });
          onToggle?.(filePath, lineNumber);
          return true;
        },
      },
    }),
  ];
}

function getLanguageExtension(lang: string) {
  switch (lang) {
    case 'javascript':
      return javascript();
    case 'jsx':
      return javascript({ jsx: true });
    case 'typescript':
      return javascript({ typescript: true });
    case 'tsx':
      return javascript({ typescript: true, jsx: true });
    case 'python':
      return python();
    case 'java':
      return java();
    case 'html':
      return html();
    case 'css':
      return css();
    case 'json':
      return json();
    case 'sql':
      return sql();
    case 'markdown':
      return markdown();
    case 'c':
    case 'cpp':
      return cpp();
    case 'rust':
      return rust();
    case 'php':
      return php();
    case 'xml':
      return xml();
    default:
      return [];
  }
}

interface EditorPaneProps {
  tabs: OpenTab[];
  activePath: string | null;
  splitPath: string | null;
  settings: EditorSettings;
  jumpTarget?: { path: string; line: number; nonce: number } | null;
  pendingPatch?: AutoFixProposal | null;
  onApplyPatch?: () => void;
  onDismissPatch?: () => void;
  onCheckErrors?: (path: string) => void;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onChangeContent: (path: string, content: string) => void;
  onSaveFile: (path: string) => void;
  onToggleSplit: () => void;
  onCursorChange: (line: number, col: number) => void;
  onToggleBreakpoint: (filePath: string, line: number) => void;
  onQuickCreate: () => void;
  onOpenProjectFile: (path: string) => void;
}

export function EditorPane({
  tabs,
  activePath,
  splitPath,
  settings,
  jumpTarget,
  pendingPatch,
  onApplyPatch,
  onDismissPatch,
  onCheckErrors,
  onSelectTab,
  onCloseTab,
  onChangeContent,
  onSaveFile,
  onToggleSplit,
  onCursorChange,
  onToggleBreakpoint,
  onQuickCreate,
}: EditorPaneProps) {
  const editorRef = useRef<ReactCodeMirrorRef>(null);
  const activeTab = tabs.find((t) => t.path === activePath) || null;
  const splitTab = splitPath ? tabs.find((t) => t.path === splitPath) || null : null;

  useEffect(() => {
    if (!jumpTarget || !activeTab || jumpTarget.path !== activeTab.path) return;
    const timer = window.setTimeout(() => {
      const view = editorRef.current?.view;
      if (!view) return;
      const clampedLine = Math.max(1, Math.min(jumpTarget.line, view.state.doc.lines));
      const lineInfo = view.state.doc.line(clampedLine);
      view.dispatch({
        selection: { anchor: lineInfo.from, head: lineInfo.to },
        effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
      });
      view.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [jumpTarget?.nonce, jumpTarget?.path, jumpTarget?.line, activeTab?.path]);

  const patchPreviewLines = useMemo(() => {
    if (!pendingPatch || !activeTab || pendingPatch.filePath !== activeTab.path) return [];
    const oldLines = pendingPatch.originalContent.split(/\r?\n/);
    const newLines = pendingPatch.patchedCode.split(/\r?\n/);
    const out: Array<{ kind: 'same' | 'del' | 'add'; text: string }> = [];
    const maxLen = Math.max(oldLines.length, newLines.length);
    for (let i = 0; i < maxLen && out.length < 160; i++) {
      const a = oldLines[i];
      const b = newLines[i];
      if (a === b) continue;
      if (a !== undefined) out.push({ kind: 'del', text: a });
      if (b !== undefined) out.push({ kind: 'add', text: b });
    }
    return out;
  }, [pendingPatch, activeTab]);

  const activeExtensions = useMemo(() => {
    if (!activeTab) return [];
    return [
      getLanguageExtension(activeTab.language),
      createBreakpointExtension(activeTab.path, onToggleBreakpoint),
      ...(settings.wordWrap ? [EditorView.lineWrapping] : []),
    ];
  }, [activeTab?.language, activeTab?.path, settings.wordWrap, onToggleBreakpoint]);

  const splitExtensions = useMemo(() => {
    if (!splitTab) return [];
    return [
      getLanguageExtension(splitTab.language),
      ...(settings.wordWrap ? [EditorView.lineWrapping] : []),
    ];
  }, [splitTab?.language, settings.wordWrap]);

  if (tabs.length === 0 || !activeTab) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#f7faf8] dark:bg-[#0b1412]">
        <div className="w-12 h-12 rounded-xl bg-white dark:bg-[#162622] border border-[#d5e1dc] dark:border-[#213832] flex items-center justify-center mb-4">
          <FileCode2 className="w-6 h-6 text-[#0f766e] dark:text-[#14b8a6]" />
        </div>
        <h2 className="text-lg font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] mb-1">
          Glyder Workspace
        </h2>
        <p className="text-sm text-[#4e635d] dark:text-[#8aa39c] max-w-md mb-6">
          Select a file from the Explorer or create a new file to start editing. Press Ctrl/Cmd+K anytime to open the Command Palette.
        </p>
        <div className="flex items-center gap-3">
          <button
            onClick={onQuickCreate}
            className="px-4 py-2 text-xs font-medium rounded-md bg-[#0f766e] hover:bg-[#0d625b] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New File
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-white dark:bg-[#0b1412]">
      {/* Tab bar */}
      <div className="h-9 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-[#ebf2ef] dark:bg-[#101c19] overflow-hidden">
        <div className="flex items-center overflow-x-auto min-w-0 h-full">
          {tabs.map((tab) => {
            const isActive = tab.path === activeTab.path;
            const isDirty = tab.content !== tab.savedContent;
            const name = tab.path.split('/').pop() || tab.path;
            return (
              <div
                key={tab.path}
                onClick={() => onSelectTab(tab.path)}
                title={tab.path}
                className={`group h-full flex items-center gap-2 px-3 text-xs border-r border-[#d5e1dc] dark:border-[#213832] cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'bg-white dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef] font-medium'
                    : 'text-[#4e635d] dark:text-[#8aa39c] hover:bg-white/60 dark:hover:bg-[#162622]'
                }`}
              >
                <span className="truncate max-w-[160px]">{name}</span>
                {isDirty && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#14b8a6] shrink-0"
                    title="Unsaved changes"
                  />
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.path);
                  }}
                  aria-label={`Close ${name}`}
                  className="p-0.5 rounded hover:bg-[#d5e1dc] dark:hover:bg-[#213832] text-[#4e635d] dark:text-[#8aa39c] opacity-70 group-hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-1 px-2 shrink-0">
          {onCheckErrors && (
            <button
              onClick={() => onCheckErrors(activeTab.path)}
              title="Run free static syntax & error check"
              className="flex items-center gap-1 px-2 py-1 text-xs rounded hover:bg-[#d5e1dc] dark:hover:bg-[#213832] text-[#4e635d] dark:text-[#8aa39c] hover:text-[#0f1f1b] dark:hover:text-[#e6f2ef] cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Check
            </button>
          )}
          {(activeTab.language === 'json' || activeTab.language === 'javascript' || activeTab.language === 'css' || activeTab.language === 'html') && (
            <button
              onClick={() => {
                if (activeTab.language === 'json') {
                  try {
                    const formatted = JSON.stringify(JSON.parse(activeTab.content), null, settings.tabSize);
                    onChangeContent(activeTab.path, formatted);
                  } catch {
                    // Leave untouched if JSON is currently invalid
                  }
                } else {
                  const formatted = activeTab.content
                    .split(/\r?\n/)
                    .map((line) => line.replace(/[ \t]+$/, ''))
                    .join('\n');
                  onChangeContent(activeTab.path, formatted);
                }
              }}
              title="Format active file"
              className="flex items-center gap-1 px-2 py-1 text-xs rounded hover:bg-[#d5e1dc] dark:hover:bg-[#213832] text-[#4e635d] dark:text-[#8aa39c] hover:text-[#0f1f1b] dark:hover:text-[#e6f2ef] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3.5 h-3.5" />
              Format
            </button>
          )}
          {activeTab.content !== activeTab.savedContent && (
            <button
              onClick={() => onSaveFile(activeTab.path)}
              title="Save file (Cmd/Ctrl+S)"
              className="flex items-center gap-1 px-2 py-1 text-xs rounded hover:bg-[#d5e1dc] dark:hover:bg-[#213832] text-[#0f766e] dark:text-[#2dd4bf] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>
          )}
          <button
            onClick={onToggleSplit}
            title="Toggle Split Editor"
            className={`p-1.5 rounded transition-colors cursor-pointer ${
              splitPath
                ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                : 'text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#d5e1dc] dark:hover:bg-[#213832]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Breadcrumb bar */}
      <div className="h-6 px-3 flex items-center justify-between text-[11px] text-[#4e635d] dark:text-[#8aa39c] border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#0b1412] shrink-0">
        <div className="flex items-center gap-1.5 truncate font-mono">
          {activeTab.path.split('/').map((part, idx, arr) => (
            <span key={`${part}-${idx}`} className="flex items-center gap-1.5">
              <span className={idx === arr.length - 1 ? 'text-[#0f1f1b] dark:text-[#e6f2ef]' : ''}>
                {part}
              </span>
              {idx < arr.length - 1 && <span>/</span>}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2 shrink-0 tabular-nums">
          <span>{activeTab.language}</span>
          <span aria-hidden="true">·</span>
          <span>Click gutter to set breakpoint</span>
        </div>
      </div>

      {/* Inline AI Auto-Fix Patch Preview Banner */}
      {pendingPatch && pendingPatch.filePath === activeTab.path && (
        <div className="border-b border-[#0f766e]/40 bg-[#eef6f3] dark:bg-[#102420] shrink-0">
          <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">
                Proposed fix · {pendingPatch.summary}
              </p>
              <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] truncate">
                A Time-Machine snapshot is saved automatically before applying.
                {pendingPatch.provider ? ` · ${pendingPatch.provider} (${pendingPatch.model})` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={onApplyPatch}
                className="flex items-center gap-1 px-3 py-1 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Apply Fix
              </button>
              <button
                onClick={onDismissPatch}
                className="px-2.5 py-1 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#374151] dark:text-[#c8ddd7] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
          {patchPreviewLines.length > 0 && (
            <div className="max-h-36 overflow-y-auto px-3 pb-2 font-mono text-[11px] space-y-0.5">
              {patchPreviewLines.map((line, i) => (
                <div
                  key={i}
                  className={`px-2 py-0.5 rounded-sm whitespace-pre-wrap break-all ${
                    line.kind === 'add'
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                      : 'bg-red-500/15 text-red-800 dark:text-red-300'
                  }`}
                >
                  {line.kind === 'add' ? '+ ' : '- '}
                  {line.text}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Code editors */}
      <div className="flex-1 flex min-h-0 min-w-0 divide-x divide-[#d5e1dc] dark:divide-[#213832]">
        <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
          <CodeMirror
            ref={editorRef}
            key={`primary-${activeTab.path}-${settings.theme}`}
            value={activeTab.content}
            height="100%"
            className="h-full"
            style={{ fontSize: `${settings.fontSize}px` }}
            theme={settings.theme === 'dark' ? oneDark : 'light'}
            extensions={activeExtensions}
            basicSetup={{
              lineNumbers: true,
              highlightActiveLineGutter: true,
              foldGutter: true,
              bracketMatching: true,
              closeBrackets: true,
              autocompletion: true,
              allowMultipleSelections: true,
              tabSize: settings.tabSize,
            }}
            onChange={(val) => onChangeContent(activeTab.path, val)}
            onUpdate={(update) => {
              if (update.selectionSet) {
                const pos = update.state.selection.main.head;
                const line = update.state.doc.lineAt(pos);
                onCursorChange(line.number, pos - line.from + 1);
              }
            }}
          />
        </div>

        {splitTab && (
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            <div className="h-7 px-3 flex items-center justify-between text-[11px] bg-[#ebf2ef] dark:bg-[#101c19] border-b border-[#d5e1dc] dark:border-[#213832] text-[#4e635d] dark:text-[#8aa39c] shrink-0">
              <span className="truncate font-mono">{splitTab.path}</span>
              <span className="shrink-0">Split View</span>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              <CodeMirror
                key={`split-${splitTab.path}-${settings.theme}`}
                value={splitTab.content}
                height="100%"
                className="h-full"
                style={{ fontSize: `${settings.fontSize}px` }}
                theme={settings.theme === 'dark' ? oneDark : 'light'}
                extensions={splitExtensions}
                basicSetup={{
                  lineNumbers: true,
                  foldGutter: true,
                  bracketMatching: true,
                  tabSize: settings.tabSize,
                }}
                onChange={(val) => onChangeContent(splitTab.path, val)}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
