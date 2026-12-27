import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Download,
  FolderOpen,
  FolderPlus,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Save,
  Send,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { localEngine } from '../lib/localEngine';
import { triggerBlobDownload } from '../lib/zip';

export interface KvRow {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
export type AuthType = 'none' | 'bearer' | 'basic' | 'apikey';
export type BodyMode = 'none' | 'raw' | 'urlencoded';
export type RawFormat = 'json' | 'text' | 'html' | 'xml';

export interface ApiAuthConfig {
  type: AuthType;
  bearerToken: string;
  basicUser: string;
  basicPass: string;
  apiKeyName: string;
  apiKeyValue: string;
  apiKeyIn: 'header' | 'query';
}

export interface SavedApiRequest {
  id: string;
  name: string;
  method: HttpMethod;
  url: string;
  params: KvRow[];
  headers: KvRow[];
  auth: ApiAuthConfig;
  bodyMode: BodyMode;
  rawFormat: RawFormat;
  rawBody: string;
  formRows: KvRow[];
}

interface ApiCollection {
  id: string;
  name: string;
  requests: SavedApiRequest[];
}

interface ApiEnv {
  id: string;
  name: string;
  variables: KvRow[];
}

interface ApiHistoryEntry {
  id: string;
  method: HttpMethod;
  url: string;
  status: number;
  statusText: string;
  durationMs: number;
  timestamp: string;
  snapshot: SavedApiRequest;
}

interface ApiResponseState {
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  headers: Record<string, string>;
  body: string;
}

export interface IncomingApiRequest {
  nonce: number;
  method: string;
  url: string;
}

interface PostmanApiTesterProps {
  compact?: boolean;
  incomingRequest?: IncomingApiRequest | null;
  onRequestLogged?: (entry: {
    method: string;
    url: string;
    status: number;
    statusText: string;
    durationMs: number;
    sizeBytes: number;
    bodyPreview: string;
  }) => void;
}

const STORAGE_COLLECTIONS = 'glyder.postman.collections.v1';
const STORAGE_HISTORY = 'glyder.postman.history.v1';
const STORAGE_ENVS = 'glyder.postman.envs.v1';

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function makeKv(key = '', value = '', enabled = true): KvRow {
  return { id: uid('kv'), key, value, enabled };
}

function defaultAuth(): ApiAuthConfig {
  return {
    type: 'none',
    bearerToken: '',
    basicUser: '',
    basicPass: '',
    apiKeyName: 'X-API-Key',
    apiKeyValue: '',
    apiKeyIn: 'header',
  };
}

function createBlankRequest(overrides?: Partial<SavedApiRequest>): SavedApiRequest {
  return {
    id: uid('req'),
    name: 'New Request',
    method: 'GET',
    url: '',
    params: [],
    headers: [makeKv('Accept', 'application/json', true)],
    auth: defaultAuth(),
    bodyMode: 'none',
    rawFormat: 'json',
    rawBody: '{\n  "title": "Glyder API Check",\n  "completed": true\n}',
    formRows: [],
    ...overrides,
  };
}

const DEFAULT_COLLECTIONS: ApiCollection[] = [
  {
    id: 'col-starter',
    name: 'Starter Examples',
    requests: [
      createBlankRequest({
        id: 'preset-post-1',
        name: 'Get Single Post',
        method: 'GET',
        url: '{{baseUrl}}/posts/1',
      }),
      createBlankRequest({
        id: 'preset-users',
        name: 'List Users',
        method: 'GET',
        url: '{{baseUrl}}/users',
      }),
      createBlankRequest({
        id: 'preset-create',
        name: 'Create Post',
        method: 'POST',
        url: '{{baseUrl}}/posts',
        headers: [
          makeKv('Accept', 'application/json', true),
          makeKv('Content-Type', 'application/json', true),
        ],
        bodyMode: 'raw',
        rawFormat: 'json',
        rawBody: '{\n  "title": "Hello from Glyder",\n  "body": "Sent via Glyder API Tester",\n  "userId": 1\n}',
      }),
      createBlankRequest({
        id: 'preset-github',
        name: 'GitHub Node Repo',
        method: 'GET',
        url: 'https://api.github.com/repos/nodejs/node',
      }),
      createBlankRequest({
        id: 'preset-httpbin',
        name: 'HTTPBin Echo POST',
        method: 'POST',
        url: 'https://httpbin.org/post',
        headers: [
          makeKv('Accept', 'application/json', true),
          makeKv('Content-Type', 'application/json', true),
        ],
        bodyMode: 'raw',
        rawFormat: 'json',
        rawBody: '{\n  "tool": "Glyder Postman",\n  "ok": true\n}',
      }),
    ],
  },
];

const DEFAULT_ENVS: ApiEnv[] = [
  {
    id: 'env-demo',
    name: 'Demo JSONPlaceholder',
    variables: [makeKv('baseUrl', 'https://jsonplaceholder.typicode.com', true)],
  },
];

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function methodBadgeClass(method: string): string {
  switch (method.toUpperCase()) {
    case 'GET':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'POST':
      return 'text-amber-600 dark:text-amber-400';
    case 'PUT':
      return 'text-sky-600 dark:text-sky-400';
    case 'PATCH':
      return 'text-violet-600 dark:text-violet-400';
    case 'DELETE':
      return 'text-red-600 dark:text-red-400';
    default:
      return 'text-[#4e635d] dark:text-[#8aa39c]';
  }
}

function statusPillClass(status: number): string {
  if (status >= 200 && status < 300) return 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/15';
  if (status >= 300 && status < 400) return 'text-sky-700 dark:text-sky-300 bg-sky-500/15';
  if (status >= 400 && status < 500) return 'text-amber-700 dark:text-amber-300 bg-amber-500/15';
  return 'text-red-700 dark:text-red-300 bg-red-500/15';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function substituteVars(input: string, env: ApiEnv | null): string {
  if (!env || !input.includes('{{')) return input;
  const map = new Map<string, string>();
  for (const v of env.variables) {
    if (v.enabled && v.key.trim()) {
      map.set(v.key.trim(), v.value);
    }
  }
  return input.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (match, name: string) => {
    return map.has(name) ? map.get(name)! : match;
  });
}

function parseQueryFromUrl(rawUrl: string): KvRow[] {
  const qIndex = rawUrl.indexOf('?');
  if (qIndex === -1) return [];
  const queryPart = rawUrl.slice(qIndex + 1).split('#')[0];
  if (!queryPart) return [];
  return queryPart
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const eq = pair.indexOf('=');
      if (eq === -1) return makeKv(decodeURIComponent(pair), '', true);
      try {
        return makeKv(decodeURIComponent(pair.slice(0, eq)), decodeURIComponent(pair.slice(eq + 1)), true);
      } catch {
        return makeKv(pair.slice(0, eq), pair.slice(eq + 1), true);
      }
    });
}

