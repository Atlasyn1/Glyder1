import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Code2,
  Copy,
  Download,
  Globe,
  Home,
  Maximize2,
  Minimize2,
  Monitor,
  Network,
  Plus,
  RefreshCw,
  RotateCw,
  Send,
  ShieldCheck,
  Smartphone,
  Tablet,
  Terminal,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { localEngine } from '../lib/localEngine';
import { triggerBlobDownload } from '../lib/zip';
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
type DevToolsTab = 'console' | 'network' | 'api';
type ViewportMode = 'desktop' | 'tablet' | 'mobile';

interface BrowserTab {
  id: string;
  title: string;
  kind: BrowserTabKind;
  address: string;
  history: string[];
  historyIndex: number;
}

interface NetworkEntry {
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

interface HeaderRow {
  key: string;
  value: string;
}

interface ApiResponseState {
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  headers: Record<string, string>;
  body: string;
}

const API_PRESETS = [
  { label: 'JSONPlaceholder', method: 'GET', url: 'https://jsonplaceholder.typicode.com/posts/1' },
  { label: 'GitHub Repo', method: 'GET', url: 'https://api.github.com/repos/nodejs/node' },
  { label: 'HTTPBin POST', method: 'POST', url: 'https://httpbin.org/post' },
  { label: 'Users List', method: 'GET', url: 'https://jsonplaceholder.typicode.com/users' },
];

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
  // Treat as project HTML file path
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
  const [browserTabs, setBrowserTabs] = useState<BrowserTab[]>(() => [makePreviewTab(projectId, activePreviewPath || 'index.html')]);
  const [activeBrowserTabId, setActiveBrowserTabId] = useState<string>(() => browserTabs[0]?.id || '');
  const [addressInput, setAddressInput] = useState<string>(`preview://${projectId}/${activePreviewPath || 'index.html'}`);
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [rotated, setRotated] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // DevTools drawer state
  const [showDevTools, setShowDevTools] = useState<boolean>(isFullscreen);
  const [devToolsTab, setDevToolsTab] = useState<DevToolsTab>('console');
  const [devToolsHeight, setDevToolsHeight] = useState<number>(220);

  // Logs & Network capture
  const [consoleLogs, setConsoleLogs] = useState<BrowserLog[]>([]);
  const [consoleFilter, setConsoleFilter] = useState<'all' | 'error' | 'warn' | 'log'>('all');
  const [networkEntries, setNetworkEntries] = useState<NetworkEntry[]>([]);
  const [selectedNetworkId, setSelectedNetworkId] = useState<string | null>(null);

  // Integrated API Tester state
  const [apiMethod, setApiMethod] = useState<string>('GET');
  const [apiUrl, setApiUrl] = useState<string>(API_PRESETS[0].url);
  const [apiHeaders, setApiHeaders] = useState<HeaderRow[]>([{ key: 'Accept', value: 'application/json' }]);
  const [apiBody, setApiBody] = useState<string>('{\n  "title": "Glyder Browser API Check",\n  "completed": true\n}');
  const [apiReqTab, setApiReqTab] = useState<'headers' | 'body'>('headers');
  const [apiResTab, setApiResTab] = useState<'body' | 'headers'>('body');
  const [apiLoading, setApiLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [apiResponse, setApiResponse] = useState<ApiResponseState | null>(null);
  const [copiedRes, setCopiedRes] = useState(false);

  const prevProjectRef = useRef(projectId);
  const activeTab = useMemo(
    () => browserTabs.find((t) => t.id === activeBrowserTabId) || browserTabs[0],
    [browserTabs, activeBrowserTabId],
  );

  // Reset default preview tab when switching projects
  useEffect(() => {
    if (prevProjectRef.current === projectId) return;
    prevProjectRef.current = projectId;
    const fresh = makePreviewTab(projectId, 'index.html');
    setBrowserTabs([fresh]);
    setActiveBrowserTabId(fresh.id);
    setAddressInput(fresh.address);
    setConsoleLogs([]);
    setNetworkEntries([]);
  }, [projectId]);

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
            t.address === targetAddr
              ? t.history
              : [...t.history.slice(0, t.historyIndex + 1), targetAddr];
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

  // Open DevTools automatically when entering fullscreen if helpful? Only keep user preference
  useEffect(() => {
    if (isFullscreen) {
      setShowDevTools(true);
    }
  }, [isFullscreen]);

  // Listen to Console & Network postMessage bridge from preview iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.__chordcode !== true) return;

      if (data.type === 'network') {
        const entry: NetworkEntry = {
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

      const level = (['log', 'info', 'warn', 'error'].includes(data.level)
        ? data.level
        : 'log') as BrowserLog['level'];
      const text = String(data.text || '');
      const locMatch = /([a-zA-Z0-9_./-]+\.(?:js|ts|jsx|tsx|html|css)):(\d+)/.exec(text);
      const logEntry: BrowserLog = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        level,
        text,
        timestamp: new Date().toLocaleTimeString(),
        file: locMatch ? locMatch[1] : undefined,
        line: locMatch ? Number(locMatch[2]) : undefined,
      };
      setConsoleLogs((prev) => [logEntry, ...prev].slice(0, 120));
      onLog(logEntry);
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onLog]);

