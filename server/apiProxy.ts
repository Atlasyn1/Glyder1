import net from 'node:net';
import dns from 'node:dns/promises';

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::' || normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
    return true;
  }
  if (normalized.startsWith('::ffff:')) {
    return isPrivateIp(normalized.slice(7));
  }
  return false;
}

export async function proxyApiRequest(input: {
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  headers: Record<string, string>;
  body: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(input.url);
  } catch {
    throw new Error('Enter a valid absolute URL starting with https:// or http://.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported.');
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private and loopback hosts are blocked by workspace request policy.');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Private and loopback IP addresses are blocked.');
    }
  } else {
    const records = await dns.lookup(host, { all: true });
    for (const rec of records) {
      if (isPrivateIp(rec.address)) {
        throw new Error('Destination resolves to a private network address and was blocked.');
      }
    }
  }

  const allowedMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
  const method = input.method.toUpperCase();
  if (!allowedMethods.has(method)) {
    throw new Error(`Unsupported HTTP method: ${method}`);
  }

  const cleanHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.headers || {})) {
    if (!k.trim()) continue;
    const lower = k.toLowerCase();
    if (lower === 'host' || lower === 'connection' || lower === 'content-length') continue;
    cleanHeaders[k.trim()] = String(v);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  const start = Date.now();

  try {
    const response = await fetch(parsed.toString(), {
      method,
      headers: cleanHeaders,
      body: ['GET', 'HEAD'].includes(method) ? undefined : input.body || undefined,
      signal: controller.signal,
      redirect: 'manual',
    });

    const text = await response.text();
    const resHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      resHeaders[key] = value;
    });

    return {
      status: response.status,
      statusText: response.statusText,
      durationMs: Date.now() - start,
      sizeBytes: Buffer.byteLength(text, 'utf-8'),
      headers: resHeaders,
      body: text.slice(0, 250_000),
    };
  } finally {
    clearTimeout(timeout);
  }
}