function applyParamsToUrl(rawUrl: string, params: KvRow[]): string {
  const hashIdx = rawUrl.indexOf('#');
  const hash = hashIdx !== -1 ? rawUrl.slice(hashIdx) : '';
  const withoutHash = hashIdx !== -1 ? rawUrl.slice(0, hashIdx) : rawUrl;
  const qIdx = withoutHash.indexOf('?');
  const base = qIdx !== -1 ? withoutHash.slice(0, qIdx) : withoutHash;
  const active = params.filter((p) => p.enabled && p.key.trim());
  if (active.length === 0) return `${base}${hash}`;
  const qs = active
    .map((p) => {
      const k = encodeURIComponent(p.key.trim());
      const v = p.value.includes('{{') ? p.value : encodeURIComponent(p.value);
      return `${k}=${v}`;
    })
    .join('&');
  return `${base}?${qs}${hash}`;
}

function resolveRequestDetails(req: SavedApiRequest, env: ApiEnv | null) {
  let finalUrl = substituteVars(req.url.trim(), env);
  const headers: Record<string, string> = {};
  for (const h of req.headers) {
    if (h.enabled && h.key.trim()) {
      headers[h.key.trim()] = substituteVars(h.value, env);
    }
  }

  // Apply Auth
  if (req.auth.type === 'bearer' && req.auth.bearerToken.trim()) {
    headers['Authorization'] = `Bearer ${substituteVars(req.auth.bearerToken.trim(), env)}`;
  } else if (req.auth.type === 'basic' && (req.auth.basicUser || req.auth.basicPass)) {
    const raw = `${substituteVars(req.auth.basicUser, env)}:${substituteVars(req.auth.basicPass, env)}`;
    try {
      headers['Authorization'] = `Basic ${btoa(raw)}`;
    } catch {
      headers['Authorization'] = `Basic ${raw}`;
    }
  } else if (req.auth.type === 'apikey' && req.auth.apiKeyName.trim()) {
    const k = req.auth.apiKeyName.trim();
    const v = substituteVars(req.auth.apiKeyValue, env);
    if (req.auth.apiKeyIn === 'header') {
      headers[k] = v;
    } else if (finalUrl) {
      const sep = finalUrl.includes('?') ? '&' : '?';
      finalUrl = `${finalUrl}${sep}${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
    }
  }

  // Apply Body
  let body: string | undefined;
  const hasBody = !['GET', 'HEAD'].includes(req.method);
  if (hasBody) {
    if (req.bodyMode === 'raw') {
      body = substituteVars(req.rawBody, env);
      const hasCt = Object.keys(headers).some((k) => k.toLowerCase() === 'content-type');
      if (!hasCt) {
        headers['Content-Type'] =
          req.rawFormat === 'json'
            ? 'application/json'
            : req.rawFormat === 'html'
            ? 'text/html'
            : req.rawFormat === 'xml'
            ? 'application/xml'
            : 'text/plain';
      }
    } else if (req.bodyMode === 'urlencoded') {
      const pairs = req.formRows
        .filter((r) => r.enabled && r.key.trim())
        .map((r) => `${encodeURIComponent(r.key.trim())}=${encodeURIComponent(substituteVars(r.value, env))}`);
      body = pairs.join('&');
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
    }
  }

  return { url: finalUrl, method: req.method, headers, body };
}

function generateSnippet(kind: 'curl' | 'fetch' | 'axios', req: SavedApiRequest, env: ApiEnv | null): string {
  const { url, method, headers, body } = resolveRequestDetails(req, env);
  const safeUrl = url || 'https://api.example.com/endpoint';

  if (kind === 'curl') {
    const lines = [`curl -X ${method} '${safeUrl}'`];
    for (const [k, v] of Object.entries(headers)) {
      lines.push(`  -H '${k}: ${v.replace(/'/g, "'\\''")}'`);
    }
    if (body !== undefined && body !== '') {
      lines.push(`  -d '${body.replace(/'/g, "'\\''")}'`);
    }
    return lines.join(' \\\n');
  }

  if (kind === 'fetch') {
    const opts: string[] = [`  method: '${method}'`];
    if (Object.keys(headers).length > 0) {
      opts.push(`  headers: ${JSON.stringify(headers, null, 2).replace(/\n/g, '\n  ')}`);
    }
    if (body !== undefined && body !== '') {
      opts.push(`  body: ${JSON.stringify(body)}`);
    }
    return `const response = await fetch('${safeUrl}', {\n${opts.join(',\n')}\n});\nconst data = await response.json();\nconsole.log(data);`;
  }

  const axiosCfg: string[] = [`  method: '${method.toLowerCase()}'`, `  url: '${safeUrl}'`];
  if (Object.keys(headers).length > 0) {
    axiosCfg.push(`  headers: ${JSON.stringify(headers, null, 2).replace(/\n/g, '\n  ')}`);
  }
  if (body !== undefined && body !== '') {
    try {
      const parsed = JSON.parse(body);
      axiosCfg.push(`  data: ${JSON.stringify(parsed, null, 2).replace(/\n/g, '\n  ')}`);
    } catch {
      axiosCfg.push(`  data: ${JSON.stringify(body)}`);
    }
  }
  return `import axios from 'axios';\n\nconst { data } = await axios({\n${axiosCfg.join(',\n')}\n});\nconsole.log(data);`;
}

