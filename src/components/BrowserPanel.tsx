import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Code2,
  Download,
  Globe,
  Home,
  Maximize2,
  Minimize2,
  Monitor,
  MousePointerClick,
  Plus,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Tablet,
  Terminal,
  Webhook,
  X,
} from 'lucide-react';
import { triggerBlobDownload } from '../lib/zip';
import {
  buildBrowserBridgeScript,
  type DomTreeNode,
  type InspectedElementInfo,
  type StorageSnapshot,
} from '../lib/browserBridge';
import {
  ChromeDevToolsDrawer,
  type ConsoleEntry,
  type DevToolsTab,
  type NetworkEntryItem,
} from './ChromeDevToolsDrawer';
import { PostmanApiTester, type IncomingApiRequest } from './PostmanApiTester';
import type { BrowserLog, OpenTab } from '../types';

interface BrowserPanelProps {
  projectId: string;
  tabs: OpenTab[];
  htmlContent: string | null;
  cssContent: string | null;
  jsContent: string | null;
  activePreviewPath?: string;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onLog: (log: BrowserLog) => void;
  onJumpToFile: (file: string, line?: number) => void;
}

type BrowserTabKind = 'preview' | 'url' | 'api';
type ViewportMode = 'desktop' | 'tablet' | 'mobile';

interface BrowserTab {
  id: string;
  title: string;
  kind: BrowserTabKind;
  address: string;
  history: string[];
  historyIndex: number;
}

const QUICK_URLS = [
  { label: 'App Preview', addr: (projectId: string) => `preview://${projectId}/index.html` },
  { label: 'API Tester', addr: () => 'api://tester' },
  { label: 'Localhost 5173', addr: () => 'http://localhost:5173' },
  { label: 'Localhost 3000', addr: () => 'http://localhost:3000' },
];

function classifyAddress(raw: string, projectId: string): { kind: BrowserTabKind; address: string; title: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: 'preview', address: `preview://${projectId}/index.html`, title: 'App Preview' };
  }
  if (trimmed === 'api://tester' || trimmed.startsWith('api://')) {
    return { kind: 'api', address: 'api://tester', title: 'API Tester' };
  }
  if (trimmed.startsWith('preview://')) {
    const file = trimmed.split('/').pop() || 'index.html';
    return { kind: 'preview', address: trimmed, title: file };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      return { kind: 'url', address: u.toString(), title: u.hostname };
    } catch {
      return { kind: 'url', address: trimmed, title: trimmed.slice(0, 24) };
    }
  }
  if (/^localhost(:\d+)?(\/.*)?$/i.test(trimmed) || /^127\.0\.0\.1(:\d+)?(\/.*)?$/.test(trimmed)) {
    const full = `http://${trimmed}`;
    return { kind: 'url', address: full, title: trimmed };
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    const full = `https://${trimmed}`;
    return { kind: 'url', address: full, title: trimmed.split('/')[0] };
  }
  const clean = trimmed.replace(/^\/+/, '');
  return { kind: 'preview', address: `preview://${projectId}/${clean}`, title: clean.split('/').pop() || clean };
}

