import type { AiProviderId, ByokAiConfig } from '../types';

const STORAGE_KEY = 'glyder.aiConfig';

export interface ProviderMeta {
  id: AiProviderId;
  label: string;
  defaultModel: string;
  hint: string;
  keyPlaceholder: string;
}

export const AI_PROVIDERS: ProviderMeta[] = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-helium',
    hint: 'Generous free tier via Google AI Studio keys',
    keyPlaceholder: 'AIza...',
  },
  {
    id: 'groq',
    label: 'Groq',
    defaultModel: 'llama-3.3-70b-versatile',
    hint: 'Fast free tier API for Llama & open models',
    keyPlaceholder: 'gsk_...',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    hint: 'Access many free & paid models with one key',
    keyPlaceholder: 'sk-or-...',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    hint: 'Uses your own OpenAI billing account',
    keyPlaceholder: 'sk-...',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    defaultModel: 'claude-3-5-haiku-latest',
    hint: 'Uses your own Anthropic API key',
    keyPlaceholder: 'sk-ant-...',
  },
  {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    defaultModel: 'gpt-4o-mini',
    hint: 'Any public HTTPS OpenAI-compatible endpoint',
    keyPlaceholder: 'Bearer key...',
  },
];

export const DEFAULT_AI_CONFIG: ByokAiConfig = {
  provider: 'gemini',
  apiKey: '',
  model: 'gemini-helium',
  baseUrl: '',
  useServerDefault: true,
};

export function loadAiConfig(): ByokAiConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AI_CONFIG;
    const parsed = JSON.parse(raw) as Partial<ByokAiConfig>;
    const provider = AI_PROVIDERS.some((p) => p.id === parsed.provider) ? (parsed.provider as AiProviderId) : 'gemini';
    const fallbackModel = AI_PROVIDERS.find((p) => p.id === provider)?.defaultModel || 'gemini-helium';
    return {
      provider,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model : fallbackModel,
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '',
      useServerDefault: typeof parsed.useServerDefault === 'boolean' ? parsed.useServerDefault : true,
    };
  } catch {
    return DEFAULT_AI_CONFIG;
  }
}

export function saveAiConfig(config: ByokAiConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function clearAiKey(config: ByokAiConfig): ByokAiConfig {
  const next = { ...config, apiKey: '' };
  saveAiConfig(next);
  return next;
}
