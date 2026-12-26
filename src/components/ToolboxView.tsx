import { useState } from 'react';

type ToolId = 'json' | 'regex' | 'base64' | 'url' | 'jwt' | 'hash' | 'uuid' | 'timestamp' | 'http';

const HTTP_STATUSES = [
  ['200', 'OK', 'Request succeeded.'],
  ['201', 'Created', 'New resource created.'],
  ['204', 'No Content', 'Success with empty body.'],
  ['301', 'Moved Permanently', 'Resource permanently relocated.'],
  ['400', 'Bad Request', 'Malformed syntax or invalid parameters.'],
  ['401', 'Unauthorized', 'Authentication required.'],
  ['403', 'Forbidden', 'Authenticated but not permitted.'],
  ['404', 'Not Found', 'Resource does not exist.'],
  ['409', 'Conflict', 'State conflict with current resource.'],
  ['429', 'Too Many Requests', 'Rate limit exceeded.'],
  ['500', 'Internal Server Error', 'Unhandled server failure.'],
  ['502', 'Bad Gateway', 'Invalid upstream response.'],
  ['503', 'Service Unavailable', 'Server temporarily overloaded or offline.'],
];

export function ToolboxView() {
  const [tool, setTool] = useState<ToolId>('json');
  const [input, setInput] = useState('{"product":"Glyder","modules":14,"offlineReady":true}');
  const [output, setOutput] = useState('');
  const [regexPattern, setRegexPattern] = useState('[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}');
  const [regexText, setRegexText] = useState('Contact team@chord.dev or support@example.org for access.');
  const [hashInput, setHashInput] = useState('Glyder');
  const [hashOut, setHashOut] = useState('');
  const [uuids, setUuids] = useState<string[]>([]);
  const [epoch, setEpoch] = useState(String(Math.floor(Date.now() / 1000)));

  const formatJson = () => {
    try {
      setOutput(JSON.stringify(JSON.parse(input), null, 2));
    } catch (err) {
      setOutput(`Invalid JSON: ${err instanceof Error ? err.message : 'parse error'}`);
    }
  };

  const computeSha256 = async () => {
    const encoded = new TextEncoder().encode(hashInput);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    setHashOut(hex);
  };

  const decodeJwt = (token: string) => {
    try {
      const parts = token.trim().split('.');
      if (parts.length < 2) return 'Enter a valid JWT (header.payload.signature).';
      const decodePart = (p: string) => JSON.stringify(JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))), null, 2);
      return `HEADER:\n${decodePart(parts[0])}\n\nPAYLOAD:\n${decodePart(parts[1])}`;
    } catch {
      return 'Unable to decode JWT. Verify base64url segments.';
    }
  };

  const regexMatches = (() => {
    try {
      const re = new RegExp(regexPattern, 'g');
      return Array.from(regexText.matchAll(re)).map((m) => m[0]);
    } catch {
      return null;
    }
  })();

  const tools: Array<{ id: ToolId; label: string }> = [
    { id: 'json', label: 'JSON Formatter' },
    { id: 'regex', label: 'Regex Tester' },
    { id: 'base64', label: 'Base64 Codec' },
    { id: 'url', label: 'URL Encoder' },
    { id: 'jwt', label: 'JWT Inspector' },
    { id: 'hash', label: 'SHA-256 Hash' },
    { id: 'uuid', label: 'UUID Generator' },
    { id: 'timestamp', label: 'Timestamp' },
    { id: 'http', label: 'HTTP Status' },
  ];

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Developer Toolbox</h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">Fast offline utilities built right into the workspace</p>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 divide-y md:divide-y-0 md:divide-x divide-[#d5e1dc] dark:divide-[#213832]">
        <aside className="md:col-span-3 p-3 bg-white dark:bg-[#101c19] overflow-y-auto space-y-1">
          {tools.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTool(t.id);
                setOutput('');
              }}
              className={`w-full text-left px-3 py-2 text-xs rounded transition-colors cursor-pointer ${
                tool === t.id
                  ? 'bg-[#0f766e]/12 text-[#0f766e] dark:text-[#2dd4bf] font-medium'
                  : 'text-[#374151] dark:text-[#c8ddd7] hover:bg-[#f7faf8] dark:hover:bg-[#162622]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </aside>

        <div className="md:col-span-9 p-6 overflow-y-auto space-y-4">
          {tool === 'json' && (
            <div className="space-y-3">
              <textarea
                rows={7}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="w-full p-3 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef]"
              />
              <div className="flex gap-2">
                <button
                  onClick={formatJson}
                  className="px-4 py-1.5 text-xs font-medium rounded bg-[#0f766e] text-white cursor-pointer"
                >
                  Format &amp; Validate
                </button>
                <button
                  onClick={() => {
                    try {
                      setOutput(JSON.stringify(JSON.parse(input)));
                    } catch {
                      setOutput('Invalid JSON');
                    }
                  }}
                  className="px-4 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] text-[#0f1f1b] dark:text-[#e6f2ef] cursor-pointer"
                >
                  Minify
                </button>
              </div>
              {output && (
                <pre className="p-3 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef] overflow-x-auto">
                  {output}
                </pre>
              )}
            </div>
          )}

          {tool === 'regex' && (
            <div className="space-y-3">
              <label className="block text-xs text-[#4e635d] dark:text-[#8aa39c]">Pattern</label>
              <input
                value={regexPattern}
                onChange={(e) => setRegexPattern(e.target.value)}
                className="w-full px-3 py-2 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef]"
              />
              <label className="block text-xs text-[#4e635d] dark:text-[#8aa39c]">Test Text</label>
              <textarea
                rows={4}
                value={regexText}
                onChange={(e) => setRegexText(e.target.value)}
                className="w-full p-3 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef]"
              />
              <div className="p-3 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-xs font-mono">
                {regexMatches === null
                  ? 'Invalid regular expression'
                  : regexMatches.length === 0
                  ? 'No matches'
                  : `Matches (${regexMatches.length}): ${regexMatches.join(', ')}`}
              </div>
            </div>
          )}

          {tool === 'base64' && (
            <div className="space-y-3">
              <textarea
                rows={5}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="w-full p-3 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef]"
              />
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    try {
                      setOutput(btoa(input));
                    } catch {
                      setOutput('Encoding error');
                    }
                  }}
                  className="px-4 py-1.5 text-xs font-medium rounded bg-[#0f766e] text-white cursor-pointer"
                >
                  Encode
                </button>
                <button
                  onClick={() => {
                    try {
                      setOutput(atob(input));
                    } catch {
                      setOutput('Invalid Base64 input');
                    }
                  }}
                  className="px-4 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] text-[#0f1f1b] dark:text-[#e6f2ef] cursor-pointer"
                >
                  Decode
                </button>
              </div>
              {output && (
                <pre className="p-3 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] break-all whitespace-pre-wrap">
                  {output}
                </pre>
              )}
            </div>
          )}

          {tool === 'url' && (
            <div className="space-y-3">
              <textarea
                rows={4}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="w-full p-3 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef]"
              />
              <div className="flex gap-2">
                <button
                  onClick={() => setOutput(encodeURIComponent(input))}
                  className="px-4 py-1.5 text-xs font-medium rounded bg-[#0f766e] text-white cursor-pointer"
                >
                  URL Encode
                </button>
                <button
                  onClick={() => {
                    try {
                      setOutput(decodeURIComponent(input));
                    } catch {
                      setOutput('Invalid URL encoding');
                    }
                  }}
                  className="px-4 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] text-[#0f1f1b] dark:text-[#e6f2ef] cursor-pointer"
                >
                  URL Decode
                </button>
              </div>
              {output && (
                <pre className="p-3 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] break-all whitespace-pre-wrap">
                  {output}
                </pre>
              )}
            </div>
          )}

          {tool === 'jwt' && (
            <div className="space-y-3">
              <textarea
                rows={4}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Paste a JWT token..."
                className="w-full p-3 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef]"
              />
              <button
                onClick={() => setOutput(decodeJwt(input))}
                className="px-4 py-1.5 text-xs font-medium rounded bg-[#0f766e] text-white cursor-pointer"
              >
                Decode Payload
              </button>
              {output && (
                <pre className="p-3 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] whitespace-pre-wrap">
                  {output}
                </pre>
              )}
            </div>
          )}

          {tool === 'hash' && (
            <div className="space-y-3">
              <input
                value={hashInput}
                onChange={(e) => setHashInput(e.target.value)}
                className="w-full px-3 py-2 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef]"
              />
              <button
                onClick={() => void computeSha256()}
                className="px-4 py-1.5 text-xs font-medium rounded bg-[#0f766e] text-white cursor-pointer"
              >
                Compute SHA-256
              </button>
              {hashOut && (
                <div className="p-3 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] break-all">
                  {hashOut}
                </div>
              )}
            </div>
          )}

          {tool === 'uuid' && (
            <div className="space-y-3">
              <button
                onClick={() =>
                  setUuids(Array.from({ length: 5 }, () => crypto.randomUUID()))
                }
                className="px-4 py-1.5 text-xs font-medium rounded bg-[#0f766e] text-white cursor-pointer"
              >
                Generate 5 UUID v4 Values
              </button>
              {uuids.length > 0 && (
                <div className="p-3 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] font-mono text-xs space-y-1.5">
                  {uuids.map((u) => (
                    <div key={u}>{u}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tool === 'timestamp' && (
            <div className="space-y-3">
              <input
                value={epoch}
                onChange={(e) => setEpoch(e.target.value)}
                className="w-64 px-3 py-2 font-mono text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef]"
              />
              <div className="p-4 rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] font-mono text-xs space-y-1">
                <div>UTC: {Number.isFinite(Number(epoch)) ? new Date(Number(epoch) * 1000).toUTCString() : 'Invalid'}</div>
                <div>ISO: {Number.isFinite(Number(epoch)) ? new Date(Number(epoch) * 1000).toISOString() : 'Invalid'}</div>
                <div>Local: {Number.isFinite(Number(epoch)) ? new Date(Number(epoch) * 1000).toLocaleString() : 'Invalid'}</div>
              </div>
            </div>
          )}

          {tool === 'http' && (
            <div className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-hidden">
              <table className="w-full text-left text-xs">
                <tbody className="divide-y divide-[#d5e1dc] dark:divide-[#213832]">
                  {HTTP_STATUSES.map(([code, name, desc]) => (
                    <tr key={code}>
                      <td className="py-2 px-4 font-mono font-semibold text-[#0f766e] dark:text-[#2dd4bf] w-16 tabular-nums">
                        {code}
                      </td>
                      <td className="py-2 px-4 font-medium text-[#0f1f1b] dark:text-[#e6f2ef] w-44">
                        {name}
                      </td>
                      <td className="py-2 px-4 text-[#4e635d] dark:text-[#8aa39c]">{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