  // Build smart self-contained HTML document from open tabs + project preview files
  const bundledDoc = useMemo(() => {
    const requestedFile = activeTab?.kind === 'preview'
      ? activeTab.address.replace(`preview://${projectId}/`, '') || 'index.html'
      : 'index.html';

    const openHtmlTab =
      openEditorTabs.find((t) => t.path === requestedFile) ||
      openEditorTabs.find((t) => /\.html?$/i.test(t.path));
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

    if (!rawHtml) {
      return `<!doctype html><html><body style="font-family:system-ui,-apple-system,sans-serif;padding:32px;background:#0b1412;color:#8aa39c;margin:0;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;min-height:100vh;box-sizing:border-box"><div style="max-width:460px"><h2 style="color:#e6f2ef;margin:0 0 8px;font-size:20px">Glyder Browser Ready</h2><p style="margin:0 0 14px;font-size:13px;line-height:1.5">No <code style="color:#2dd4bf">index.html</code> file found in this project yet. Add an HTML file to preview it live here, or type any URL or <code style="color:#2dd4bf">api://tester</code> in the address bar.</p></div></body></html>`;
    }

    const bridgeScript = `<script>
      (function () {
        function send(payload) {
          try { window.parent.postMessage(Object.assign({ __chordcode: true }, payload), '*'); } catch (e) {}
        }
        ['log', 'info', 'warn', 'error'].forEach(function (lvl) {
          var orig = console[lvl];
          console[lvl] = function () {
            var text = Array.prototype.slice.call(arguments).map(function (a) {
              try { return typeof a === 'object' ? JSON.stringify(a) : String(a); } catch (e) { return String(a); }
            }).join(' ');
            send({ type: 'console', level: lvl, text: text });
            if (orig) orig.apply(console, arguments);
          };
        });
        window.addEventListener('error', function (e) {
          send({ type: 'console', level: 'error', text: (e.message || 'Script error') + (e.lineno ? ' (' + (e.filename || 'app.js') + ':' + e.lineno + ')' : '') });
        });
        window.addEventListener('unhandledrejection', function (e) {
          var reason = e.reason ? (e.reason.message || String(e.reason)) : 'Unhandled promise rejection';
          send({ type: 'console', level: 'error', text: 'Unhandled Rejection: ' + reason });
        });
        if (window.fetch) {
          var origFetch = window.fetch.bind(window);
          window.fetch = function (input, init) {
            var start = performance.now();
            var url = typeof input === 'string' ? input : (input && input.url) || '';
            var method = (init && init.method) || (input && input.method) || 'GET';
            return origFetch(input, init).then(function (resp) {
              var dur = performance.now() - start;
              try {
                resp.clone().text().then(function (txt) {
                  send({ type: 'network', method: method, url: url, status: resp.status, statusText: resp.statusText, durationMs: dur, sizeBytes: txt.length, bodyPreview: txt.slice(0, 4000) });
                }).catch(function () {
                  send({ type: 'network', method: method, url: url, status: resp.status, statusText: resp.statusText, durationMs: dur, sizeBytes: 0, bodyPreview: '' });
                });
              } catch (e) {}
              return resp;
            }).catch(function (err) {
              send({ type: 'network', method: method, url: url, status: 0, statusText: String(err && err.message || 'Network Error'), durationMs: performance.now() - start, sizeBytes: 0, bodyPreview: String(err && err.message || err) });
              throw err;
            });
          };
        }
        if (window.XMLHttpRequest) {
          var origOpen = XMLHttpRequest.prototype.open;
          var origSend = XMLHttpRequest.prototype.send;
          XMLHttpRequest.prototype.open = function (method, url) {
            this.__gm = method || 'GET';
            this.__gu = String(url || '');
            return origOpen.apply(this, arguments);
          };
          XMLHttpRequest.prototype.send = function () {
            var self = this;
            var start = performance.now();
            this.addEventListener('loadend', function () {
              var txt = '';
              try { txt = typeof self.responseText === 'string' ? self.responseText : ''; } catch (e) {}
              send({ type: 'network', method: self.__gm || 'GET', url: self.__gu || '', status: self.status, statusText: self.statusText || '', durationMs: performance.now() - start, sizeBytes: txt.length, bodyPreview: txt.slice(0, 4000) });
            });
            return origSend.apply(this, arguments);
          };
        }
      })();
    </script>`;

    let doc = rawHtml;

    // Inline local CSS references from open tabs or fallback preview cssContent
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

    // Inline local JS references from open tabs or fallback preview jsContent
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

    // Inject bridge script cleanly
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

  const handleSendApi = useCallback(
    async (overrideMethod?: string, overrideUrl?: string) => {
      const m = (overrideMethod || apiMethod).toUpperCase();
      const u = (overrideUrl || apiUrl).trim();
      if (!u) return;
      setApiLoading(true);
      setApiError('');
      const headerMap: Record<string, string> = {};
      for (const row of apiHeaders) {
        if (row.key.trim()) headerMap[row.key.trim()] = row.value;
      }
      if (!['GET', 'HEAD'].includes(m) && !Object.keys(headerMap).some((k) => k.toLowerCase() === 'content-type')) {
        headerMap['Content-Type'] = 'application/json';
      }
      const payload = {
        url: u,
        method: m,
        headers: headerMap,
        body: ['GET', 'HEAD'].includes(m) ? undefined : apiBody,
      };
      try {
        let res: ApiResponseState;
        try {
          res = await api.proxyRequest(payload);
        } catch {
          // Direct browser fetch fallback if server proxy returns 502 or is unavailable
          res = await localEngine.proxyRequest(payload);
        }
        setApiResponse(res);
        setNetworkEntries((prev) => [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            method: m,
            url: u,
            status: res.status,
            statusText: res.statusText,
            durationMs: Math.round(res.durationMs),
            sizeBytes: res.sizeBytes,
            bodyPreview: res.body.slice(0, 8000),
            timestamp: new Date().toLocaleTimeString(),
            source: 'tester' as const,
          },
          ...prev,
        ].slice(0, 80));
      } catch (err) {
        setApiError(err instanceof Error ? err.message : 'Request failed (CORS or network error).');
      } finally {
        setApiLoading(false);
      }
    },
    [apiBody, apiHeaders, apiMethod, apiUrl],
  );

  const loadIntoApiTester = (method: string, url: string, openAsTab = false) => {
    setApiMethod(method.toUpperCase());
    setApiUrl(url);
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

  const formattedApiBody = useMemo(() => {
    if (!apiResponse) return '';
    try {
      return JSON.stringify(JSON.parse(apiResponse.body), null, 2);
    } catch {
      return apiResponse.body;
    }
  }, [apiResponse]);

  const filteredLogs = useMemo(() => {
    if (consoleFilter === 'all') return consoleLogs;
    return consoleLogs.filter((l) => l.level === consoleFilter);
  }, [consoleFilter, consoleLogs]);

  const selectedNetwork = useMemo(
    () => networkEntries.find((n) => n.id === selectedNetworkId) || null,
    [networkEntries, selectedNetworkId],
  );

  const startResizeDevTools = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = devToolsHeight;
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(130, Math.min(Math.round(window.innerHeight * 0.65), startH + (startY - ev.clientY)));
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

  const errorCount = consoleLogs.filter((l) => l.level === 'error').length;

  const renderApiTester = (compact: boolean) => (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendApi();
        }}
        className="p-2 flex items-center gap-1.5 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0"
      >
        <select
          value={apiMethod}
          onChange={(e) => setApiMethod(e.target.value)}
          className="px-2 py-1.5 text-[11px] font-mono font-semibold rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
        >
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <input
          value={apiUrl}
          onChange={(e) => setApiUrl(e.target.value)}
          placeholder="https://api.example.com/endpoint"
          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
        />
        <button
          type="submit"
          disabled={apiLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] disabled:opacity-60 text-white cursor-pointer shrink-0"
        >
          <Send className="w-3 h-3" />
          {apiLoading ? 'Sending...' : 'Send'}
        </button>
      </form>

      <div className="px-2 py-1.5 flex items-center gap-1.5 overflow-x-auto border-b border-[#d5e1dc] dark:border-[#213832] bg-white/70 dark:bg-[#101c19]/70 shrink-0">
        <span className="text-[10px] text-[#4e635d] dark:text-[#8aa39c] shrink-0">Presets:</span>
        {API_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setApiMethod(p.method);
              setApiUrl(p.url);
              void handleSendApi(p.method, p.url);
            }}
            className="px-2 py-0.5 text-[10px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="text-[#0f766e] dark:text-[#2dd4bf] mr-1">{p.method}</span>
            {p.label}
          </button>
        ))}
      </div>

      <div className={`flex-1 min-h-0 grid ${compact ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1 lg:grid-cols-2'} divide-y md:divide-y-0 md:divide-x divide-[#d5e1dc] dark:divide-[#213832] overflow-hidden`}>
        {/* Request config */}
        <div className="flex flex-col min-h-0 overflow-hidden bg-white dark:bg-[#101c19]">
          <div className="px-2.5 h-8 flex items-center gap-2 border-b border-[#d5e1dc] dark:border-[#213832] shrink-0">
            <button
              type="button"
              onClick={() => setApiReqTab('headers')}
              className={`text-[11px] px-2 py-0.5 rounded cursor-pointer ${
                apiReqTab === 'headers'
                  ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-white font-medium'
                  : 'text-[#4e635d] dark:text-[#8aa39c]'
              }`}
            >
              Headers ({apiHeaders.filter((h) => h.key.trim()).length})
            </button>
            <button
              type="button"
              onClick={() => setApiReqTab('body')}
              className={`text-[11px] px-2 py-0.5 rounded cursor-pointer ${
                apiReqTab === 'body'
                  ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-white font-medium'
                  : 'text-[#4e635d] dark:text-[#8aa39c]'
              }`}
            >
              Body
            </button>
          </div>
          <div className="flex-1 overflow-auto p-2.5">
            {apiReqTab === 'headers' ? (
              <div className="space-y-1.5">
                {apiHeaders.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      value={row.key}
                      onChange={(e) =>
                        setApiHeaders((prev) => prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r)))
                      }
                      placeholder="Header name"
                      className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
                    />
                    <input
                      value={row.value}
                      onChange={(e) =>
                        setApiHeaders((prev) => prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)))
                      }
                      placeholder="Value"
                      className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
                    />
                    <button
                      type="button"
                      onClick={() => setApiHeaders((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-[#4e635d] hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setApiHeaders((prev) => [...prev, { key: '', value: '' }])}
                  className="inline-flex items-center gap-1 text-[11px] text-[#0f766e] dark:text-[#2dd4bf] hover:underline cursor-pointer pt-1"
                >
                  <Plus className="w-3 h-3" />
                  Add header
                </button>
              </div>
            ) : (
              <textarea
                value={apiBody}
                onChange={(e) => setApiBody(e.target.value)}
                spellCheck={false}
                placeholder='{"key": "value"}'
                className="w-full h-full min-h-[110px] p-2 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] resize-none focus:outline-none focus:border-[#14b8a6]"
              />
            )}
          </div>
        </div>

        {/* Response viewer */}
        <div className="flex flex-col min-h-0 overflow-hidden bg-[#f7faf8] dark:bg-[#0b1412]">
          <div className="px-2.5 h-8 flex items-center justify-between gap-2 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setApiResTab('body')}
                className={`text-[11px] px-2 py-0.5 rounded cursor-pointer ${
                  apiResTab === 'body'
                    ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-white font-medium'
                    : 'text-[#4e635d] dark:text-[#8aa39c]'
                }`}
              >
                Response
              </button>
              <button
                type="button"
                onClick={() => setApiResTab('headers')}
                className={`text-[11px] px-2 py-0.5 rounded cursor-pointer ${
                  apiResTab === 'headers'
                    ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-white font-medium'
                    : 'text-[#4e635d] dark:text-[#8aa39c]'
                }`}
              >
                Headers
              </button>
            </div>
            <div className="flex items-center gap-2 text-[10px] font-mono">
              {apiResponse && (
                <>
                  <span className={`px-1.5 py-0.5 rounded font-semibold ${statusTone(apiResponse.status)}`}>
                    {apiResponse.status} {apiResponse.statusText}
                  </span>
                  <span className="text-[#4e635d] dark:text-[#8aa39c] tabular-nums">{Math.round(apiResponse.durationMs)}ms</span>
                  <span className="text-[#4e635d] dark:text-[#8aa39c] tabular-nums">{formatBytes(apiResponse.sizeBytes)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(formattedApiBody);
                      setCopiedRes(true);
                      window.setTimeout(() => setCopiedRes(false), 1500);
                    }}
                    title="Copy response"
                    className="p-0.5 text-[#4e635d] hover:text-[#0f766e] cursor-pointer"
                  >
                    {copiedRes ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="flex-1 overflow-auto p-2.5">
            {apiError ? (
              <p className="text-xs font-mono text-red-600 dark:text-red-400">{apiError}</p>
            ) : !apiResponse ? (
              <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
                Click <strong>Send</strong> or pick a preset above to test any HTTP API right inside Glyder Browser.
              </p>
            ) : apiResTab === 'body' ? (
              <pre className="text-[11px] font-mono text-[#0f1f1b] dark:text-[#d6ece6] whitespace-pre-wrap break-all">
                {formattedApiBody}
              </pre>
            ) : (
              <div className="space-y-1 text-[11px] font-mono">
                {Object.entries(apiResponse.headers).map(([k, v]) => (
                  <div key={k} className="grid grid-cols-12 gap-2 border-b border-[#d5e1dc]/50 dark:border-[#213832]/50 pb-1">
                    <span className="col-span-4 text-[#0f766e] dark:text-[#2dd4bf] truncate">{k}</span>
                    <span className="col-span-8 text-[#374151] dark:text-[#c8ddd7] break-all">{v}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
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
            title="New API Tester tab"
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

        {/* Viewport & Actions */}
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
            title="Toggle Browser DevTools (Console / Network / API Tester)"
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
          {networkEntries.length} req · {consoleLogs.length} logs
        </span>
      </div>

      {/* Main Viewport Area */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="flex-1 min-h-0 overflow-auto flex justify-center items-stretch p-2">
          {activeTab?.kind === 'api' ? (
            <div className="w-full h-full rounded-lg border border-[#d5e1dc] dark:border-[#213832] overflow-hidden shadow-sm">
              {renderApiTester(false)}
            </div>
          ) : activeTab?.kind === 'url' ? (
            <div className="h-full flex flex-col rounded-lg border border-[#d5e1dc] dark:border-[#213832] overflow-hidden bg-white shadow-sm" style={frameStyle}>
              <div className="px-2.5 py-1 bg-[#f4f8f6] dark:bg-[#101c19] border-b border-[#d5e1dc] dark:border-[#213832] flex items-center justify-between gap-2 text-[10px] text-[#4e635d] dark:text-[#8aa39c]">
                <span className="truncate">Viewing {activeTab.address} (sites that block iframes can be inspected in API Tester)</span>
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
              key={`${projectId}-${activeTab?.id}-${reloadKey}`}
              title="Glyder Browser App Preview"
              srcDoc={bundledDoc}
              sandbox="allow-scripts allow-forms allow-modals allow-popups"
              style={frameStyle}
              className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white shadow-sm"
            />
          )}
        </div>

        {/* Toggleable Browser DevTools Drawer (Console / Network / API Tester) */}
        {showDevTools && activeTab?.kind !== 'api' && (
          <>
            <div
              onPointerDown={startResizeDevTools}
              title="Drag to resize DevTools"
              className="h-1 bg-[#d5e1dc]/60 dark:bg-[#213832] hover:bg-[#14b8a6] cursor-row-resize shrink-0"
            />
            <div style={{ height: devToolsHeight }} className="shrink-0 flex flex-col bg-white dark:bg-[#101c19] border-t border-[#d5e1dc] dark:border-[#213832] overflow-hidden">
              <div className="h-8 px-2 flex items-center justify-between gap-2 border-b border-[#d5e1dc] dark:border-[#213832] shrink-0">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDevToolsTab('console')}
                    className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded cursor-pointer ${
                      devToolsTab === 'console'
                        ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-white font-medium'
                        : 'text-[#4e635d] dark:text-[#8aa39c]'
                    }`}
                  >
                    <Terminal className="w-3 h-3" />
                    Console ({consoleLogs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDevToolsTab('network')}
                    className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded cursor-pointer ${
                      devToolsTab === 'network'
                        ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-white font-medium'
                        : 'text-[#4e635d] dark:text-[#8aa39c]'
                    }`}
                  >
                    <Network className="w-3 h-3" />
                    Network ({networkEntries.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDevToolsTab('api')}
                    className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded cursor-pointer ${
                      devToolsTab === 'api'
                        ? 'bg-[#ebf2ef] dark:bg-[#162622] text-[#0f1f1b] dark:text-white font-medium'
                        : 'text-[#4e635d] dark:text-[#8aa39c]'
                    }`}
                  >
                    <Webhook className="w-3 h-3" />
                    API Tester
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  {devToolsTab === 'console' && (
                    <>
                      {(['all', 'error', 'warn', 'log'] as const).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setConsoleFilter(lvl)}
                          className={`px-1.5 py-0.5 text-[10px] rounded capitalize cursor-pointer ${
                            consoleFilter === lvl
                              ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf] font-medium'
                              : 'text-[#4e635d] dark:text-[#8aa39c]'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setConsoleLogs([])}
                        title="Clear console"
                        className="p-1 text-[#4e635d] hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                  {devToolsTab === 'network' && (
                    <button
                      type="button"
                      onClick={() => {
                        setNetworkEntries([]);
                        setSelectedNetworkId(null);
                      }}
                      title="Clear network log"
                      className="p-1 text-[#4e635d] hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowDevTools(false)}
                    title="Close DevTools"
                    className="p-1 text-[#4e635d] hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-hidden">
                {devToolsTab === 'console' && (
                  <div className="h-full overflow-y-auto p-2 space-y-1 font-mono text-[11px]">
                    {filteredLogs.length === 0 ? (
                      <p className="text-[#4e635d] dark:text-[#8aa39c] px-1">
                        No console messages captured yet. Run your app or use console.log().
                      </p>
                    ) : (
                      filteredLogs.map((l) => (
                        <div
                          key={l.id}
                          className={`px-2 py-1 rounded flex items-start justify-between gap-2 ${
                            l.level === 'error'
                              ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                              : l.level === 'warn'
                              ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                              : 'text-[#0f1f1b] dark:text-[#d6ece6] border-b border-[#d5e1dc]/40 dark:border-[#213832]/40'
                          }`}
                        >
                          <span className="break-all">{l.text}</span>
                          <div className="flex items-center gap-2 shrink-0 text-[10px] opacity-75">
                            {l.file && (
                              <button
                                type="button"
                                onClick={() => onJumpToFile(l.file!, l.line)}
                                className="underline hover:opacity-100 cursor-pointer"
                              >
                                {l.file}{l.line ? `:${l.line}` : ''}
                              </button>
                            )}
                            <span>{l.timestamp}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {devToolsTab === 'network' && (
                  <div className="h-full grid grid-cols-1 md:grid-cols-12 min-h-0 divide-y md:divide-y-0 md:divide-x divide-[#d5e1dc] dark:divide-[#213832]">
                    <div className="md:col-span-6 overflow-y-auto p-1.5 space-y-0.5 font-mono text-[11px]">
                      {networkEntries.length === 0 ? (
                        <p className="p-2 text-[#4e635d] dark:text-[#8aa39c]">
                          All fetch() &amp; XMLHttpRequest calls from your app and API Tester appear here live.
                        </p>
                      ) : (
                        networkEntries.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => setSelectedNetworkId(n.id)}
                            className={`w-full text-left px-2 py-1.5 rounded flex items-center justify-between gap-2 cursor-pointer ${
                              selectedNetworkId === n.id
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
                    <div className="md:col-span-6 overflow-y-auto p-2 bg-[#f7faf8] dark:bg-[#0b1412]">
                      {selectedNetwork ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-mono text-[#0f1f1b] dark:text-white truncate">
                              {selectedNetwork.method} {selectedNetwork.url}
                            </p>
                            <button
                              type="button"
                              onClick={() => loadIntoApiTester(selectedNetwork.method, selectedNetwork.url, false)}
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

                {devToolsTab === 'api' && renderApiTester(true)}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
