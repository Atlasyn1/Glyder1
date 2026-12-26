import { useState } from 'react';
import { Plus, Send, Trash2 } from 'lucide-react';
import { api } from '../lib/api';

interface HeaderRow {
  key: string;
  value: string;
}

interface HistoryItem {
  id: string;
  method: string;
  url: string;
  status: number;
  durationMs: number;
}

const PRESETS = [
  { label: 'JSONPlaceholder Post', method: 'GET', url: 'https://jsonplaceholder.typicode.com/posts/1' },
  { label: 'GitHub Node.js Repo', method: 'GET', url: 'https://api.github.com/repos/nodejs/node' },
  { label: 'HTTPBin Echo POST', method: 'POST', url: 'https://httpbin.org/post' },
];

export function ApiStudioView() {
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState(PRESETS[0].url);
  const [headers, setHeaders] = useState<HeaderRow[]>([{ key: 'Accept', value: 'application/json' }]);
  const [body, setBody] = useState('{\n  "title": "Glyder API Check",\n  "completed": true\n}');
  const [reqTab, setReqTab] = useState<'headers' | 'body'>('headers');
  const [resTab, setResTab] = useState<'body' | 'headers'>('body');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [response, setResponse] = useState<{
    status: number;
    statusText: string;
    durationMs: number;
    sizeBytes: number;
    headers: Record<string, string>;
    body: string;
  } | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const headerMap: Record<string, string> = {};
      for (const h of headers) {
        if (h.key.trim()) headerMap[h.key.trim()] = h.value;
      }
      if (!['GET', 'HEAD'].includes(method) && !Object.keys(headerMap).some((k) => k.toLowerCase() === 'content-type')) {
        headerMap['Content-Type'] = 'application/json';
      }
      const res = await api.proxyRequest({
        url,
        method,
        headers: headerMap,
        body: ['GET', 'HEAD'].includes(method) ? undefined : body,
      });
      setResponse(res);
      setHistory((prev) => [
        { id: `${Date.now()}`, method, url, status: res.status, durationMs: res.durationMs },
        ...prev.slice(0, 19),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  const formattedBody = (() => {
    if (!response) return '';
    try {
      return JSON.stringify(JSON.parse(response.body), null, 2);
    } catch {
      return response.body;
    }
  })();

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">API Studio</h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
            Execute HTTP requests, inspect headers, and format JSON responses
          </p>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 divide-y lg:divide-y-0 lg:divide-x divide-[#d5e1dc] dark:divide-[#213832]">
        {/* Collections & history */}
        <aside className="lg:col-span-3 overflow-y-auto p-4 bg-white dark:bg-[#101c19] space-y-5">
          <div>
            <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] mb-2">Sample Collection</h2>
            <div className="space-y-1">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => {
                    setMethod(p.method);
                    setUrl(p.url);
                  }}
                  className="w-full text-left px-2.5 py-2 rounded hover:bg-[#f7faf8] dark:hover:bg-[#162622] text-xs cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#0f766e] dark:text-[#2dd4bf] w-10">
                      {p.method}
                    </span>
                    <span className="text-[#0f1f1b] dark:text-[#e6f2ef] truncate">{p.label}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] mb-2">Request History</h2>
            {history.length === 0 ? (
              <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">No requests sent yet.</p>
            ) : (
              <div className="space-y-1">
                {history.map((h) => (
                  <button
                    key={h.id}
                    onClick={() => {
                      setMethod(h.method);
                      setUrl(h.url);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded hover:bg-[#f7faf8] dark:hover:bg-[#162622] text-[11px] font-mono cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[#0f1f1b] dark:text-[#e6f2ef] font-semibold">{h.method}</span>
                      <span className="text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                        {h.status} · {h.durationMs}ms
                      </span>
                    </div>
                    <p className="truncate text-[#4e635d] dark:text-[#8aa39c]">{h.url}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Builder + response */}
        <div className="lg:col-span-9 flex flex-col min-h-0 overflow-hidden">
          <form
            onSubmit={handleSend}
            className="p-4 flex items-center gap-2 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0"
          >
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="px-2.5 py-2 text-xs font-mono font-semibold rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
            >
              {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://api.example.com/resource"
              className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
            />
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              {loading ? 'Sending' : 'Send'}
            </button>
          </form>

          {/* Request details */}
          <div className="border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
            <div className="px-4 flex items-center gap-4 border-b border-[#d5e1dc] dark:border-[#213832]">
              {(['headers', 'body'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setReqTab(t)}
                  className={`py-2 text-xs font-medium capitalize border-b-2 cursor-pointer ${
                    reqTab === t
                      ? 'border-[#14b8a6] text-[#0f1f1b] dark:text-[#e6f2ef]'
                      : 'border-transparent text-[#4e635d] dark:text-[#8aa39c]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="p-4 max-h-44 overflow-y-auto">
              {reqTab === 'headers' ? (
                <div className="space-y-2">
                  {headers.map((row, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        value={row.key}
                        onChange={(e) =>
                          setHeaders((prev) => prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r)))
                        }
                        placeholder="Header name"
                        className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
                      />
                      <input
                        value={row.value}
                        onChange={(e) =>
                          setHeaders((prev) => prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)))
                        }
                        placeholder="Value"
                        className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
                      />
                      <button
                        onClick={() => setHeaders((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-[#4e635d] hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    onClick={() => setHeaders((prev) => [...prev, { key: '', value: '' }])}
                    className="flex items-center gap-1 text-xs text-[#0f766e] dark:text-[#2dd4bf] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Header
                  </button>
                </div>
              ) : (
                <textarea
                  rows={5}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
                />
              )}
            </div>
          </div>

          {/* Response pane */}
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="px-4 h-10 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
              <div className="flex items-center gap-4">
                {(['body', 'headers'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setResTab(t)}
                    className={`py-2 text-xs font-medium capitalize border-b-2 cursor-pointer ${
                      resTab === t
                        ? 'border-[#14b8a6] text-[#0f1f1b] dark:text-[#e6f2ef]'
                        : 'border-transparent text-[#4e635d] dark:text-[#8aa39c]'
                    }`}
                  >
                    Response {t}
                  </button>
                ))}
              </div>
              {response && (
                <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                  <span className={response.status < 400 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}>
                    {response.status} {response.statusText}
                  </span>
                  <span className="text-[#4e635d] dark:text-[#8aa39c]">{response.durationMs}ms</span>
                  <span className="text-[#4e635d] dark:text-[#8aa39c]">{(response.sizeBytes / 1024).toFixed(2)} KB</span>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-auto p-4">
              {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
              {!error && !response && (
                <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
                  Send a request to inspect status, timing, headers, and formatted response body.
                </p>
              )}
              {response && resTab === 'body' && (
                <pre className="font-mono text-xs whitespace-pre-wrap break-words text-[#0f1f1b] dark:text-[#e6f2ef]">
                  {formattedBody}
                </pre>
              )}
              {response && resTab === 'headers' && (
                <div className="divide-y divide-[#d5e1dc] dark:divide-[#213832] text-xs font-mono">
                  {Object.entries(response.headers).map(([k, v]) => (
                    <div key={k} className="py-1.5 grid grid-cols-3 gap-4">
                      <span className="text-[#4e635d] dark:text-[#8aa39c] truncate">{k}</span>
                      <span className="col-span-2 text-[#0f1f1b] dark:text-[#e6f2ef] break-all">{v}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
