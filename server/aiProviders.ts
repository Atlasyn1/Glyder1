import { GoogleGenAI } from '@google/genai';
import dns from 'node:dns/promises';
import net from 'node:net';

export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'groq' | 'openrouter' | 'custom';

export interface ByokAiConfig {
  provider: AiProviderId;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  useServerDefault?: boolean;
}

export interface AiAssistRequest {
  prompt: string;
  action?: string;
  filePath?: string;
  fileContent?: string;
  language?: string;
  diagnosticsSummary?: string;
  aiConfig?: ByokAiConfig;
}

const DEFAULT_MODELS: Record<AiProviderId, string> = {
  gemini: 'gemini-helium',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
  custom: 'gpt-4o-mini',
};

const SYSTEM_INSTRUCTION =
  'You are the integrated engineering assistant inside Glyder, a unified developer workspace. Provide crisp, accurate, production-grade code guidance. Use Markdown code blocks with language tags. Never suggest running destructive commands without warning the developer.';

function isPrivateOrLocalIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    return (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:192.168.') ||
      normalized.startsWith('::ffff:169.254.')
    );
  }
  return true;
}

async function validateCustomBaseUrl(rawUrl: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Custom API Base URL is not a valid URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Custom API Base URL must use http:// or https://.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Custom API Base URL cannot target localhost or internal hosts from the hosted server.');
  }
  if (net.isIP(hostname) && isPrivateOrLocalIp(hostname)) {
    throw new Error('Custom API Base URL cannot target private or loopback IP addresses.');
  }
  try {
    const addrs = await dns.lookup(hostname, { all: true });
    if (addrs.some((a) => isPrivateOrLocalIp(a.address))) {
      throw new Error('Custom API Base URL resolved to a private or restricted IP address.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted')) throw err;
    throw new Error(`Could not resolve custom API host "${hostname}".`);
  }
  return parsed.toString().replace(/\/+$/, '');
}

function resolveKeyAndModel(config?: ByokAiConfig): {
  provider: AiProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string;
} {
  const provider: AiProviderId =
    config?.provider && config.provider in DEFAULT_MODELS ? config.provider : 'gemini';
  const model = (config?.model || '').trim() || DEFAULT_MODELS[provider];
  const userKey = (config?.apiKey || '').trim();

  if (userKey) {
    return { provider, apiKey: userKey, model, baseUrl: config?.baseUrl };
  }

  if (provider === 'gemini' && (config?.useServerDefault !== false) && process.env.GEMINI_API_KEY) {
    return { provider: 'gemini', apiKey: process.env.GEMINI_API_KEY, model };
  }

  throw new Error(
    `No API key configured for ${provider.toUpperCase()}. Open Settings to add your own free API key (stored only in your browser).`,
  );
}

async function callProvider(
  resolved: { provider: AiProviderId; apiKey: string; model: string; baseUrl?: string },
  systemPrompt: string,
  userMessage: string,
): Promise<{ text: string; model: string }> {
  const { provider, apiKey, model } = resolved;

  if (provider === 'gemini') {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const interaction = await ai.interactions.create({
      model,
      system_instruction: systemPrompt,
      input: userMessage,
      store: false,
    });
    const text = interaction.output_text?.trim() || 'No response returned by Gemini.';
    return { text, model };
  }

  if (provider === 'anthropic') {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: systemPrompt,
        messages: [{ role: 'user', content: userMessage }],
      }),
      signal: AbortSignal.timeout(45000),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      error?: { message?: string };
      content?: Array<{ type?: string; text?: string }>;
    };
    if (!resp.ok) {
      throw new Error(data.error?.message || `Anthropic API error (${resp.status}).`);
    }
    const text =
      (data.content || [])
        .filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text)
        .join('\n')
        .trim() || 'No response returned by Anthropic.';
    return { text, model };
  }

  // OpenAI-compatible providers: openai, groq, openrouter, custom
  let endpoint = 'https://api.openai.com/v1/chat/completions';
  const extraHeaders: Record<string, string> = {};
  if (provider === 'groq') {
    endpoint = 'https://api.groq.com/openai/v1/chat/completions';
  } else if (provider === 'openrouter') {
    endpoint = 'https://openrouter.ai/api/v1/chat/completions';
    extraHeaders['X-Title'] = 'Glyder IDE';
  } else if (provider === 'custom') {
    if (!resolved.baseUrl) {
      throw new Error('Provide a Base URL for custom OpenAI-compatible providers.');
    }
    const safeBase = await validateCustomBaseUrl(resolved.baseUrl);
    endpoint = safeBase.endsWith('/chat/completions') ? safeBase : `${safeBase}/chat/completions`;
  }

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
    }),
    signal: AbortSignal.timeout(45000),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    error?: { message?: string };
    choices?: Array<{ message?: { content?: string } }>;
  };
  if (!resp.ok) {
    throw new Error(data.error?.message || `${provider} API error (${resp.status}).`);
  }
  const text = data.choices?.[0]?.message?.content?.trim() || 'No response returned by the provider.';
  return { text, model };
}

