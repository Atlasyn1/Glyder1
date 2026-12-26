import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Boxes,
  Bug,
  Cpu,
  Database,
  Files,
  FlaskConical,
  FolderKanban,
  GitBranch,
  Globe,
  History,
  Home,
  Moon,
  Network,
  PanelBottom,
  PanelRight,
  Play,
  Search,
  Settings,
  Sparkles,
  Sun,
  Webhook,
  Wrench,
} from 'lucide-react';
import { api, detectLanguage } from './lib/api';
import { loadAiConfig, saveAiConfig } from './lib/aiStorage';
import type {
  ActivityId,
  AutoFixProposal,
  BottomPanelTab,
  BrowserLog,
  ByokAiConfig,
  DiagnosticItem,
  EditorSettings,
  FileNode,
  OpenTab,
  ProjectMeta,
  RightPanelTab,
  RuntimeInfo,
} from './types';
import { FileExplorer } from './components/FileExplorer';
import { SearchPanel } from './components/SearchPanel';
import { EditorPane } from './components/EditorPane';
import { BottomPanel, type TerminalEntry } from './components/BottomPanel';
import { BrowserPanel } from './components/BrowserPanel';
import { AiAssistantPanel } from './components/AiAssistantPanel';
import { GitPanel } from './components/GitPanel';
import { DebugPanel } from './components/DebugPanel';
import { RuntimeManagerView } from './components/RuntimeManagerView';
import { DependenciesView } from './components/DependenciesView';
import { ApiStudioView } from './components/ApiStudioView';
import { DatabaseStudioView } from './components/DatabaseStudioView';
import { ArchitectureStudioView } from './components/ArchitectureStudioView';
import { TestingLabView } from './components/TestingLabView';
import { ToolboxView } from './components/ToolboxView';
import { NotebookView } from './components/NotebookView';
import { ProjectsView } from './components/ProjectsView';
import { SettingsView } from './components/SettingsView';
import { TimeMachineView } from './components/TimeMachineView';
import { CommandPalette } from './components/CommandPalette';
import { HomePage } from './components/HomePage';

const DEFAULT_SETTINGS: EditorSettings = {
  theme: 'light',
  fontSize: 13,
  tabSize: 2,
  wordWrap: false,
  autoSave: true,
  showMinimapHints: false,
};

function flattenFiles(nodes: FileNode[]): string[] {
  const result: string[] = [];
  for (const node of nodes) {
    if (node.type === 'file') result.push(node.path);
    else if (node.children) result.push(...flattenFiles(node.children));
  }
  return result;
}