function renderHighlightedJson(text: string): ReactNode {
  const tokenRegex = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (match[1]) {
      if (match[2]) {
        parts.push(
          <span key={keyIdx++} className="text-[#0f766e] dark:text-[#5eead4]">
            {match[1]}
          </span>,
        );
        parts.push(match[2]);
      } else {
        parts.push(
          <span key={keyIdx++} className="text-emerald-700 dark:text-emerald-300">
            {token}
          </span>,
        );
      }
    } else if (match[3]) {
      parts.push(
        <span key={keyIdx++} className="text-violet-600 dark:text-violet-300 font-medium">
          {token}
        </span>,
      );
    } else {
      parts.push(
        <span key={keyIdx++} className="text-amber-700 dark:text-amber-300">
          {token}
        </span>,
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function parseCookiesFromHeaders(headers: Record<string, string>): Array<{ name: string; value: string; attrs: string }> {
  const raw = Object.entries(headers)
    .filter(([k]) => k.toLowerCase() === 'set-cookie')
    .map(([, v]) => v);
  const out: Array<{ name: string; value: string; attrs: string }> = [];
  for (const line of raw) {
    const segs = line.split(';');
    const first = segs[0] || '';
    const eq = first.indexOf('=');
    if (eq > 0) {
      out.push({
        name: first.slice(0, eq).trim(),
        value: first.slice(eq + 1).trim(),
        attrs: segs.slice(1).map((s) => s.trim()).join('; '),
      });
    }
  }
  return out;
}

function KvEditor({
  rows,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  presets,
}: {
  rows: KvRow[];
  onChange: (next: KvRow[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  presets?: Array<{ label: string; key: string; value: string }>;
}) {
  return (
    <div className="space-y-1.5">
      {rows.map((row) => (
        <div key={row.id} className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) => onChange(rows.map((r) => (r.id === row.id ? { ...r, enabled: e.target.checked } : r)))}
            className="accent-[#0f766e] shrink-0 cursor-pointer"
          />
          <input
            value={row.key}
            onChange={(e) => onChange(rows.map((r) => (r.id === row.id ? { ...r, key: e.target.value } : r)))}
            placeholder={keyPlaceholder}
            className={`flex-1 min-w-0 px-2 py-1 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6] ${
              row.enabled ? '' : 'opacity-50'
            }`}
          />
          <input
            value={row.value}
            onChange={(e) => onChange(rows.map((r) => (r.id === row.id ? { ...r, value: e.target.value } : r)))}
            placeholder={valuePlaceholder}
            className={`flex-1 min-w-0 px-2 py-1 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6] ${
              row.enabled ? '' : 'opacity-50'
            }`}
          />
          <button
            type="button"
            onClick={() => onChange(rows.filter((r) => r.id !== row.id))}
            className="p-1 text-[#4e635d] hover:text-red-500 cursor-pointer shrink-0"
            title="Remove row"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => onChange([...rows, makeKv('', '', true)])}
          className="inline-flex items-center gap-1 text-[11px] text-[#0f766e] dark:text-[#2dd4bf] hover:underline cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          Add row
        </button>
        {presets?.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onChange([...rows, makeKv(p.key, p.value, true)])}
            className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] text-[#4e635d] dark:text-[#8aa39c] hover:border-[#14b8a6] hover:text-[#0f766e] dark:hover:text-[#2dd4bf] cursor-pointer"
          >
            + {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PostmanApiTester({
  compact = false,
  incomingRequest,
  onRequestLogged,
}: PostmanApiTesterProps) {
  const [collections, setCollections] = useState<ApiCollection[]>(() =>
    loadJson<ApiCollection[]>(STORAGE_COLLECTIONS, DEFAULT_COLLECTIONS),
  );
  const [history, setHistory] = useState<ApiHistoryEntry[]>(() =>
    loadJson<ApiHistoryEntry[]>(STORAGE_HISTORY, []),
  );
  const [envs, setEnvs] = useState<ApiEnv[]>(() =>
    loadJson<ApiEnv[]>(STORAGE_ENVS, DEFAULT_ENVS),
  );
  const [activeEnvId, setActiveEnvId] = useState<string>(() =>
    loadJson<ApiEnv[]>(STORAGE_ENVS, DEFAULT_ENVS)[0]?.id || '',
  );

  // Sidebar
  const [sidebarOpen, setSidebarOpen] = useState(!compact);
  const [sidebarTab, setSidebarTab] = useState<'collections' | 'history'>('collections');
  const [expandedCols, setExpandedCols] = useState<Record<string, boolean>>({ 'col-starter': true });
  const [newColName, setNewColName] = useState('');
  const [addingCol, setAddingCol] = useState(false);

  // Environment modal
  const [envModalOpen, setEnvModalOpen] = useState(false);
  const [editingEnvId, setEditingEnvId] = useState<string>('');
  const [newEnvName, setNewEnvName] = useState('');

  // Save dialog
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveColId, setSaveColId] = useState('');

  // Multi-tab requests
  const [reqTabs, setReqTabs] = useState<SavedApiRequest[]>(() => [
    createBlankRequest({
      id: 'tab-initial',
      name: 'Get Single Post',
      method: 'GET',
      url: '{{baseUrl}}/posts/1',
    }),
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('tab-initial');
  const [dirtyMap, setDirtyMap] = useState<Record<string, boolean>>({});

  // Request & Response tabs
  const [reqSection, setReqSection] = useState<'params' | 'auth' | 'headers' | 'body' | 'code'>('params');
  const [codeLang, setCodeLang] = useState<'curl' | 'fetch' | 'axios'>('curl');
  const [resSection, setResSection] = useState<'body' | 'headers' | 'cookies'>('body');
  const [resViewMode, setResViewMode] = useState<'pretty' | 'raw' | 'preview'>('pretty');

  // Per-tab response & status
  const [responses, setResponses] = useState<Record<string, ApiResponseState | null>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const lastIncomingRef = useRef<number>(0);

  // Persist collections, history, envs
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_COLLECTIONS, JSON.stringify(collections));
    } catch {
      // ignore quota errors
    }
  }, [collections]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_HISTORY, JSON.stringify(history.slice(0, 60)));
    } catch {
      // ignore
    }
  }, [history]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_ENVS, JSON.stringify(envs));
    } catch {
      // ignore
    }
  }, [envs]);

  const activeEnv = useMemo(() => envs.find((e) => e.id === activeEnvId) || null, [envs, activeEnvId]);
  const activeReq = useMemo(
    () => reqTabs.find((t) => t.id === activeTabId) || reqTabs[0],
    [reqTabs, activeTabId],
  );
  const activeRes = responses[activeReq.id] || null;
  const activeErr = errors[activeReq.id] || '';
  const activeLoading = Boolean(loadingMap[activeReq.id]);

  // Handle incoming replay requests from Network tab or Browser URL bar
  useEffect(() => {
    if (!incomingRequest || incomingRequest.nonce === lastIncomingRef.current) return;
    lastIncomingRef.current = incomingRequest.nonce;
    const method = (METHODS.includes(incomingRequest.method.toUpperCase() as HttpMethod)
      ? incomingRequest.method.toUpperCase()
      : 'GET') as HttpMethod;
    const params = parseQueryFromUrl(incomingRequest.url);
    const created = createBlankRequest({
      name: `${method} ${incomingRequest.url.replace(/^https?:\/\//, '').slice(0, 22) || 'Request'}`,
      method,
      url: incomingRequest.url,
      params,
    });
    setReqTabs((prev) => [...prev.slice(-7), created]);
    setActiveTabId(created.id);
  }, [incomingRequest]);

  const updateActiveReq = useCallback(
    (patch: Partial<SavedApiRequest>) => {
      setReqTabs((prev) => prev.map((t) => (t.id === activeReq.id ? { ...t, ...patch } : t)));
      setDirtyMap((prev) => ({ ...prev, [activeReq.id]: true }));
    },
    [activeReq.id],
  );

  const handleUrlChange = (nextUrl: string) => {
    updateActiveReq({
      url: nextUrl,
      params: parseQueryFromUrl(nextUrl),
    });
  };

  const handleParamsChange = (nextParams: KvRow[]) => {
    updateActiveReq({
      params: nextParams,
      url: applyParamsToUrl(activeReq.url, nextParams),
    });
  };

  const handleSend = useCallback(async () => {
    const resolved = resolveRequestDetails(activeReq, activeEnv);
    if (!resolved.url) {
      setErrors((prev) => ({ ...prev, [activeReq.id]: 'Enter a request URL first (e.g. https://jsonplaceholder.typicode.com/posts/1).' }));
      return;
    }

    const tabId = activeReq.id;
    setLoadingMap((prev) => ({ ...prev, [tabId]: true }));
    setErrors((prev) => ({ ...prev, [tabId]: '' }));

    try {
      let res: ApiResponseState;
      const payload = {
        url: resolved.url,
        method: resolved.method,
        headers: resolved.headers,
        body: resolved.body,
      };
      try {
        res = await api.proxyRequest(payload);
      } catch {
        res = await localEngine.proxyRequest(payload);
      }
      setResponses((prev) => ({ ...prev, [tabId]: res }));

      const entry: ApiHistoryEntry = {
        id: uid('hist'),
        method: resolved.method,
        url: resolved.url,
        status: res.status,
        statusText: res.statusText,
        durationMs: Math.round(res.durationMs),
        timestamp: new Date().toLocaleTimeString(),
        snapshot: JSON.parse(JSON.stringify(activeReq)) as SavedApiRequest,
      };
      setHistory((prev) => [entry, ...prev].slice(0, 60));

      onRequestLogged?.({
        method: resolved.method,
        url: resolved.url,
        status: res.status,
        statusText: res.statusText,
        durationMs: Math.round(res.durationMs),
        sizeBytes: res.sizeBytes,
        bodyPreview: res.body.slice(0, 8000),
      });
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        [tabId]: err instanceof Error ? err.message : 'Request failed (CORS or network error).',
      }));
    } finally {
      setLoadingMap((prev) => ({ ...prev, [tabId]: false }));
    }
  }, [activeEnv, activeReq, onRequestLogged]);

  const openSavedRequest = (req: SavedApiRequest) => {
    const existing = reqTabs.find((t) => t.id === req.id);
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    const clone = JSON.parse(JSON.stringify(req)) as SavedApiRequest;
    setReqTabs((prev) => [...prev.slice(-7), clone]);
    setActiveTabId(clone.id);
  };

  const handleNewTab = () => {
    const next = createBlankRequest({ name: 'Untitled Request' });
    setReqTabs((prev) => [...prev, next]);
    setActiveTabId(next.id);
  };

  const handleCloseTab = (id: string) => {
    setReqTabs((prev) => {
      if (prev.length <= 1) {
        const fresh = createBlankRequest({ name: 'Untitled Request' });
        setActiveTabId(fresh.id);
        return [fresh];
      }
      const next = prev.filter((t) => t.id !== id);
      if (activeTabId === id) {
        setActiveTabId(next[next.length - 1].id);
      }
      return next;
    });
  };

  const handleSaveConfirm = () => {
    const targetColId = saveColId || collections[0]?.id;
    if (!targetColId) return;
    const saved: SavedApiRequest = {
      ...(JSON.parse(JSON.stringify(activeReq)) as SavedApiRequest),
      id: uid('saved'),
      name: saveName.trim() || `${activeReq.method} ${activeReq.url.slice(0, 24)}`,
    };
    setCollections((prev) =>
      prev.map((col) => (col.id === targetColId ? { ...col, requests: [...col.requests, saved] } : col)),
    );
    setExpandedCols((prev) => ({ ...prev, [targetColId]: true }));
    setDirtyMap((prev) => ({ ...prev, [activeReq.id]: false }));
    updateActiveReq({ name: saved.name });
    setSaveOpen(false);
  };

  const handleBeautifyBody = () => {
    try {
      const parsed = JSON.parse(activeReq.rawBody);
      updateActiveReq({ rawBody: JSON.stringify(parsed, null, 2) });
    } catch {
      // Leave body untouched if invalid JSON
    }
  };

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1400);
  };

  const jsonStatus = useMemo(() => {
    if (activeReq.bodyMode !== 'raw' || activeReq.rawFormat !== 'json' || !activeReq.rawBody.trim()) {
      return null;
    }
    try {
      JSON.parse(substituteVars(activeReq.rawBody, activeEnv));
      return { valid: true, message: 'Valid JSON' };
    } catch (e) {
      return { valid: false, message: e instanceof Error ? e.message.slice(0, 48) : 'Invalid JSON' };
    }
  }, [activeEnv, activeReq.bodyMode, activeReq.rawBody, activeReq.rawFormat]);

  const formattedBody = useMemo(() => {
    if (!activeRes) return { text: '', isJson: false };
    try {
      const parsed = JSON.parse(activeRes.body);
      return { text: JSON.stringify(parsed, null, 2), isJson: true };
    } catch {
      return { text: activeRes.body, isJson: false };
    }
  }, [activeRes]);

  const parsedCookies = useMemo(
    () => (activeRes ? parseCookiesFromHeaders(activeRes.headers) : []),
    [activeRes],
  );

  const codeSnippet = useMemo(
    () => generateSnippet(codeLang, activeReq, activeEnv),
    [codeLang, activeReq, activeEnv],
  );

  const editingEnv = envs.find((e) => e.id === editingEnvId) || envs[0] || null;
  const headerCount = activeReq.headers.filter((h) => h.enabled && h.key.trim()).length;
  const paramCount = activeReq.params.filter((p) => p.enabled && p.key.trim()).length;

  return (
    <div className="h-full flex bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden relative">
      {/* Collections & History Sidebar */}
      {sidebarOpen && (
        <aside className={`${compact ? 'w-48' : 'w-60'} shrink-0 border-r border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#0f1b18] flex flex-col min-h-0`}>
          <div className="h-9 px-2 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSidebarTab('collections')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium rounded cursor-pointer ${
                  sidebarTab === 'collections'
                    ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                    : 'text-[#4e635d] dark:text-[#8aa39c]'
                }`}
              >
                <Layers className="w-3 h-3" />
                Collections
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('history')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium rounded cursor-pointer ${
                  sidebarTab === 'history'
                    ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                    : 'text-[#4e635d] dark:text-[#8aa39c]'
                }`}
              >
                <Clock className="w-3 h-3" />
                History
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              title="Collapse sidebar"
              className="p-1 text-[#4e635d] hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
            {sidebarTab === 'collections' ? (
              <>
                <div className="flex items-center justify-between px-1 pb-1">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-[#4e635d] dark:text-[#8aa39c]">
                    Saved Folders
                  </span>
                  <button
                    type="button"
                    onClick={() => setAddingCol((v) => !v)}
                    title="New collection"
                    className="p-0.5 text-[#0f766e] dark:text-[#2dd4bf] hover:bg-[#0f766e]/10 rounded cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {addingCol && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newColName.trim()) return;
                      const created: ApiCollection = { id: uid('col'), name: newColName.trim(), requests: [] };
                      setCollections((prev) => [...prev, created]);
                      setExpandedCols((prev) => ({ ...prev, [created.id]: true }));
                      setNewColName('');
                      setAddingCol(false);
                    }}
                    className="flex items-center gap-1 px-1 pb-1"
                  >
                    <input
                      value={newColName}
                      onChange={(e) => setNewColName(e.target.value)}
                      placeholder="Folder name..."
                      autoFocus
                      className="flex-1 min-w-0 px-1.5 py-1 text-[10px] rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412] focus:outline-none focus:border-[#14b8a6]"
                    />
                    <button
                      type="submit"
                      className="px-1.5 py-1 text-[10px] rounded bg-[#0f766e] text-white cursor-pointer"
                    >
                      Add
                    </button>
                  </form>
                )}

                {collections.map((col) => {
                  const isOpen = expandedCols[col.id] ?? true;
                  return (
                    <div key={col.id} className="space-y-0.5">
                      <div
                        onClick={() => setExpandedCols((prev) => ({ ...prev, [col.id]: !isOpen }))}
                        className="group flex items-center justify-between gap-1 px-1.5 py-1 rounded hover:bg-[#f1f6f4] dark:hover:bg-[#162622] cursor-pointer"
                      >
                        <div className="flex items-center gap-1 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="w-3 h-3 text-[#4e635d] shrink-0" />
                          ) : (
                            <ChevronRight className="w-3 h-3 text-[#4e635d] shrink-0" />
                          )}
                          <FolderOpen className="w-3 h-3 text-[#0f766e] dark:text-[#2dd4bf] shrink-0" />
                          <span className="text-[11px] font-medium text-[#0f1f1b] dark:text-[#e6f2ef] truncate">
                            {col.name}
                          </span>
                        </div>
                        {collections.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCollections((prev) => prev.filter((c) => c.id !== col.id));
                            }}
                            title="Delete collection"
                            className="opacity-0 group-hover:opacity-100 p-0.5 text-[#4e635d] hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                      {isOpen && (
                        <div className="pl-3 space-y-0.5">
                          {col.requests.length === 0 ? (
                            <p className="px-2 py-1 text-[10px] text-[#4e635d] dark:text-[#8aa39c]">Empty folder</p>
                          ) : (
                            col.requests.map((r) => (
                              <div
                                key={r.id}
                                onClick={() => openSavedRequest(r)}
                                className="group flex items-center justify-between gap-1 px-1.5 py-1 rounded hover:bg-[#f1f6f4] dark:hover:bg-[#162622] cursor-pointer"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className={`text-[9px] font-mono font-bold w-9 shrink-0 ${methodBadgeClass(r.method)}`}>
                                    {r.method.slice(0, 4)}
                                  </span>
                                  <span className="text-[11px] text-[#0f1f1b] dark:text-[#d6ece6] truncate">
                                    {r.name}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCollections((prev) =>
                                      prev.map((c) =>
                                        c.id === col.id ? { ...c, requests: c.requests.filter((x) => x.id !== r.id) } : c,
                                      ),
                                    );
                                  }}
                                  className="opacity-0 group-hover:opacity-100 p-0.5 text-[#4e635d] hover:text-red-500 cursor-pointer"
                                  title="Delete saved request"
                                >
                                  <Trash2 className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            ) : (
              <>
                <div className="flex items-center justify-between px-1 pb-1">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-[#4e635d] dark:text-[#8aa39c]">
                    Recent ({history.length})
                  </span>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setHistory([])}
                      className="text-[10px] text-red-500 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {history.length === 0 ? (
                  <p className="px-2 py-2 text-[10px] text-[#4e635d] dark:text-[#8aa39c]">
                    Send a request to see it logged here.
                  </p>
                ) : (
                  history.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => openSavedRequest({ ...h.snapshot, id: uid('hist-open') })}
                      className="w-full text-left px-1.5 py-1 rounded hover:bg-[#f1f6f4] dark:hover:bg-[#162622] cursor-pointer space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={`text-[9px] font-mono font-bold ${methodBadgeClass(h.method)}`}>
                          {h.method}
                        </span>
                        <span className={`px-1 rounded text-[9px] font-mono font-semibold ${statusPillClass(h.status)}`}>
                          {h.status || 'ERR'}
                        </span>
                      </div>
                      <p className="text-[10px] font-mono text-[#0f1f1b] dark:text-[#d6ece6] truncate">
                        {h.url}
                      </p>
                    </button>
                  ))
                )}
              </>
            )}
          </div>
        </aside>
      )}

      {/* Main Postman Workspace */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Request Tabs + Environment Bar */}
        <div className="h-9 px-2 flex items-center justify-between gap-2 border-b border-[#d5e1dc] dark:border-[#213832] bg-[#edf3f0] dark:bg-[#0d1714] shrink-0 overflow-x-auto">
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="Open Collections & History"
                className="p-1 rounded text-[#4e635d] hover:bg-white/70 dark:hover:bg-[#162622] cursor-pointer shrink-0"
              >
                <PanelLeftOpen className="w-3.5 h-3.5" />
              </button>
            )}
            {reqTabs.map((tab) => {
              const active = tab.id === activeReq.id;
              return (
                <div
                  key={tab.id}
                  onClick={() => setActiveTabId(tab.id)}
                  className={`group flex items-center gap-1.5 pl-2 pr-1 h-7 rounded-t text-[11px] max-w-[170px] shrink-0 cursor-pointer border-x border-t ${
                    active
                      ? 'bg-white dark:bg-[#101c19] border-[#d5e1dc] dark:border-[#213832] text-[#0f1f1b] dark:text-white font-medium'
                      : 'border-transparent text-[#4e635d] dark:text-[#8aa39c] hover:bg-white/40 dark:hover:bg-[#162622]'
                  }`}
                >
                  <span className={`text-[9px] font-mono font-bold shrink-0 ${methodBadgeClass(tab.method)}`}>
                    {tab.method.slice(0, 4)}
                  </span>
                  <span className="truncate">{tab.name || 'Untitled'}</span>
                  {dirtyMap[tab.id] && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseTab(tab.id);
                    }}
                    className="p-0.5 rounded hover:bg-[#d5e1dc]/60 dark:hover:bg-[#213832] opacity-60 group-hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={handleNewTab}
              title="New request tab"
              className="p-1 rounded hover:bg-white/60 dark:hover:bg-[#162622] text-[#4e635d] cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <select
              value={activeEnvId}
              onChange={(e) => setActiveEnvId(e.target.value)}
              title="Active environment variables"
              className="px-2 py-1 text-[10px] font-medium rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef] max-w-[140px]"
            >
              <option value="">No Environment</option>
              {envs.map((env) => (
                <option key={env.id} value={env.id}>
                  {env.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setEditingEnvId(activeEnvId || envs[0]?.id || '');
                setEnvModalOpen(true);
              }}
              title="Manage environment variables ({{var}})"
              className="p-1 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#4e635d] hover:text-[#0f766e] dark:hover:text-[#2dd4bf] cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Method + URL + Send + Save Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-2 flex items-center gap-1.5 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0"
        >
          <select
            value={activeReq.method}
            onChange={(e) => updateActiveReq({ method: e.target.value as HttpMethod })}
            className={`px-2 py-1.5 text-[11px] font-mono font-bold rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] cursor-pointer ${methodBadgeClass(
              activeReq.method,
            )}`}
          >
            {METHODS.map((m) => (
              <option key={m} value={m} className="text-[#0f1f1b] dark:text-[#e6f2ef]">
                {m}
              </option>
            ))}
          </select>
          <input
            value={activeReq.url}
            onChange={(e) => handleUrlChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="{{baseUrl}}/posts/1 or https://api.example.com/..."
            spellCheck={false}
            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
          />
          <button
            type="submit"
            disabled={activeLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded bg-[#0f766e] hover:bg-[#0d625b] disabled:opacity-60 text-white cursor-pointer shrink-0"
          >
            <Send className="w-3 h-3" />
            {activeLoading ? 'Sending...' : 'Send'}
          </button>
          <button
            type="button"
            onClick={() => {
              setSaveName(activeReq.name || `${activeReq.method} Request`);
              setSaveColId(collections[0]?.id || '');
              setSaveOpen(true);
            }}
            title="Save to collection"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer shrink-0"
          >
            <Save className="w-3 h-3" />
            <span className="hidden sm:inline">Save</span>
          </button>
        </form>

        {/* Request / Response Split */}
        <div
          className={`flex-1 min-h-0 grid ${
            compact ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1 lg:grid-cols-2'
          } divide-y lg:divide-y-0 md:divide-x divide-[#d5e1dc] dark:divide-[#213832] overflow-hidden`}
        >
          {/* Request Builder */}
          <div className="flex flex-col min-h-0 overflow-hidden bg-white dark:bg-[#101c19]">
            <div className="px-2 h-8 flex items-center gap-1 border-b border-[#d5e1dc] dark:border-[#213832] shrink-0 overflow-x-auto">
              {(
                [
                  { id: 'params', label: `Params${paramCount ? ` (${paramCount})` : ''}` },
                  { id: 'auth', label: `Auth${activeReq.auth.type !== 'none' ? ' •' : ''}` },
                  { id: 'headers', label: `Headers${headerCount ? ` (${headerCount})` : ''}` },
                  { id: 'body', label: `Body${activeReq.bodyMode !== 'none' ? ' •' : ''}` },
                  { id: 'code', label: 'Code' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setReqSection(s.id)}
                  className={`px-2 py-1 text-[11px] rounded cursor-pointer whitespace-nowrap shrink-0 ${
                    reqSection === s.id
                      ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf] font-semibold'
                      : 'text-[#4e635d] dark:text-[#8aa39c] hover:text-[#0f1f1b] dark:hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-auto p-2.5 text-xs">
              {reqSection === 'params' && (
                <div className="space-y-2">
                  <p className="text-[10px] text-[#4e635d] dark:text-[#8aa39c]">
                    Query parameters sync directly with your URL bar. Use <code className="text-[#0f766e] dark:text-[#2dd4bf]">{'{{var}}'}</code> for env variables.
                  </p>
                  <KvEditor
                    rows={activeReq.params}
                    onChange={handleParamsChange}
                    keyPlaceholder="Param key"
                    valuePlaceholder="Value"
                  />
                </div>
              )}

              {reqSection === 'auth' && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] shrink-0">Type</label>
                    <select
                      value={activeReq.auth.type}
                      onChange={(e) =>
                        updateActiveReq({ auth: { ...activeReq.auth, type: e.target.value as AuthType } })
                      }
                      className="px-2 py-1 text-[11px] rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef]"
                    >
                      <option value="none">No Auth</option>
                      <option value="bearer">Bearer Token</option>
                      <option value="basic">Basic Auth</option>
                      <option value="apikey">API Key</option>
                    </select>
                  </div>

                  {activeReq.auth.type === 'bearer' && (
                    <div className="space-y-1">
                      <label className="text-[10px] text-[#4e635d] dark:text-[#8aa39c]">Token</label>
                      <input
                        value={activeReq.auth.bearerToken}
                        onChange={(e) =>
                          updateActiveReq({ auth: { ...activeReq.auth, bearerToken: e.target.value } })
                        }
                        placeholder="eyJhbGciOi... or {{token}}"
                        className="w-full px-2 py-1.5 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
                      />
                    </div>
                  )}

                  {activeReq.auth.type === 'basic' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-[10px] text-[#4e635d] dark:text-[#8aa39c]">Username</label>
                        <input
                          value={activeReq.auth.basicUser}
                          onChange={(e) =>
                            updateActiveReq({ auth: { ...activeReq.auth, basicUser: e.target.value } })
                          }
                          className="w-full px-2 py-1.5 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-[#4e635d] dark:text-[#8aa39c]">Password</label>
                        <input
                          type="password"
                          value={activeReq.auth.basicPass}
                          onChange={(e) =>
                            updateActiveReq({ auth: { ...activeReq.auth, basicPass: e.target.value } })
                          }
                          className="w-full px-2 py-1.5 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
                        />
                      </div>
                    </div>
                  )}

                  {activeReq.auth.type === 'apikey' && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          value={activeReq.auth.apiKeyName}
                          onChange={(e) =>
                            updateActiveReq({ auth: { ...activeReq.auth, apiKeyName: e.target.value } })
                          }
                          placeholder="Key name (e.g. X-API-Key)"
                          className="px-2 py-1.5 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
                        />
                        <input
                          value={activeReq.auth.apiKeyValue}
                          onChange={(e) =>
                            updateActiveReq({ auth: { ...activeReq.auth, apiKeyValue: e.target.value } })
                          }
                          placeholder="Key value or {{apiKey}}"
                          className="px-2 py-1.5 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
                        />
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-[#4e635d] dark:text-[#8aa39c]">
                        <span>Add to:</span>
                        <select
                          value={activeReq.auth.apiKeyIn}
                          onChange={(e) =>
                            updateActiveReq({
                              auth: { ...activeReq.auth, apiKeyIn: e.target.value as 'header' | 'query' },
                            })
                          }
                          className="px-1.5 py-0.5 rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
                        >
                          <option value="header">Header</option>
                          <option value="query">Query Params</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {activeReq.auth.type === 'none' && (
                    <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">
                      This request does not send any authorization headers.
                    </p>
                  )}
                </div>
              )}

              {reqSection === 'headers' && (
                <KvEditor
                  rows={activeReq.headers}
                  onChange={(next) => updateActiveReq({ headers: next })}
                  keyPlaceholder="Header name"
                  valuePlaceholder="Value"
                  presets={[
                    { label: 'JSON', key: 'Content-Type', value: 'application/json' },
                    { label: 'Accept JSON', key: 'Accept', value: 'application/json' },
                    { label: 'No Cache', key: 'Cache-Control', value: 'no-cache' },
                  ]}
                />
              )}

              {reqSection === 'body' && (
                <div className="h-full flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-3 text-[11px]">
                      {(
                        [
                          { id: 'none', label: 'none' },
                          { id: 'raw', label: 'raw' },
                          { id: 'urlencoded', label: 'x-www-form-urlencoded' },
                        ] as const
                      ).map((m) => (
                        <label key={m.id} className="inline-flex items-center gap-1 cursor-pointer text-[#0f1f1b] dark:text-[#d6ece6]">
                          <input
                            type="radio"
                            checked={activeReq.bodyMode === m.id}
                            onChange={() => updateActiveReq({ bodyMode: m.id })}
                            className="accent-[#0f766e]"
                          />
                          {m.label}
                        </label>
                      ))}
                    </div>

                    {activeReq.bodyMode === 'raw' && (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={activeReq.rawFormat}
                          onChange={(e) => updateActiveReq({ rawFormat: e.target.value as RawFormat })}
                          className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
                        >
                          <option value="json">JSON</option>
                          <option value="text">Text</option>
                          <option value="html">HTML</option>
                          <option value="xml">XML</option>
                        </select>
                        {activeReq.rawFormat === 'json' && (
                          <button
                            type="button"
                            onClick={handleBeautifyBody}
                            className="px-2 py-0.5 text-[10px] font-medium rounded border border-[#d5e1dc] dark:border-[#213832] text-[#0f766e] dark:text-[#2dd4bf] hover:border-[#14b8a6] cursor-pointer"
                          >
                            Beautify
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {activeReq.bodyMode === 'none' && (
                    <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">This request has no body.</p>
                  )}

                  {activeReq.bodyMode === 'raw' && (
                    <div className="flex-1 flex flex-col min-h-[110px] gap-1">
                      <textarea
                        value={activeReq.rawBody}
                        onChange={(e) => updateActiveReq({ rawBody: e.target.value })}
                        spellCheck={false}
                        placeholder='{"key": "value"}'
                        className="flex-1 w-full min-h-[110px] p-2 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef] resize-none focus:outline-none focus:border-[#14b8a6]"
                      />
                      {jsonStatus && (
                        <span
                          className={`text-[10px] font-mono ${
                            jsonStatus.valid ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
                          }`}
                        >
                          {jsonStatus.message}
                        </span>
                      )}
                    </div>
                  )}

                  {activeReq.bodyMode === 'urlencoded' && (
                    <KvEditor
                      rows={activeReq.formRows}
                      onChange={(next) => updateActiveReq({ formRows: next })}
                      keyPlaceholder="Field name"
                      valuePlaceholder="Value"
                    />
                  )}
                </div>
              )}

              {reqSection === 'code' && (
                <div className="h-full flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'curl', label: 'cURL' },
                          { id: 'fetch', label: 'JS fetch' },
                          { id: 'axios', label: 'Axios' },
                        ] as const
                      ).map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => setCodeLang(l.id)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded cursor-pointer ${
                            codeLang === l.id
                              ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf] font-semibold'
                              : 'text-[#4e635d] dark:text-[#8aa39c]'
                          }`}
                        >
                          <Code2 className="w-3 h-3" />
                          {l.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText('snippet', codeSnippet)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border border-[#d5e1dc] dark:border-[#213832] hover:border-[#14b8a6] cursor-pointer"
                    >
                      {copiedKey === 'snippet' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      Copy
                    </button>
                  </div>
                  <pre className="flex-1 overflow-auto p-2.5 rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412] text-[11px] font-mono text-[#0f1f1b] dark:text-[#d6ece6] whitespace-pre-wrap break-all">
                    {codeSnippet}
                  </pre>
                </div>
              )}
            </div>
          </div>

          {/* Response Viewer */}
          <div className="flex flex-col min-h-0 overflow-hidden bg-[#f7faf8] dark:bg-[#0b1412]">
            <div className="px-2 h-8 flex items-center justify-between gap-2 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0 overflow-x-auto">
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setResSection('body')}
                  className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
                    resSection === 'body'
                      ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf] font-semibold'
                      : 'text-[#4e635d] dark:text-[#8aa39c]'
                  }`}
                >
                  Body
                </button>
                <button
                  type="button"
                  onClick={() => setResSection('headers')}
                  className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
                    resSection === 'headers'
                      ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf] font-semibold'
                      : 'text-[#4e635d] dark:text-[#8aa39c]'
                  }`}
                >
                  Headers{activeRes ? ` (${Object.keys(activeRes.headers).length})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setResSection('cookies')}
                  className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
                    resSection === 'cookies'
                      ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf] font-semibold'
                      : 'text-[#4e635d] dark:text-[#8aa39c]'
                  }`}
                >
                  Cookies{parsedCookies.length ? ` (${parsedCookies.length})` : ''}
                </button>
              </div>

              {activeRes && (
                <div className="flex items-center gap-1.5 text-[10px] font-mono shrink-0">
                  <span className={`px-1.5 py-0.5 rounded font-semibold ${statusPillClass(activeRes.status)}`}>
                    {activeRes.status} {activeRes.statusText}
                  </span>
                  <span className="text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                    {Math.round(activeRes.durationMs)}ms
                  </span>
                  <span className="text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                    {formatBytes(activeRes.sizeBytes)}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('response', formattedBody.text)}
                    title="Copy response"
                    className="p-0.5 text-[#4e635d] hover:text-[#0f766e] cursor-pointer"
                  >
                    {copiedKey === 'response' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerBlobDownload(
                        new Blob([formattedBody.text], {
                          type: formattedBody.isJson ? 'application/json' : 'text/plain',
                        }),
                        `response.${formattedBody.isJson ? 'json' : 'txt'}`,
                      )
                    }
                    title="Download response"
                    className="p-0.5 text-[#4e635d] hover:text-[#0f766e] cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            {resSection === 'body' && activeRes && (
              <div className="px-2 py-1 flex items-center gap-1 border-b border-[#d5e1dc]/60 dark:border-[#213832] bg-[#f4f8f6] dark:bg-[#0d1714] shrink-0">
                {(['pretty', 'raw', 'preview'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setResViewMode(m)}
                    className={`px-2 py-0.5 text-[10px] rounded capitalize cursor-pointer ${
                      resViewMode === m
                        ? 'bg-white dark:bg-[#162622] text-[#0f766e] dark:text-[#2dd4bf] font-semibold'
                        : 'text-[#4e635d] dark:text-[#8aa39c]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-auto p-2.5">
              {activeErr ? (
                <div className="p-2.5 rounded border border-red-500/30 bg-red-500/10 text-xs font-mono text-red-600 dark:text-red-400">
                  {activeErr}
                </div>
              ) : !activeRes ? (
                <div className="h-full flex flex-col items-center justify-center text-center gap-1.5 text-[#4e635d] dark:text-[#8aa39c] px-4">
                  <Send className="w-5 h-5 opacity-40" />
                  <p className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">Ready to send</p>
                  <p className="text-[11px]">
                    Enter a URL or pick a saved request from <strong>Collections</strong>, then click <strong>Send</strong> (Ctrl+Enter).
                  </p>
                </div>
              ) : resSection === 'body' ? (
                resViewMode === 'preview' ? (
                  <iframe
                    title="API Response Preview"
                    srcDoc={activeRes.body}
                    sandbox=""
                    className="w-full h-full min-h-[160px] rounded border border-[#d5e1dc] dark:border-[#213832] bg-white"
                  />
                ) : (
                  <pre className="text-[11px] font-mono text-[#0f1f1b] dark:text-[#d6ece6] whitespace-pre-wrap break-all leading-relaxed">
                    {resViewMode === 'pretty' && formattedBody.isJson
                      ? renderHighlightedJson(formattedBody.text)
                      : resViewMode === 'pretty'
                      ? formattedBody.text
                      : activeRes.body}
                  </pre>
                )
              ) : resSection === 'headers' ? (
                <div className="space-y-1 text-[11px] font-mono">
                  {Object.entries(activeRes.headers).map(([k, v]) => (
                    <div key={k} className="grid grid-cols-12 gap-2 border-b border-[#d5e1dc]/50 dark:border-[#213832]/50 pb-1">
                      <span className="col-span-4 text-[#0f766e] dark:text-[#2dd4bf] truncate">{k}</span>
                      <span className="col-span-8 text-[#374151] dark:text-[#c8ddd7] break-all">{v}</span>
                    </div>
                  ))}
                </div>
              ) : parsedCookies.length === 0 ? (
                <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">
                  No cookies returned in response headers.
                </p>
              ) : (
                <div className="space-y-1.5 text-[11px] font-mono">
                  {parsedCookies.map((c, idx) => (
                    <div key={`${c.name}-${idx}`} className="p-2 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19]">
                      <div className="flex items-center gap-2">
                        <span className="text-[#0f766e] dark:text-[#2dd4bf] font-semibold">{c.name}</span>
                        <span className="text-[#374151] dark:text-[#c8ddd7] break-all">{c.value}</span>
                      </div>
                      {c.attrs && <p className="text-[10px] text-[#4e635d] dark:text-[#8aa39c] mt-0.5">{c.attrs}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Save Request Dialog */}
      {saveOpen && (
        <div className="absolute inset-0 z-30 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0f1f1b] dark:text-white">Save Request</h3>
              <button
                type="button"
                onClick={() => setSaveOpen(false)}
                className="text-[#4e635d] hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">Request Name</label>
              <input
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                autoFocus
                className="w-full px-2.5 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">Collection</label>
              <select
                value={saveColId}
                onChange={(e) => setSaveColId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
              >
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSaveOpen(false)}
                className="px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveConfirm}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manage Environments Dialog */}
      {envModalOpen && (
        <div className="absolute inset-0 z-30 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] p-4 shadow-xl space-y-3 max-h-[85%] flex flex-col">
            <div className="flex items-center justify-between shrink-0">
              <h3 className="text-sm font-semibold text-[#0f1f1b] dark:text-white">Environments</h3>
              <button
                type="button"
                onClick={() => setEnvModalOpen(false)}
                className="text-[#4e635d] hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] shrink-0">
              Define reusable variables and reference them anywhere as{' '}
              <code className="text-[#0f766e] dark:text-[#2dd4bf]">{'{{baseUrl}}'}</code> or{' '}
              <code className="text-[#0f766e] dark:text-[#2dd4bf]">{'{{token}}'}</code>.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={editingEnv?.id || ''}
                onChange={(e) => setEditingEnvId(e.target.value)}
                className="flex-1 px-2 py-1 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
              >
                {envs.map((env) => (
                  <option key={env.id} value={env.id}>
                    {env.name}
                  </option>
                ))}
              </select>
              {editingEnv && (
                <button
                  type="button"
                  onClick={() => {
                    const next = envs.filter((e) => e.id !== editingEnv.id);
                    setEnvs(next);
                    if (activeEnvId === editingEnv.id) setActiveEnvId(next[0]?.id || '');
                    setEditingEnvId(next[0]?.id || '');
                  }}
                  className="p-1.5 text-red-500 rounded border border-[#d5e1dc] dark:border-[#213832] cursor-pointer"
                  title="Delete environment"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newEnvName.trim()) return;
                const created: ApiEnv = { id: uid('env'), name: newEnvName.trim(), variables: [makeKv('baseUrl', '', true)] };
                setEnvs((prev) => [...prev, created]);
                setEditingEnvId(created.id);
                setActiveEnvId(created.id);
                setNewEnvName('');
              }}
              className="flex items-center gap-1.5 shrink-0"
            >
              <input
                value={newEnvName}
                onChange={(e) => setNewEnvName(e.target.value)}
                placeholder="New environment name (e.g. Production)"
                className="flex-1 px-2 py-1 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]"
              />
              <button
                type="submit"
                className="px-2.5 py-1 text-xs font-medium rounded bg-[#0f766e] text-white cursor-pointer"
              >
                Create
              </button>
            </form>

            {editingEnv && (
              <div className="flex-1 overflow-y-auto border-t border-[#d5e1dc] dark:border-[#213832] pt-2">
                <KvEditor
                  rows={editingEnv.variables}
                  onChange={(nextVars) =>
                    setEnvs((prev) => prev.map((e) => (e.id === editingEnv.id ? { ...e, variables: nextVars } : e)))
                  }
                  keyPlaceholder="Variable name"
                  valuePlaceholder="Value"
                />
              </div>
            )}

            <div className="flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setEnvModalOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
