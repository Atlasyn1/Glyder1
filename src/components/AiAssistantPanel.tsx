import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { KeyRound, Send, Trash2, Wand2 } from 'lucide-react';
import { api } from '../lib/api';
import { AI_PROVIDERS } from '../lib/aiStorage';
import type { ByokAiConfig, DiagnosticItem, OpenTab } from '../types';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
}

interface AiAssistantPanelProps {
  activeTab: OpenTab | null;
  aiConfig: ByokAiConfig;
  hasServerDefault: boolean;
  diagnostics: DiagnosticItem[];
  onOpenSettings: () => void;
  onAutoFixActive?: () => void;
}

export function AiAssistantPanel({
  activeTab,
  aiConfig,
  hasServerDefault,
  diagnostics,
  onOpenSettings,
  onAutoFixActive,
}: AiAssistantPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState('');
  const [includeFile, setIncludeFile] = useState(true);
  const [loading, setLoading] = useState(false);

  const providerMeta = AI_PROVIDERS.find((p) => p.id === aiConfig.provider);
  const hasUserKey = Boolean(aiConfig.apiKey.trim());
  const ready = hasUserKey || (aiConfig.provider === 'gemini' && aiConfig.useServerDefault && hasServerDefault);

  const send = async (text: string, action?: string) => {
    const clean = text.trim() || (action ? `${action} active file` : '');
    if (!clean || loading) return;

    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        text: action ? `${clean}${includeFile && activeTab ? ` (${activeTab.path})` : ''}` : clean,
      },
    ]);
    setPrompt('');
    setLoading(true);
    try {
      const diagSummary =
        diagnostics.length > 0
          ? diagnostics
              .slice(0, 6)
              .map((d) => `${d.file || 'project'}${d.line ? `:${d.line}` : ''} — ${d.message}`)
              .join('\n')
          : undefined;
      const res = await api.aiAssist({
        prompt: text,
        action,
        diagnosticsSummary: action === 'bugs' ? diagSummary : undefined,
        aiConfig,
        ...(includeFile && activeTab
          ? {
              filePath: activeTab.path,
              fileContent: activeTab.content,
              language: activeTab.language,
            }
          : {}),
      });
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: res.text }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Unable to reach AI provider.',
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#101c19]">
      <div className="px-3 py-2 border-b border-[#d5e1dc] dark:border-[#213832] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] truncate">
            {providerMeta?.label || aiConfig.provider}
          </p>
          <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] truncate font-mono">
            {ready ? `${aiConfig.model} · ${hasUserKey ? 'Your key' : 'Host default'}` : 'Add your own API key in Settings'}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={onOpenSettings}
            title="Configure API Key & Provider"
            className="flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer"
          >
            <KeyRound className="w-3 h-3" />
            {hasUserKey ? 'Key' : 'Add Key'}
          </button>
          {messages.length > 0 && (
            <button
              onClick={() => setMessages([])}
              title="Clear chat"
              className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Explicit consent context toggle */}
      <div className="px-3 py-2 border-b border-[#d5e1dc] dark:border-[#213832] flex items-center justify-between gap-2 text-[11px] shrink-0">
        <label className="flex items-center gap-2 text-[#374151] dark:text-[#c8ddd7] cursor-pointer min-w-0">
          <input
            type="checkbox"
            checked={includeFile}
            onChange={(e) => setIncludeFile(e.target.checked)}
            className="accent-[#0f766e]"
          />
          <span className="truncate">
            Share active file{activeTab ? `: ${activeTab.path.split('/').pop()}` : ''}
          </span>
        </label>
      </div>

      {/* Quick actions */}
      <div className="px-3 py-2 border-b border-[#d5e1dc] dark:border-[#213832] flex flex-wrap gap-1.5 shrink-0">
        {onAutoFixActive && activeTab && (
          <button
            disabled={loading}
            onClick={onAutoFixActive}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer disabled:opacity-50"
          >
            <Wand2 className="w-3 h-3" />
            Auto-Fix
          </button>
        )}
        {[
          { id: 'explain', label: 'Explain' },
          { id: 'refactor', label: 'Refactor' },
          { id: 'bugs', label: 'Find bugs' },
          { id: 'tests', label: 'Write tests' },
          { id: 'docs', label: 'Docs' },
        ].map((item) => (
          <button
            key={item.id}
            disabled={loading}
            onClick={() => void send('', item.id)}
            className="px-2 py-1 text-[11px] rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#374151] dark:text-[#c8ddd7] hover:border-[#14b8a6] transition-colors cursor-pointer disabled:opacity-50"
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {!ready && messages.length === 0 && (
          <div className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] p-3 text-xs space-y-2">
            <p className="font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">Bring your own API key</p>
            <p className="text-[#4e635d] dark:text-[#8aa39c] leading-relaxed">
              Glyder is free to host and use. Paste your own Gemini, Groq, OpenRouter, OpenAI, or Claude API key in Settings — it stays strictly in your browser.
            </p>
            <button
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer"
            >
              <KeyRound className="w-3 h-3" />
              Configure API Key
            </button>
          </div>
        )}
        {ready && messages.length === 0 && (
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c] leading-relaxed">
            Ask a question about your code, generate tests, explain an error, or click Auto-Fix to preview a one-click patch right in the editor. File contents are only sent when the share checkbox above is checked.
          </p>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            className={`text-xs leading-relaxed rounded-lg px-3 py-2 ${
              m.role === 'user'
                ? 'bg-[#0f766e]/10 text-[#0f1f1b] dark:text-[#e6f2ef] ml-4'
                : m.error
                ? 'bg-red-500/10 text-red-600 dark:text-red-400 mr-2'
                : 'bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] mr-2'
            }`}
          >
            {m.role === 'assistant' ? (
              <div className="prose prose-xs dark:prose-invert max-w-none [&_pre]:overflow-x-auto [&_pre]:p-2 [&_pre]:rounded [&_pre]:bg-[#0b1412] [&_pre]:text-[#e6f2ef] [&_code]:font-mono [&_code]:text-[11px]">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.text}</ReactMarkdown>
              </div>
            ) : (
              <p className="whitespace-pre-wrap">{m.text}</p>
            )}
          </div>
        ))}
        {loading && (
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">Generating response...</p>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(prompt);
        }}
        className="p-2.5 border-t border-[#d5e1dc] dark:border-[#213832] flex items-end gap-2 shrink-0"
      >
        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send(prompt);
            }
          }}
          placeholder="Ask about your code..."
          className="flex-1 resize-none px-2.5 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
        />
        <button
          type="submit"
          disabled={loading || !prompt.trim()}
          className="p-2 rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer shrink-0"
          title="Send message"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