export default function App() {
  const [settings, setSettings] = useState<EditorSettings>(() => {
    try {
      const saved = localStorage.getItem('glyder.settings');
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_SETTINGS;
  });

  const [aiConfig, setAiConfig] = useState<ByokAiConfig>(() => loadAiConfig());
  const [hasServerDefault, setHasServerDefault] = useState(false);
  const [jumpTarget, setJumpTarget] = useState<{ path: string; line: number; nonce: number } | null>(null);
  const [pendingPatch, setPendingPatch] = useState<AutoFixProposal | null>(null);
  const [fixingErrorId, setFixingErrorId] = useState<string | null>(null);

  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [fileTree, setFileTree] = useState<FileNode[]>([]);
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null);
  const [splitTabPath, setSplitTabPath] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'home' | 'ide'>('home');
  const [activity, setActivity] = useState<ActivityId>('explorer');
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [rightTab, setRightTab] = useState<RightPanelTab>('browser');
  const [showBottomPanel, setShowBottomPanel] = useState(true);
  const [bottomTab, setBottomTab] = useState<BottomPanelTab>('terminal');
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [gitBranch, setGitBranch] = useState('main');
  const [runtimes, setRuntimes] = useState<RuntimeInfo[]>([]);
  const [breakpoints, setBreakpoints] = useState<Array<{ file: string; line: number }>>([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticItem[]>([]);
  const [browserLogs, setBrowserLogs] = useState<BrowserLog[]>([]);
  const [terminalEntries, setTerminalEntries] = useState<TerminalEntry[]>([]);
  const [outputLog, setOutputLog] = useState<string[]>([]);
  const [runningCommand, setRunningCommand] = useState(false);

  // Live preview cached content from disk / active tabs
  const [previewFiles, setPreviewFiles] = useState<{ html: string | null; css: string | null; js: string | null }>({
    html: null,
    css: null,
    js: null,
  });

  const [bootError, setBootError] = useState('');
  const autoSaveTimer = useRef<number | null>(null);

  // Sync theme class with documentElement for Tailwind v4 @custom-variant dark
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('glyder.settings', JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  // Global keyboard shortcuts (Cmd/Ctrl+K, Cmd/Ctrl+S)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (activeTabPath) void saveFile(activeTabPath);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const loadProjects = useCallback(async () => {
    try {
      const { projects: list } = await api.listProjects();
      setProjects(list);
      if (list.length > 0 && !activeProjectId) {
        setActiveProjectId(list[0].id);
      }
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to connect to Glyder server.');
    }
  }, [activeProjectId]);

  useEffect(() => {
    void loadProjects();
    api
      .getRuntimes()
      .then((res) => setRuntimes(res.runtimes))
      .catch(() => {});
    api
      .aiStatus()
      .then((res) => setHasServerDefault(res.hasServerGeminiKey))
      .catch(() => {});
  }, []);

  const handleUpdateAiConfig = useCallback((next: ByokAiConfig) => {
    setAiConfig(next);
    saveAiConfig(next);
  }, []);

  const refreshTree = useCallback(async (projectId: string) => {
    const { tree } = await api.getFileTree(projectId);
    setFileTree(tree);
    return tree;
  }, []);

  const loadPreviewAssets = useCallback(async (projectId: string) => {
    const loadOptional = async (p: string) => {
      try {
        return (await api.readFile(projectId, p)).content;
      } catch {
        return null;
      }
    };
    const [html, css, js] = await Promise.all([
      loadOptional('index.html'),
      loadOptional('styles.css'),
      loadOptional('app.js'),
    ]);
    setPreviewFiles({ html, css, js });
  }, []);

  const openFile = useCallback(
    async (filePath: string) => {
      if (!activeProjectId) return;
      const existing = tabs.find((t) => t.path === filePath);
      if (existing) {
        setActiveTabPath(filePath);
        setActivity('explorer');
        return;
      }
      try {
        const res = await api.readFile(activeProjectId, filePath);
        const tab: OpenTab = {
          path: filePath,
          content: res.content,
          savedContent: res.content,
          language: detectLanguage(filePath),
        };
        setTabs((prev) => [...prev, tab]);
        setActiveTabPath(filePath);
        setActivity('explorer');
      } catch (err) {
        setOutputLog((prev) => [...prev, `[Error] Unable to open ${filePath}: ${err instanceof Error ? err.message : 'unknown'}`]);
      }
    },
    [activeProjectId, tabs],
  );

  // Switch active project
  useEffect(() => {
    if (!activeProjectId) return;
    setTabs([]);
    setActiveTabPath(null);
    setSplitTabPath(null);
    setTerminalEntries([]);
    setBrowserLogs([]);
    setDiagnostics([]);

    refreshTree(activeProjectId)
      .then((tree) => {
        const files = flattenFiles(tree);
        const preferred = ['index.html', 'app.js', 'main.py', 'index.js', 'src/Main.java', 'main.cpp', 'README.md'];
        const first = preferred.find((p) => files.includes(p)) || files[0];
        if (first) {
          api.readFile(activeProjectId, first).then((res) => {
            setTabs([
              {
                path: first,
                content: res.content,
                savedContent: res.content,
                language: detectLanguage(first),
              },
            ]);
            setActiveTabPath(first);
          });
        }
      })
      .catch(() => {});

    void loadPreviewAssets(activeProjectId);

    api
      .gitStatus(activeProjectId)
      .then((g) => setGitBranch(g.initialized ? g.branch : 'no-git'))
      .catch(() => setGitBranch('—'));
  }, [activeProjectId, loadPreviewAssets, refreshTree]);

  const saveFile = useCallback(
    async (filePath: string) => {
      if (!activeProjectId) return;
      const target = tabs.find((t) => t.path === filePath);
      if (!target) return;
      await api.saveFile(activeProjectId, filePath, target.content);
      setTabs((prev) =>
        prev.map((t) => (t.path === filePath ? { ...t, savedContent: target.content } : t)),
      );
      if (filePath === 'index.html' || filePath === 'styles.css' || filePath === 'app.js') {
        void loadPreviewAssets(activeProjectId);
      }
    },
    [activeProjectId, loadPreviewAssets, tabs],
  );

  const handleChangeContent = useCallback(
    (filePath: string, content: string) => {
      setTabs((prev) => prev.map((t) => (t.path === filePath ? { ...t, content } : t)));
      if (filePath === 'index.html') setPreviewFiles((p) => ({ ...p, html: content }));
      if (filePath === 'styles.css') setPreviewFiles((p) => ({ ...p, css: content }));
      if (filePath === 'app.js') setPreviewFiles((p) => ({ ...p, js: content }));

      if (settings.autoSave && activeProjectId) {
        if (autoSaveTimer.current) window.clearTimeout(autoSaveTimer.current);
        autoSaveTimer.current = window.setTimeout(() => {
          api.saveFile(activeProjectId, filePath, content).then(() => {
            setTabs((prev) =>
              prev.map((t) => (t.path === filePath && t.content === content ? { ...t, savedContent: content } : t)),
            );
          });
        }, 700);
      }
    },
    [activeProjectId, settings.autoSave],
  );

  const handleCloseTab = useCallback(
    (filePath: string) => {
      setTabs((prev) => {
        const next = prev.filter((t) => t.path !== filePath);
        if (activeTabPath === filePath) {
          setActiveTabPath(next[next.length - 1]?.path || null);
        }
        if (splitTabPath === filePath) setSplitTabPath(null);
        return next;
      });
    },
    [activeTabPath, splitTabPath],
  );

  const handleToggleSplit = () => {
    if (splitTabPath) {
      setSplitTabPath(null);
    } else if (tabs.length >= 2) {
      const other = tabs.find((t) => t.path !== activeTabPath);
      setSplitTabPath(other?.path || null);
    } else if (activeTabPath) {
      setSplitTabPath(activeTabPath);
    }
  };

  const pushDiagnostics = useCallback(
    (source: DiagnosticItem['source'], items: Array<{ file: string; line: number; column: number; message: string }>) => {
      const time = new Date().toLocaleTimeString();
      setDiagnostics((prev) => [
        ...items.map((it) => ({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          source,
          severity: 'error' as const,
          message: it.message,
          file: it.file,
          line: it.line,
          column: it.column,
          timestamp: time,
        })),
        ...prev,
      ].slice(0, 80));
    },
    [],
  );

  const handleRunCommand = useCallback(
    async (cmd: string) => {
      if (!activeProjectId) return;
      setShowBottomPanel(true);
      setBottomTab('terminal');
      setRunningCommand(true);
      try {
        const res = await api.runCommand(activeProjectId, cmd);
        setTerminalEntries((prev) => [
          ...prev,
          {
            id: `${Date.now()}`,
            command: res.command,
            stdout: res.stdout,
            stderr: res.stderr,
            exitCode: res.exitCode,
            durationMs: res.durationMs,
          },
        ]);
        if (res.parsedErrors.length > 0) {
          pushDiagnostics('terminal', res.parsedErrors);
        }
        await refreshTree(activeProjectId);
      } catch (err) {
        setTerminalEntries((prev) => [
          ...prev,
          {
            id: `${Date.now()}`,
            command: cmd,
            stdout: '',
            stderr: err instanceof Error ? err.message : 'Command error',
            exitCode: 1,
            durationMs: 0,
          },
        ]);
      } finally {
        setRunningCommand(false);
      }
    },
    [activeProjectId, pushDiagnostics, refreshTree],
  );

  const handleRunActive = useCallback(async () => {
    if (!activeProjectId) return;
    const project = projects.find((p) => p.id === activeProjectId);
    const targetPath = activeTabPath || (project?.template === 'python' ? 'main.py' : 'index.html');

    // Ensure latest unsaved buffer is saved before executing
    if (activeTabPath) {
      const openTab = tabs.find((t) => t.path === activeTabPath);
      if (openTab && openTab.content !== openTab.savedContent) {
        await saveFile(activeTabPath);
      }
    }

    setShowBottomPanel(true);
    setBottomTab('output');
    setOutputLog((prev) => [...prev, `▶ Running ${targetPath}...`]);
    api.createSnapshot(activeProjectId, `Before running ${targetPath}`, 'run').catch(() => {});
    try {
      const res = await api.runFile(activeProjectId, targetPath);
      if (res.openPreview) {
        setShowRightPanel(true);
        setRightTab('browser');
      }
      setOutputLog((prev) => [...prev, `$ ${res.command}  [${res.language}]`]);
      if (res.stdout) setOutputLog((prev) => [...prev, res.stdout.trimEnd()]);
      if (res.stderr) setOutputLog((prev) => [...prev, res.stderr.trimEnd()]);
      setOutputLog((prev) => [...prev, `Exited with code ${res.exitCode ?? '?'} (${res.durationMs}ms)\n`]);
      if (res.parsedErrors.length > 0) pushDiagnostics('output', res.parsedErrors);
    } catch (err) {
      setOutputLog((prev) => [...prev, `[Error] ${err instanceof Error ? err.message : 'Execution failed'}\n`]);
    }
  }, [activeProjectId, activeTabPath, projects, pushDiagnostics, saveFile, tabs]);

  const handleBrowserLog = useCallback(
    (log: BrowserLog) => {
      setBrowserLogs((prev) => [log, ...prev].slice(0, 100));
      if (log.level === 'error') {
        setDiagnostics((prev) => [
          {
            id: log.id,
            source: 'browser' as const,
            severity: 'error' as const,
            message: log.text,
            file: log.file,
            line: log.line,
            timestamp: log.timestamp,
          },
          ...prev,
        ].slice(0, 80));
      }
    },
    [],
  );

  const handleToggleBreakpoint = useCallback((file: string, line: number) => {
    setBreakpoints((prev) => {
      const exists = prev.some((bp) => bp.file === file && bp.line === line);
      return exists ? prev.filter((bp) => !(bp.file === file && bp.line === line)) : [...prev, { file, line }];
    });
  }, []);

  const handleJumpToLocation = useCallback(
    async (file: string, line?: number) => {
      await openFile(file);
      if (line && line > 0) {
        setJumpTarget({ path: file, line, nonce: Date.now() });
      }
    },
    [openFile],
  );

  const handleCheckErrors = useCallback(
    async (targetPath?: string) => {
      if (!activeProjectId) return;
      const filePath = targetPath || activeTabPath;
      if (!filePath) return;
      const openTab = tabs.find((t) => t.path === filePath);
      if (openTab && openTab.content !== openTab.savedContent) {
        await saveFile(filePath);
      }
      setShowBottomPanel(true);
      setBottomTab('problems');
      try {
        const res = await api.checkErrors(activeProjectId, filePath);
        const now = new Date().toLocaleTimeString();
        setDiagnostics((prev) => [
          ...res.diagnostics.map((d) => ({
            id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            source: 'editor' as const,
            severity: d.severity,
            message: d.message,
            file: d.file,
            line: d.line,
            column: d.column,
            timestamp: now,
          })),
          ...prev.filter((p) => !(p.source === 'editor' && p.file === filePath)),
        ].slice(0, 80));
        if (res.diagnostics.length === 0) {
          setOutputLog((prev) => [...prev, `✓ Static check passed for ${filePath} (0 errors).`]);
        }
      } catch (err) {
        setOutputLog((prev) => [...prev, `[Check Error] ${err instanceof Error ? err.message : 'Unable to scan file'}`]);
      }
    },
    [activeProjectId, activeTabPath, saveFile, tabs],
  );

  const handleAutoFixDiagnostic = useCallback(
    async (diag?: DiagnosticItem) => {
      if (!activeProjectId) return;
      const targetPath = diag?.file || activeTabPath;
      if (!targetPath) return;
      setFixingErrorId(diag?.id || 'active');
      try {
        let content = tabs.find((t) => t.path === targetPath)?.content;
        if (content === undefined) {
          const read = await api.readFile(activeProjectId, targetPath);
          content = read.content;
        }
        await openFile(targetPath);
        if (diag?.line) {
          setJumpTarget({ path: targetPath, line: diag.line, nonce: Date.now() });
        }
        const errorMessage =
          diag?.message ||
          diagnostics.find((d) => d.file === targetPath)?.message ||
          'Review this file for bugs, syntax issues, or runtime errors and provide the cleanest corrected version.';
        const patch = await api.aiAutoFix({
          filePath: targetPath,
          fileContent: content,
          language: detectLanguage(targetPath),
          errorMessage,
          errorLine: diag?.line,
          aiConfig,
        });
        setPendingPatch({
          filePath: targetPath,
          originalContent: content,
          patchedCode: patch.patchedCode,
          summary: patch.summary,
          errorMessage,
          errorLine: diag?.line,
          model: patch.model,
          provider: patch.provider,
        });
      } catch (err) {
        setShowBottomPanel(true);
        setBottomTab('output');
        setOutputLog((prev) => [
          ...prev,
          `[Auto-Fix] ${err instanceof Error ? err.message : 'Unable to generate fix. Check your API key in Settings.'}`,
        ]);
      } finally {
        setFixingErrorId(null);
      }
    },
    [activeProjectId, activeTabPath, aiConfig, diagnostics, openFile, tabs],
  );

  const handleApplyPatch = useCallback(async () => {
    if (!pendingPatch || !activeProjectId) return;
    try {
      await api.createSnapshot(activeProjectId, `Before AI fix: ${pendingPatch.filePath}`, 'ai-patch');
    } catch {
      // proceed even if snapshot fails
    }
    await api.saveFile(activeProjectId, pendingPatch.filePath, pendingPatch.patchedCode);
    setTabs((prev) =>
      prev.map((t) =>
        t.path === pendingPatch.filePath
          ? { ...t, content: pendingPatch.patchedCode, savedContent: pendingPatch.patchedCode }
          : t,
      ),
    );
    if (pendingPatch.filePath === 'index.html' || pendingPatch.filePath === 'styles.css' || pendingPatch.filePath === 'app.js') {
      void loadPreviewAssets(activeProjectId);
    }
    setOutputLog((prev) => [...prev, `✓ Applied AI fix to ${pendingPatch.filePath} (Time-Machine backup saved).`]);
    setPendingPatch(null);
    void handleCheckErrors(pendingPatch.filePath);
  }, [activeProjectId, handleCheckErrors, loadPreviewAssets, pendingPatch]);

  const handleSnapshotRestored = useCallback(
    async (restoredFiles: string[]) => {
      if (!activeProjectId) return;
      await refreshTree(activeProjectId);
      for (const filePath of restoredFiles) {
        const isOpen = tabs.some((t) => t.path === filePath);
        if (isOpen) {
          try {
            const res = await api.readFile(activeProjectId, filePath);
            setTabs((prev) =>
              prev.map((t) => (t.path === filePath ? { ...t, content: res.content, savedContent: res.content } : t)),
            );
          } catch {
            // ignore
          }
        }
      }
      void loadPreviewAssets(activeProjectId);
    },
    [activeProjectId, loadPreviewAssets, refreshTree, tabs],
  );

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;
  const activeTab = tabs.find((t) => t.path === activeTabPath) || null;
  const allFilePaths = useMemo(() => flattenFiles(fileTree), [fileTree]);

  const activeRuntime = useMemo(() => {
    const hint = activeProject?.runtimeHint || 'node';
    return runtimes.find((r) => r.id === hint) || runtimes.find((r) => r.installed);
  }, [activeProject?.runtimeHint, runtimes]);

  const isSidebarMode = activity === 'explorer' || activity === 'search';

  const navItems: Array<{ id: ActivityId; label: string; icon: typeof Files }> = [
    { id: 'explorer', label: 'Explorer & Editor', icon: Files },
    { id: 'search', label: 'Search Files', icon: Search },
    { id: 'git', label: 'Source Control', icon: GitBranch },
    { id: 'history', label: 'Code Time-Machine', icon: History },
    { id: 'debug', label: 'Errors & Debug', icon: Bug },
    { id: 'runtimes', label: 'Runtime Manager', icon: Cpu },
    { id: 'dependencies', label: 'Dependencies & Installer', icon: Boxes },
    { id: 'api', label: 'API Studio', icon: Webhook },
    { id: 'database', label: 'Database Studio', icon: Database },
    { id: 'architecture', label: 'Architecture Studio', icon: Network },
    { id: 'tests', label: 'Testing Lab', icon: FlaskConical },
    { id: 'toolbox', label: 'Developer Toolbox', icon: Wrench },
    { id: 'notebook', label: 'Docs & Notebook', icon: BookOpen },
    { id: 'projects', label: 'Projects', icon: FolderKanban },
    { id: 'settings', label: 'Settings & AI Key', icon: Settings },
  ];

  if (viewMode === 'home') {
    return (
      <HomePage
        theme={settings.theme}
        runtimes={runtimes}
        onToggleTheme={() => setSettings((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' }))}
        onLaunchIde={(initialView) => {
          if (initialView) setActivity(initialView);
          setViewMode('ide');
        }}
      />
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#f7faf8] dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef]">
      {/* Top Bar */}
      <header className="h-11 px-3 flex items-center justify-between gap-4 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => setViewMode('home')}
            title="Back to Glyder Home & Download"
            className="flex items-center gap-2 shrink-0 hover:opacity-80 transition-opacity cursor-pointer"
          >
            <span className="w-7 h-7 shrink-0 flex items-center justify-center">
              <img
                src="/assets/glyder-logo.png"
                alt="Glyder logo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </span>
            <span className="text-sm font-bold tracking-tight whitespace-nowrap">Glyder</span>
          </button>

          <button
            onClick={() => setViewMode('home')}
            title="Home & Download"
            className="p-1 rounded text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#ebf2ef] dark:hover:bg-[#162622] cursor-pointer shrink-0"
          >
            <Home className="w-3.5 h-3.5" />
          </button>

          <span className="text-[#d5e1dc] dark:text-[#213832] shrink-0">/</span>

          <select
            value={activeProjectId}
            onChange={(e) => setActiveProjectId(e.target.value)}
            aria-label="Active project"
            className="max-w-[200px] px-2 py-1 text-xs font-medium rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] truncate"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Center command palette trigger */}
        <button
          onClick={() => setPaletteOpen(true)}
          className="hidden md:flex items-center justify-between gap-6 px-3 py-1.5 w-72 rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-xs text-[#4e635d] dark:text-[#8aa39c] hover:border-[#14b8a6] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <span className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5" />
            Search files or commands...
          </span>
          <span className="font-mono text-[11px]">Ctrl+K</span>
        </button>

        {/* Right controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => void handleRunActive()}
            title="Run active file or project"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#0f766e] hover:bg-[#0d625b] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Run
          </button>
          <button
            onClick={() => setShowBottomPanel((v) => !v)}
            title="Toggle bottom panel"
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              showBottomPanel
                ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]'
                : 'text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#ebf2ef] dark:hover:bg-[#162622]'
            }`}
          >
            <PanelBottom className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowRightPanel((v) => !v)}
            title="Toggle right panel (Browser / AI)"
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              showRightPanel
                ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]'
                : 'text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#ebf2ef] dark:hover:bg-[#162622]'
            }`}
          >
            <PanelRight className="w-4 h-4" />
          </button>
          <button
            onClick={() => setSettings((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' }))}
            title="Toggle theme"
            className="p-1.5 rounded-md text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#ebf2ef] dark:hover:bg-[#162622] cursor-pointer"
          >
            {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {bootError && (
        <div className="px-4 py-2 text-xs text-red-600 dark:text-red-400 bg-red-500/10 border-b border-red-500/20">
          {bootError}
        </div>
      )}

      {/* Main workspace body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Activity Rail */}
        <nav
          aria-label="Glyder Workspace Navigation"
          className="w-11 py-1.5 flex flex-col items-center gap-0.5 border-r border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-y-auto shrink-0"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activity === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActivity(item.id)}
                title={item.label}
                aria-label={item.label}
                className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                    : 'text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#ebf2ef] dark:hover:bg-[#162622] hover:text-[#0f1f1b] dark:hover:text-[#e6f2ef]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </nav>

        {/* Optional Left Sidebar for Explorer / Search */}
        {isSidebarMode && (
          <aside className="hidden sm:flex w-60 flex-col border-r border-[#d5e1dc] dark:border-[#213832] shrink-0 overflow-hidden">
            {activity === 'explorer' && activeProject && (
              <FileExplorer
                projectName={activeProject.name}
                tree={fileTree}
                activePath={activeTabPath}
                onOpenFile={(p) => void openFile(p)}
                onCreateEntry={async (p, type) => {
                  await api.createEntry(activeProject.id, p, type);
                  await refreshTree(activeProject.id);
                }}
                onDeleteEntry={async (p) => {
                  await api.deleteEntry(activeProject.id, p);
                  handleCloseTab(p);
                  await refreshTree(activeProject.id);
                }}
                onRefresh={() => void refreshTree(activeProject.id)}
              />
            )}
            {activity === 'search' && activeProject && (
              <SearchPanel
                projectId={activeProject.id}
                onJumpToFile={(p) => void openFile(p)}
              />
            )}
          </aside>
        )}

        {/* Center + Right + Bottom */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
            {/* Primary Center Pane */}
            <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
              {isSidebarMode && (
                <EditorPane
                  tabs={tabs}
                  activePath={activeTabPath}
                  splitPath={splitTabPath}
                  settings={settings}
                  jumpTarget={jumpTarget}
                  pendingPatch={pendingPatch}
                  onApplyPatch={() => void handleApplyPatch()}
                  onDismissPatch={() => setPendingPatch(null)}
                  onCheckErrors={(p) => void handleCheckErrors(p)}
                  onSelectTab={setActiveTabPath}
                  onCloseTab={handleCloseTab}
                  onChangeContent={handleChangeContent}
                  onSaveFile={(p) => void saveFile(p)}
                  onToggleSplit={handleToggleSplit}
                  onCursorChange={(line, col) => setCursor({ line, col })}
                  onToggleBreakpoint={handleToggleBreakpoint}
                  onQuickCreate={() => {
                    if (!activeProject) return;
                    const name = `snippet-${Date.now().toString().slice(-4)}.js`;
                    api.createEntry(activeProject.id, name, 'file').then(async () => {
                      await refreshTree(activeProject.id);
                      await openFile(name);
                    });
                  }}
                  onOpenProjectFile={(p) => void openFile(p)}
                />
              )}

              {activity === 'git' && activeProject && (
                <GitPanel projectId={activeProject.id} onBranchChange={setGitBranch} />
              )}

              {activity === 'history' && activeProject && (
                <TimeMachineView
                  projectId={activeProject.id}
                  onRestored={(files) => void handleSnapshotRestored(files)}
                />
              )}

              {activity === 'debug' && (
                <DebugPanel
                  breakpoints={breakpoints}
                  diagnostics={diagnostics}
                  onRemoveBreakpoint={handleToggleBreakpoint}
                  onJumpToLocation={(file, line) => void handleJumpToLocation(file, line)}
                  onClearDiagnostics={() => setDiagnostics([])}
                  onAutoFixDiagnostic={(d) => void handleAutoFixDiagnostic(d)}
                  fixingErrorId={fixingErrorId}
                />
              )}

              {activity === 'runtimes' && (
                <RuntimeManagerView
                  projectRuntimeHint={activeProject?.runtimeHint}
                  onRuntimesLoaded={setRuntimes}
                />
              )}

              {activity === 'dependencies' && activeProject && (
                <DependenciesView
                  projectId={activeProject.id}
                  projectName={activeProject.name}
                  onOpenManifest={(m) => void openFile(m)}
                />
              )}

              {activity === 'api' && <ApiStudioView />}

              {activity === 'database' && activeProject && (
                <DatabaseStudioView projectId={activeProject.id} />
              )}

              {activity === 'architecture' && activeProject && (
                <ArchitectureStudioView projectId={activeProject.id} />
              )}

              {activity === 'tests' && activeProject && (
                <TestingLabView
                  projectId={activeProject.id}
                  template={activeProject.template}
                  onDiagnosticsFound={(errs) => pushDiagnostics('output', errs)}
                />
              )}

              {activity === 'toolbox' && <ToolboxView />}

              {activity === 'notebook' && activeProject && (
                <NotebookView
                  project={activeProject}
                  onSaveNotes={async (notes) => {
                    const { project } = await api.updateProjectMeta(activeProject.id, { notes });
                    setProjects((prev) => prev.map((p) => (p.id === project.id ? project : p)));
                  }}
                />
              )}

              {activity === 'projects' && (
                <ProjectsView
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={(id) => {
                    setActiveProjectId(id);
                    setActivity('explorer');
                  }}
                  onCreateProject={async (payload) => {
                    const { project } = await api.createProject(payload);
                    setProjects((prev) => [project, ...prev]);
                    setActiveProjectId(project.id);
                    setActivity('explorer');
                  }}
                  onUpdateProject={async (id, payload) => {
                    const { project } = await api.updateProjectMeta(id, payload);
                    setProjects((prev) => prev.map((p) => (p.id === project.id ? project : p)));
                  }}
                />
              )}

              {activity === 'settings' && (
                <SettingsView
                  settings={settings}
                  onChange={setSettings}
                  aiConfig={aiConfig}
                  hasServerDefault={hasServerDefault}
                  onChangeAiConfig={handleUpdateAiConfig}
                />
              )}
            </main>

            {/* Right Panel: Built-in Browser or AI Assistant */}
            {showRightPanel && isSidebarMode && activeProject && (
              <aside className="hidden lg:flex w-[380px] xl:w-[440px] flex-col border-l border-[#d5e1dc] dark:border-[#213832] shrink-0 overflow-hidden bg-white dark:bg-[#101c19]">
                <div className="h-9 px-2 flex items-center gap-1 border-b border-[#d5e1dc] dark:border-[#213832] shrink-0">
                  <button
                    onClick={() => setRightTab('browser')}
                    className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors cursor-pointer ${
                      rightTab === 'browser'
                        ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] font-medium'
                        : 'text-[#4e635d] dark:text-[#8aa39c]'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Browser Preview
                  </button>
                  <button
                    onClick={() => setRightTab('ai')}
                    className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors cursor-pointer ${
                      rightTab === 'ai'
                        ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] font-medium'
                        : 'text-[#4e635d] dark:text-[#8aa39c]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    AI Assistant
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-hidden">
                  {rightTab === 'browser' ? (
                    <BrowserPanel
                      projectId={activeProject.id}
                      tabs={tabs}
                      htmlContent={previewFiles.html}
                      cssContent={previewFiles.css}
                      jsContent={previewFiles.js}
                      onLog={handleBrowserLog}
                      onJumpToFile={(file) => void handleJumpToLocation(file)}
                    />
                  ) : (
                    <AiAssistantPanel
                      activeTab={activeTab}
                      aiConfig={aiConfig}
                      hasServerDefault={hasServerDefault}
                      diagnostics={diagnostics}
                      onOpenSettings={() => setActivity('settings')}
                      onAutoFixActive={() => void handleAutoFixDiagnostic()}
                    />
                  )}
                </div>
              </aside>
            )}
          </div>

          {/* Bottom Panel: Real Terminal, Problems, Browser Console, Output */}
          {showBottomPanel && (
            <div className="h-56 shrink-0 overflow-hidden">
              <BottomPanel
                activeTab={bottomTab}
                onSelectTab={setBottomTab}
                onClose={() => setShowBottomPanel(false)}
                terminalEntries={terminalEntries}
                runningCommand={runningCommand}
                onRunCommand={handleRunCommand}
                onClearTerminal={() => setTerminalEntries([])}
                diagnostics={diagnostics}
                onClearDiagnostics={() => setDiagnostics([])}
                browserLogs={browserLogs}
                onClearBrowserLogs={() => setBrowserLogs([])}
                outputLog={outputLog}
                onClearOutput={() => setOutputLog([])}
                onJumpToLocation={(file, line) => void handleJumpToLocation(file, line)}
                onAutoFixDiagnostic={(d) => void handleAutoFixDiagnostic(d)}
                fixingErrorId={fixingErrorId}
                onScanActiveFile={() => void handleCheckErrors()}
              />
            </div>
          )}
        </div>
      </div>

      {/* Status Bar */}
      <footer className="h-6 px-3 flex items-center justify-between text-[11px] font-mono border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#4e635d] dark:text-[#8aa39c] shrink-0">
        <div className="flex items-center gap-3 min-w-0 truncate">
          <button
            onClick={() => setActivity('git')}
            className="flex items-center gap-1 hover:text-[#0f1f1b] dark:hover:text-[#e6f2ef] cursor-pointer"
          >
            <GitBranch className="w-3 h-3" />
            <span>{gitBranch}</span>
          </button>
          <button
            onClick={() => {
              setShowBottomPanel(true);
              setBottomTab('problems');
            }}
            className="hover:text-[#0f1f1b] dark:hover:text-[#e6f2ef] tabular-nums cursor-pointer"
          >
            {diagnostics.length} problem{diagnostics.length === 1 ? '' : 's'}
          </button>
          {activeRuntime?.version && (
            <button
              onClick={() => setActivity('runtimes')}
              className="hidden sm:inline hover:text-[#0f1f1b] dark:hover:text-[#e6f2ef] truncate cursor-pointer"
            >
              {activeRuntime.name} {activeRuntime.version}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0 tabular-nums">
          {activeTab && (
            <>
              <span>Ln {cursor.line}, Col {cursor.col}</span>
              <span>{activeTab.language}</span>
            </>
          )}
          <span className="hidden sm:inline">UTF-8</span>
        </div>
      </footer>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setActivity}
        onToggleTheme={() => setSettings((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' }))}
        onRunActive={() => void handleRunActive()}
        onOpenFile={(p) => void openFile(p)}
        filePaths={allFilePaths}
      />
    </div>
  );
}