function makePreviewTab(projectId: string, file = 'index.html'): BrowserTab {
  const addr = `preview://${projectId}/${file}`;
  return {
    id: `bt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: file.split('/').pop() || 'App Preview',
    kind: 'preview',
    address: addr,
    history: [addr],
    historyIndex: 0,
  };
}

export function BrowserPanel({
  projectId,
  tabs: openEditorTabs,
  htmlContent,
  cssContent,
  jsContent,
  activePreviewPath,
  isFullscreen = false,
  onToggleFullscreen,
  onLog,
  onJumpToFile,
}: BrowserPanelProps) {
  const [browserTabs, setBrowserTabs] = useState<BrowserTab[]>(() => [
    makePreviewTab(projectId, activePreviewPath || 'index.html'),
  ]);
  const [activeBrowserTabId, setActiveBrowserTabId] = useState<string>(() => browserTabs[0]?.id || '');
  const [addressInput, setAddressInput] = useState<string>(
    `preview://${projectId}/${activePreviewPath || 'index.html'}`,
  );
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [rotated, setRotated] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Chrome DevTools drawer state
  const [showDevTools, setShowDevTools] = useState<boolean>(isFullscreen);
  const [devToolsTab, setDevToolsTab] = useState<DevToolsTab>('console');
  const [devToolsHeight, setDevToolsHeight] = useState<number>(260);
  const [devToolsMaximized, setDevToolsMaximized] = useState<boolean>(false);
  const [inspecting, setInspecting] = useState<boolean>(false);
  const [preserveLog, setPreserveLog] = useState<boolean>(false);

  // Console, DOM, Storage, Network state
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const [consoleVars, setConsoleVars] = useState<string[]>([]);
  const [domTree, setDomTree] = useState<DomTreeNode | null>(null);
  const [selectedElement, setSelectedElement] = useState<InspectedElementInfo | null>(null);
  const [storage, setStorage] = useState<StorageSnapshot | null>(null);
  const [networkEntries, setNetworkEntries] = useState<NetworkEntryItem[]>([]);

  // Replay request passed into Postman API Tester
  const [incomingApiReq, setIncomingApiReq] = useState<IncomingApiRequest | null>(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const prevProjectRef = useRef(projectId);

  const activeTab = useMemo(
    () => browserTabs.find((t) => t.id === activeBrowserTabId) || browserTabs[0],
    [browserTabs, activeBrowserTabId],
  );

  const postToFrame = useCallback((msg: Record<string, unknown>) => {
    try {
      iframeRef.current?.contentWindow?.postMessage(msg, '*');
    } catch {
      // ignore if iframe not mounted
    }
  }, []);

  // Reset preview tab & logs when switching projects
  useEffect(() => {
    if (prevProjectRef.current === projectId) return;
    prevProjectRef.current = projectId;
    const fresh = makePreviewTab(projectId, 'index.html');
    setBrowserTabs([fresh]);
    setActiveBrowserTabId(fresh.id);
    setAddressInput(fresh.address);
    if (!preserveLog) {
      setConsoleEntries([]);
      setConsoleVars([]);
    }
    setNetworkEntries([]);
    setDomTree(null);
    setSelectedElement(null);
    setStorage(null);
    setInspecting(false);
  }, [projectId, preserveLog]);

  // Clear non-preserved logs & inspect mode when reloading
  useEffect(() => {
    setInspecting(false);
    if (!preserveLog && reloadKey > 0) {
      setConsoleEntries([]);
    }
    if (reloadKey > 0) {
      setConsoleVars([]);
    }
    setDomTree(null);
    setSelectedElement(null);
  }, [reloadKey, preserveLog]);

  // Sync address bar with active browser tab
  useEffect(() => {
    if (activeTab) {
      setAddressInput(activeTab.address);
    }
  }, [activeTab?.id, activeTab?.address]);

  // Jump to requested HTML preview file when user hits Run on an HTML file
  useEffect(() => {
    if (!activePreviewPath) return;
    const targetAddr = `preview://${projectId}/${activePreviewPath}`;
    const existingPreview = browserTabs.find((t) => t.kind === 'preview');
    if (existingPreview) {
      setBrowserTabs((prev) =>
        prev.map((t) => {
          if (t.id !== existingPreview.id) return t;
          const nextHistory =
            t.address === targetAddr ? t.history : [...t.history.slice(0, t.historyIndex + 1), targetAddr];
          return {
            ...t,
            title: activePreviewPath.split('/').pop() || 'App Preview',
            address: targetAddr,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
          };
        }),
      );
      setActiveBrowserTabId(existingPreview.id);
    } else {
      const created = makePreviewTab(projectId, activePreviewPath);
      setBrowserTabs((prev) => [...prev, created]);
      setActiveBrowserTabId(created.id);
    }
    setReloadKey((k) => k + 1);
  }, [activePreviewPath, projectId]);

  useEffect(() => {
    if (isFullscreen) {
      setShowDevTools(true);
    }
  }, [isFullscreen]);

  // Keyboard shortcut: Ctrl+Shift+I or F12 toggles DevTools
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F12' || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'i')) {
        e.preventDefault();
        setShowDevTools((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Receive Console, Eval, DOM Inspector, Storage, and Network messages from sandboxed iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.__chordcode !== true) return;
      if (iframeRef.current?.contentWindow && event.source !== iframeRef.current.contentWindow) return;

      if (data.type === 'consoleClear') {
        setConsoleEntries([]);
        return;
      }

      if (data.type === 'copyToClipboard') {
        void navigator.clipboard.writeText(String(data.text ?? ''));
        return;
      }

      if (data.type === 'network') {
        const entry: NetworkEntryItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          method: String(data.method || 'GET').toUpperCase(),
          url: String(data.url || ''),
          status: Number(data.status || 0),
          statusText: String(data.statusText || ''),
          durationMs: Math.round(Number(data.durationMs || 0)),
          sizeBytes: Number(data.sizeBytes || 0),
          bodyPreview: String(data.bodyPreview || '').slice(0, 8000),
          timestamp: new Date().toLocaleTimeString(),
          source: 'app',
        };
        setNetworkEntries((prev) => [entry, ...prev].slice(0, 80));
        return;
      }

      if (data.type === 'evalResult') {
        if (Array.isArray(data.vars)) {
          setConsoleVars(data.vars.filter((v: unknown) => typeof v === 'string'));
        }
        const ok = Boolean(data.ok);
        const entry: ConsoleEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          level: ok ? 'result' : 'error',
          text: String(data.text ?? 'undefined'),
          valueType: typeof data.valueType === 'string' ? data.valueType : undefined,
          expandable: Boolean(data.expandable),
          timestamp: new Date().toLocaleTimeString(),
        };
        setConsoleEntries((prev) => [...prev, entry].slice(-200));
        return;
      }

      if (data.type === 'elementSelected') {
        setSelectedElement((data.element as InspectedElementInfo) || null);
        setInspecting(false);
        setShowDevTools(true);
        setDevToolsTab('elements');
        return;
      }

      if (data.type === 'domTree') {
        setDomTree((data.tree as DomTreeNode) || null);
        return;
      }

      if (data.type === 'storageSnapshot') {
        setStorage((data.storage as StorageSnapshot) || null);
        return;
      }

      const level = (['log', 'info', 'warn', 'error'].includes(data.level)
        ? data.level
        : 'log') as BrowserLog['level'];
      const text = String(data.text || '');
      const locMatch = /([a-zA-Z0-9_./-]+\.(?:js|ts|jsx|tsx|html|css)):(\d+)/.exec(text);
      const entry: ConsoleEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        level,
        text,
        timestamp: new Date().toLocaleTimeString(),
        file: locMatch ? locMatch[1] : undefined,
        line: locMatch ? Number(locMatch[2]) : undefined,
      };
      setConsoleEntries((prev) => [...prev, entry].slice(-200));
      onLog({
        id: entry.id,
        level,
        text,
        timestamp: entry.timestamp,
        file: entry.file,
        line: entry.line,
      });
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onLog]);

  // Build self-contained HTML preview with Chrome DevTools bridge injected
  const bundledDoc = useMemo(() => {
    const requestedFile =
      activeTab?.kind === 'preview' ? activeTab.address.replace(`preview://${projectId}/`, '') || 'index.html' : 'index.html';

    const openHtmlTab =
      openEditorTabs.find((t) => t.path === requestedFile) || openEditorTabs.find((t) => /\.html?$/i.test(t.path));
    const openSvgTab = requestedFile.toLowerCase().endsWith('.svg')
      ? openEditorTabs.find((t) => t.path === requestedFile)
      : undefined;

    let rawHtml: string | null = null;
    if (openSvgTab) {
      rawHtml = `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f8fafc">${openSvgTab.content}</body></html>`;
    } else if (openHtmlTab) {
      rawHtml = openHtmlTab.content;
    } else {
      rawHtml = htmlContent;
    }

    const bridgeScript = buildBrowserBridgeScript();

    if (!rawHtml) {
      return `<!doctype html><html><head>${bridgeScript}</head><body style="font-family:system-ui,-apple-system,sans-serif;padding:32px;background:#0b1412;color:#8aa39c;margin:0;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;min-height:100vh;box-sizing:border-box"><div style="max-width:460px"><h2 style="color:#e6f2ef;margin:0 0 8px;font-size:20px">Glyder Browser Ready</h2><p style="margin:0 0 14px;font-size:13px;line-height:1.5">No <code style="color:#2dd4bf">index.html</code> file found in this project yet. Add an HTML file to preview it live here, or type any URL or <code style="color:#2dd4bf">api://tester</code> in the address bar.</p></div></body></html>`;
    }

    let doc = rawHtml;

    // Inline local CSS
    const cssMap = new Map<string, string>();
    if (cssContent) cssMap.set('styles.css', cssContent);
    for (const t of openEditorTabs) {
      if (/\.css$/i.test(t.path)) {
        cssMap.set(t.path, t.content);
        const baseName = t.path.split('/').pop();
        if (baseName) cssMap.set(baseName, t.content);
      }
    }
    let inlinedFallbackCss = false;
    doc = doc.replace(/<link[^>]*href=["'](?:\.\/)?([^"']+\.css)["'][^>]*>/gi, (match, href: string) => {
      const key = href.split('/').pop() || href;
      const found = cssMap.get(href) ?? cssMap.get(key);
      if (found != null) {
        if (key === 'styles.css') inlinedFallbackCss = true;
        return `<style>/* ${href} */\n${found}</style>`;
      }
      return match;
    });
    if (cssContent && !inlinedFallbackCss && !doc.includes('styles.css') && doc.includes('</head>')) {
      doc = doc.replace('</head>', `<style>${cssContent}</style></head>`);
    }

    // Inline local JS
    const jsMap = new Map<string, string>();
    if (jsContent) jsMap.set('app.js', jsContent);
    for (const t of openEditorTabs) {
      if (/\.(?:js|mjs)$/i.test(t.path)) {
        jsMap.set(t.path, t.content);
        const baseName = t.path.split('/').pop();
        if (baseName) jsMap.set(baseName, t.content);
      }
    }
    doc = doc.replace(/<script[^>]*src=["'](?:\.\/)?([^"']+\.m?js)["'][^>]*>\s*<\/script>/gi, (match, src: string) => {
      const found = jsMap.get(src) || jsMap.get(src.split('/').pop() || '');
      return found != null ? `<script>/* ${src} */\n${found.replace(/<\/script>/gi, '<\\/script>')}<\/script>` : match;
    });

    if (/<head[^>]*>/i.test(doc)) {
      doc = doc.replace(/<head[^>]*>/i, (m) => `${m}${bridgeScript}`);
    } else if (/<body[^>]*>/i.test(doc)) {
      doc = doc.replace(/<body[^>]*>/i, (m) => `${bridgeScript}${m}`);
    } else {
      doc = `<!doctype html><html><head>${bridgeScript}</head><body>${doc}</body></html>`;
    }
    return doc;
  }, [activeTab?.kind, activeTab?.address, projectId, openEditorTabs, htmlContent, cssContent, jsContent, reloadKey]);

  const navigateActiveTab = useCallback(
    (rawAddr: string) => {
      if (!activeTab) return;
      const target = classifyAddress(rawAddr, projectId);
      setBrowserTabs((prev) =>
        prev.map((t) => {
          if (t.id !== activeTab.id) return t;
          const nextHistory = [...t.history.slice(0, t.historyIndex + 1), target.address];
          return {
            ...t,
            kind: target.kind,
            address: target.address,
            title: target.title,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
          };
        }),
      );
      setAddressInput(target.address);
      setReloadKey((k) => k + 1);
    },
    [activeTab, projectId],
  );

  const handleHistoryStep = (delta: -1 | 1) => {
    if (!activeTab) return;
    const nextIdx = activeTab.historyIndex + delta;
    if (nextIdx < 0 || nextIdx >= activeTab.history.length) return;
    const nextAddr = activeTab.history[nextIdx];
    const target = classifyAddress(nextAddr, projectId);
    setBrowserTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, kind: target.kind, address: target.address, title: target.title, historyIndex: nextIdx }
          : t,
      ),
    );
    setAddressInput(target.address);
  };

  const handleAddTab = (kind: BrowserTabKind = 'preview') => {
    const addr = kind === 'api' ? 'api://tester' : `preview://${projectId}/index.html`;
    const tab: BrowserTab = {
      id: `bt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: kind === 'api' ? 'API Tester' : 'App Preview',
      kind,
      address: addr,
      history: [addr],
      historyIndex: 0,
    };
    setBrowserTabs((prev) => [...prev, tab]);
    setActiveBrowserTabId(tab.id);
    setAddressInput(addr);
  };

  const handleCloseBrowserTab = (id: string) => {
    setBrowserTabs((prev) => {
      if (prev.length <= 1) {
        const fresh = makePreviewTab(projectId, 'index.html');
        setActiveBrowserTabId(fresh.id);
        return [fresh];
      }
      const next = prev.filter((t) => t.id !== id);
      if (activeBrowserTabId === id) {
        setActiveBrowserTabId(next[next.length - 1].id);
      }
      return next;
    });
  };

  const loadIntoApiTester = (method: string, url: string, openAsTab = false) => {
    setIncomingApiReq({ nonce: Date.now(), method: method.toUpperCase(), url });
    if (openAsTab) {
      const existing = browserTabs.find((t) => t.kind === 'api');
      if (existing) {
        setActiveBrowserTabId(existing.id);
      } else {
        handleAddTab('api');
      }
    } else {
      setShowDevTools(true);
      setDevToolsTab('api');
    }
  };

  const handleToggleInspect = () => {
    if (activeTab?.kind !== 'preview') {
      const preview = browserTabs.find((t) => t.kind === 'preview');
      if (preview) setActiveBrowserTabId(preview.id);
    }
    const next = !inspecting;
    setInspecting(next);
    if (next) {
      setShowDevTools(true);
      setDevToolsTab('elements');
      postToFrame({ __glyder_getDom: true });
    }
    postToFrame({ __glyder_inspect: next });
  };

  const handleEvalCode = (code: string) => {
    const inputEntry: ConsoleEntry = {
      id: `${Date.now()}-in-${Math.random().toString(36).slice(2, 6)}`,
      level: 'input',
      text: code,
      timestamp: new Date().toLocaleTimeString(),
    };
    setConsoleEntries((prev) => [...prev, inputEntry].slice(-200));
    postToFrame({ __glyder_eval: true, id: inputEntry.id, code });
  };

  const startResizeDevTools = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = devToolsHeight;
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(150, Math.min(Math.round(window.innerHeight * 0.72), startH + (startY - ev.clientY)));
      setDevToolsHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const frameStyle = useMemo(() => {
    if (viewport === 'desktop') return { width: '100%', height: '100%' };
    if (viewport === 'tablet') {
      return rotated ? { width: '1024px', maxWidth: '100%', height: '768px' } : { width: '768px', maxWidth: '100%', height: '100%' };
    }
    return rotated ? { width: '812px', maxWidth: '100%', height: '390px' } : { width: '390px', maxWidth: '100%', height: '100%' };
  }, [viewport, rotated]);

  const viewportLabel =
    viewport === 'desktop' ? '100%' : viewport === 'tablet' ? (rotated ? '1024×768' : '768px') : rotated ? '812×390' : '390px';

  const errorCount = consoleEntries.filter((l) => l.level === 'error').length;

  const logApiRequest = useCallback(
    (entry: {
      method: string;
      url: string;
      status: number;
      statusText: string;
      durationMs: number;
      sizeBytes: number;
      bodyPreview: string;
    }) => {
      setNetworkEntries((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ...entry,
          timestamp: new Date().toLocaleTimeString(),
          source: 'tester' as const,
        },
        ...prev,
      ].slice(0, 80));
    },
    [],
  );

  return (
    <div className={`h-full flex flex-col bg-[#edf3f0] dark:bg-[#09110f] ${isFullscreen ? 'w-screen h-screen' : ''}`}>
      {/* Browser Tab Strip */}
      <div className="h-9 px-2 flex items-center gap-1 bg-[#e1eae6] dark:bg-[#0f1b18] border-b border-[#d5e1dc] dark:border-[#213832] shrink-0 overflow-x-auto">
        {isFullscreen && (
          <div className="flex items-center gap-1.5 pr-2 mr-1 border-r border-[#c8d8d1] dark:border-[#213832] shrink-0">
            <Globe className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#2dd4bf]" />
            <span className="text-xs font-semibold text-[#0f1f1b] dark:text-white">Glyder Browser</span>
          </div>
        )}
        <div className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto">
          {browserTabs.map((t) => {
            const active = t.id === activeTab?.id;
            return (
              <div
                key={t.id}
                onClick={() => setActiveBrowserTabId(t.id)}
                className={`group flex items-center gap-1.5 pl-2.5 pr-1.5 h-7 rounded-t-md text-xs max-w-[180px] shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-white font-medium border-x border-t border-[#d5e1dc] dark:border-[#213832]'
                    : 'text-[#4e635d] dark:text-[#8aa39c] hover:bg-white/50 dark:hover:bg-[#162622]'
                }`}
              >
                {t.kind === 'api' ? (
                  <Webhook className="w-3 h-3 text-[#0f766e] dark:text-[#2dd4bf] shrink-0" />
                ) : t.kind === 'preview' ? (
                  <Code2 className="w-3 h-3 text-[#0f766e] dark:text-[#2dd4bf] shrink-0" />
                ) : (
                  <Globe className="w-3 h-3 text-[#0f766e] dark:text-[#2dd4bf] shrink-0" />
                )}
                <span className="truncate">{t.title}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCloseBrowserTab(t.id);
                  }}
                  aria-label={`Close ${t.title}`}
                  className="p-0.5 rounded hover:bg-[#d5e1dc]/60 dark:hover:bg-[#213832] opacity-70 group-hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => handleAddTab('preview')}
            title="New preview tab"
            className="p-1 rounded hover:bg-white/60 dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleAddTab('api')}
            title="New Postman-style API Tester tab"
            className="inline-flex items-center gap-1 px-2 h-6 rounded text-[11px] font-medium bg-[#0f766e]/10 text-[#0f766e] dark:text-[#2dd4bf] hover:bg-[#0f766e]/20 cursor-pointer shrink-0"
          >
            <Webhook className="w-3 h-3" />
            API
          </button>
        </div>

        {onToggleFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Full-Screen Browser (Esc)' : 'Expand Browser to Full Screen'}
            className={`inline-flex items-center gap-1.5 px-2.5 h-6 rounded text-[11px] font-medium cursor-pointer shrink-0 transition-colors ${
              isFullscreen
                ? 'bg-[#0f766e] text-white hover:bg-[#0d625b]'
                : 'text-[#0f1f1b] dark:text-[#e6f2ef] hover:bg-white/70 dark:hover:bg-[#162622]'
            }`}
          >
            {isFullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            <span>{isFullscreen ? 'Back to IDE' : 'Full Screen'}</span>
          </button>
        )}
      </div>

      {/* Navigation & Address Bar */}
      <div className="h-10 px-2 flex items-center gap-1.5 bg-white dark:bg-[#101c19] border-b border-[#d5e1dc] dark:border-[#213832] shrink-0">
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => handleHistoryStep(-1)}
            disabled={!activeTab || activeTab.historyIndex <= 0}
            title="Back"
            className="p-1.5 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] disabled:opacity-35 text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleHistoryStep(1)}
            disabled={!activeTab || activeTab.historyIndex >= activeTab.history.length - 1}
            title="Forward"
            className="p-1.5 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] disabled:opacity-35 text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            title="Reload page"
            className="p-1.5 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => navigateActiveTab(`preview://${projectId}/index.html`)}
            title="Home (index.html)"
            className="p-1.5 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateActiveTab(addressInput);
          }}
          className="flex-1 min-w-0 flex items-center gap-1.5 px-2.5 h-7 rounded-full border border-[#d5e1dc] dark:border-[#213832] bg-[#f4f8f6] dark:bg-[#0b1412] focus-within:border-[#14b8a6]"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#2dd4bf] shrink-0" />
          <input
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            placeholder="Enter preview://, api://tester, localhost:5173, or https://..."
            className="flex-1 min-w-0 bg-transparent text-[11px] font-mono text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none"
          />
        </form>

        {/* Viewport & DevTools Actions */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setViewport('desktop')}
            title="Desktop viewport"
            className={`p-1.5 rounded cursor-pointer ${
              viewport === 'desktop' ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]' : 'text-[#4e635d] dark:text-[#8aa39c]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewport('tablet')}
            title="Tablet viewport"
            className={`p-1.5 rounded cursor-pointer ${
              viewport === 'tablet' ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]' : 'text-[#4e635d] dark:text-[#8aa39c]'
            }`}
          >
            <Tablet className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewport('mobile')}
            title="Mobile viewport"
            className={`p-1.5 rounded cursor-pointer ${
              viewport === 'mobile' ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]' : 'text-[#4e635d] dark:text-[#8aa39c]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
          </button>
          {viewport !== 'desktop' && (
            <button
              type="button"
              onClick={() => setRotated((r) => !r)}
              title={`Rotate (${viewportLabel})`}
              className="p-1.5 rounded text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#ebf2ef] dark:hover:bg-[#162622] cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          )}
          <span className="hidden xl:inline text-[10px] font-mono text-[#4e635d] dark:text-[#8aa39c] px-1 tabular-nums">
            {viewportLabel}
          </span>

          <button
            type="button"
            onClick={handleToggleInspect}
            title="Inspect element on page (hover & click in preview)"
            className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer flex items-center gap-1 ${
              inspecting
                ? 'bg-[#0f766e] text-white'
                : 'text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#ebf2ef] dark:hover:bg-[#162622]'
            }`}
          >
            <MousePointerClick className="w-3 h-3" />
            <span className="hidden lg:inline">Inspect</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const name = (activeTab?.title || 'index.html').replace(/\.html?$/i, '') + '.html';
              triggerBlobDownload(new Blob([bundledDoc], { type: 'text/html;charset=utf-8' }), name);
            }}
            title="Export self-contained HTML snapshot"
            className="hidden sm:flex p-1.5 rounded text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#ebf2ef] dark:hover:bg-[#162622] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowDevTools((v) => !v)}
            title="Toggle Chrome-style DevTools (F12 or Ctrl+Shift+I)"
            className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer flex items-center gap-1 ${
              showDevTools
                ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                : 'text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#ebf2ef] dark:hover:bg-[#162622]'
            }`}
          >
            <Terminal className="w-3 h-3" />
            <span className="hidden sm:inline">DevTools</span>
            {errorCount > 0 && (
              <span className="px-1 rounded bg-red-500/20 text-red-600 dark:text-red-400 text-[10px] font-mono">
                {errorCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Bookmarks Bar */}
      <div className="h-7 px-2 flex items-center gap-1.5 bg-[#f4f8f6] dark:bg-[#0d1714] border-b border-[#d5e1dc] dark:border-[#213832] shrink-0 overflow-x-auto">
        {QUICK_URLS.map((bm) => (
          <button
            key={bm.label}
            type="button"
            onClick={() => navigateActiveTab(bm.addr(projectId))}
            className="px-2 py-0.5 text-[10px] font-medium rounded text-[#4e635d] dark:text-[#8aa39c] hover:bg-white dark:hover:bg-[#162622] hover:text-[#0f1f1b] dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            {bm.label}
          </button>
        ))}
        <span className="ml-auto text-[10px] font-mono text-[#4e635d] dark:text-[#8aa39c] whitespace-nowrap shrink-0">
          {networkEntries.length} req · {consoleEntries.length} logs
        </span>
      </div>

      {/* Main Viewport Area */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div
          className={`flex-1 min-h-0 overflow-auto flex justify-center items-stretch p-2 ${
            showDevTools && devToolsMaximized && activeTab?.kind !== 'api' ? 'hidden' : ''
          }`}
        >
          {activeTab?.kind === 'api' ? (
            <div className="w-full h-full rounded-lg border border-[#d5e1dc] dark:border-[#213832] overflow-hidden shadow-sm">
              <PostmanApiTester
                compact={false}
                incomingRequest={incomingApiReq}
                onRequestLogged={logApiRequest}
              />
            </div>
          ) : activeTab?.kind === 'url' ? (
            <div
              className="h-full flex flex-col rounded-lg border border-[#d5e1dc] dark:border-[#213832] overflow-hidden bg-white shadow-sm"
              style={frameStyle}
            >
              <div className="px-2.5 py-1 bg-[#f4f8f6] dark:bg-[#101c19] border-b border-[#d5e1dc] dark:border-[#213832] flex items-center justify-between gap-2 text-[10px] text-[#4e635d] dark:text-[#8aa39c]">
                <span className="truncate">
                  Viewing {activeTab.address} (sites that block iframes can be inspected in API Tester)
                </span>
                <button
                  type="button"
                  onClick={() => loadIntoApiTester('GET', activeTab.address, true)}
                  className="px-2 py-0.5 rounded bg-[#0f766e]/10 text-[#0f766e] dark:text-[#2dd4bf] hover:bg-[#0f766e]/20 font-medium cursor-pointer shrink-0"
                >
                  Test URL as API
                </button>
              </div>
              <iframe
                key={`${activeTab.id}-${activeTab.address}-${reloadKey}`}
                title={`Glyder Browser - ${activeTab.title}`}
                src={activeTab.address}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                className="flex-1 w-full bg-white border-0"
              />
            </div>
          ) : (
            <iframe
              ref={iframeRef}
              key={`${projectId}-${activeTab?.id}-${reloadKey}`}
              title="Glyder Browser App Preview"
              srcDoc={bundledDoc}
              sandbox="allow-scripts allow-forms allow-modals allow-popups"
              style={frameStyle}
              className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white shadow-sm"
            />
          )}
        </div>

        {/* Chrome-style DevTools Suite (Elements / Console REPL / Network / Application / Postman API Tester) */}
        {showDevTools && activeTab?.kind !== 'api' && (
          <ChromeDevToolsDrawer
            activeTab={devToolsTab}
            onChangeTab={setDevToolsTab}
            height={devToolsHeight}
            maximized={devToolsMaximized}
            onToggleMaximize={() => setDevToolsMaximized((v) => !v)}
            onStartResize={startResizeDevTools}
            onClose={() => {
              setShowDevTools(false);
              setDevToolsMaximized(false);
              setInspecting(false);
              postToFrame({ __glyder_inspect: false });
            }}
            inspecting={inspecting}
            onToggleInspect={handleToggleInspect}
            consoleEntries={consoleEntries}
            knownVars={consoleVars}
            onEvalCode={handleEvalCode}
            onClearConsole={() => setConsoleEntries([])}
            preserveLog={preserveLog}
            onTogglePreserveLog={() => setPreserveLog((v) => !v)}
            onJumpToFile={onJumpToFile}
            domTree={domTree}
            selectedElement={selectedElement}
            onRefreshDom={() => postToFrame({ __glyder_getDom: true })}
            onSelectDomSelector={(selector, highlight, scroll) =>
              postToFrame({ __glyder_selectElement: true, selector, highlight, scroll })
            }
            onEditElement={(selector, patch) =>
              postToFrame({ __glyder_editElement: true, selector, ...patch })
            }
            networkEntries={networkEntries}
            onClearNetwork={() => setNetworkEntries([])}
            onReplayInApi={(method, url) => loadIntoApiTester(method, url, false)}
            storage={storage}
            onRefreshStorage={() => postToFrame({ __glyder_getStorage: true })}
            onSetStorage={(area, key, value) => postToFrame({ __glyder_setStorage: true, area, key, value })}
            onDelStorage={(area, key) => postToFrame({ __glyder_delStorage: true, area, key })}
            onClearStorage={(area) => postToFrame({ __glyder_clearStorage: true, area })}
            apiTesterNode={
              <PostmanApiTester
                compact
                incomingRequest={incomingApiReq}
                onRequestLogged={logApiRequest}
              />
            }
          />
        )}
      </div>
    </div>
  );
}