export async function runAiAssist(input: AiAssistRequest): Promise<{ text: string; model: string; provider: AiProviderId }> {
  const resolved = resolveKeyAndModel(input.aiConfig);
  const actionPrompts: Record<string, string> = {
    explain: 'Explain what this code does clearly and concisely, noting key functions and edge cases.',
    refactor: 'Suggest a cleaner, more maintainable refactor with concrete code examples.',
    bugs: 'Analyze this code for bugs, security issues, or subtle logic flaws and show fixes.',
    tests: 'Write clean, runnable unit tests covering normal cases and edge cases.',
    docs: 'Write concise technical documentation and docstrings for this code.',
    sql: 'Write clean, parameterized SQL for this request and briefly explain how it works.',
  };

  const directive = input.action ? actionPrompts[input.action] || '' : '';
  const diagBlock = input.diagnosticsSummary ? `\n\nReported errors:\n${input.diagnosticsSummary.slice(0, 3000)}` : '';
  const contextBlock =
    input.fileContent && input.filePath
      ? `\n\nActive file (${input.filePath}${input.language ? `, ${input.language}` : ''}):\n\`\`\`${input.language || ''}\n${input.fileContent.slice(0, 14000)}\n\`\`\``
      : '';

  const fullMessage = [directive, input.prompt.trim(), diagBlock, contextBlock].filter(Boolean).join('\n\n');
  const result = await callProvider(resolved, SYSTEM_INSTRUCTION, fullMessage);
  return { ...result, provider: resolved.provider };
}

export async function generateAutoFix(input: {
  filePath: string;
  fileContent: string;
  language?: string;
  errorMessage: string;
  errorLine?: number;
  aiConfig?: ByokAiConfig;
}): Promise<{ summary: string; patchedCode: string; model: string; provider: AiProviderId }> {
  const resolved = resolveKeyAndModel(input.aiConfig);
  const fixSystem =
    'You are an expert code repair tool inside Glyder IDE. Return ONLY valid JSON with keys "summary" (one short sentence explaining the fix) and "patchedCode" (the complete corrected file content). Do not wrap JSON in commentary outside the JSON object.';
  const lineHint = input.errorLine ? ` (around line ${input.errorLine})` : '';
  const prompt = [
    `Fix the following error in ${input.filePath}${lineHint}:`,
    input.errorMessage,
    '',
    'Current file content:',
    `\`\`\`${input.language || ''}`,
    input.fileContent.slice(0, 18000),
    '```',
  ].join('\n');

  const result = await callProvider(resolved, fixSystem, prompt);
  const raw = result.text.trim();

  // Extract JSON safely even if provider wrapped it in a ```json fence
  const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenceMatch ? fenceMatch[1] : raw).trim();
  let parsed: { summary?: string; patchedCode?: string } | null = null;
  try {
    parsed = JSON.parse(candidate) as { summary?: string; patchedCode?: string };
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        parsed = JSON.parse(candidate.slice(start, end + 1)) as { summary?: string; patchedCode?: string };
      } catch {
        parsed = null;
      }
    }
  }

  if (parsed && typeof parsed.patchedCode === 'string' && parsed.patchedCode.length > 0) {
    return {
      summary: typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : 'Proposed error fix.',
      patchedCode: parsed.patchedCode,
      model: result.model,
      provider: resolved.provider,
    };
  }

  // Fallback if model returned just a fenced code block
  const codeMatch = raw.match(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/);
  if (codeMatch && codeMatch[1]) {
    return {
      summary: 'Proposed fix based on the reported error.',
      patchedCode: codeMatch[1].replace(/\n$/, ''),
      model: result.model,
      provider: resolved.provider,
    };
  }

  throw new Error('The AI provider did not return a valid code patch. Try again or use a stronger coding model.');
}

export async function testAiConnection(aiConfig?: ByokAiConfig): Promise<{ ok: boolean; provider: AiProviderId; model: string; message: string }> {
  const resolved = resolveKeyAndModel(aiConfig);
  const result = await callProvider(
    resolved,
    'Reply with a single word: OK.',
    'Ping connection check.',
  );
  return {
    ok: true,
    provider: resolved.provider,
    model: result.model,
    message: `Connected to ${resolved.provider} (${result.model}).`,
  };
}
