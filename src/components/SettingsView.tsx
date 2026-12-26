import { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { AI_PROVIDERS, clearAiKey } from '../lib/aiStorage';
import type { AiProviderId, ByokAiConfig, EditorSettings } from '../types';

interface SettingsViewProps {
  settings: EditorSettings;
  onChange: (next: EditorSettings) => void;
  aiConfig: ByokAiConfig;
  hasServerDefault: boolean;
  onChangeAiConfig: (next: ByokAiConfig) => void;
}

export function SettingsView({
  settings,
  onChange,
  aiConfig,
  hasServerDefault,
  onChangeAiConfig,
}: SettingsViewProps) {
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const selectedProvider = AI_PROVIDERS.find((p) => p.id === aiConfig.provider) || AI_PROVIDERS[0];

  const handleProviderChange = (provider: AiProviderId) => {
    const meta = AI_PROVIDERS.find((p) => p.id === provider);
    setTestResult(null);
    onChangeAiConfig({
      ...aiConfig,
      provider,
      model: meta?.defaultModel || aiConfig.model,
    });
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.aiTest(aiConfig);
      setTestResult({ ok: true, text: res.message });
    } catch (err) {
      setTestResult({ ok: false, text: err instanceof Error ? err.message : 'Connection failed.' });
    } finally {
      setTesting(false);
    }
  };

  const exportJson = () => {
    // Never include the user's API key in exported settings JSON
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'glyder-settings.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Workspace Settings</h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">Appearance, editor behavior, and your own AI API key</p>
        </div>
        <button
          onClick={exportJson}
          className="px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer"
        >
          Export Settings JSON
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 max-w-2xl space-y-6">
        {/* BYOK AI Provider & Key */}
        <section className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0f766e] dark:text-[#2dd4bf]" />
                AI Provider &amp; API Key (Bring Your Own Key)
              </h2>
              <p className="text-xs text-[#4e635d] dark:text-[#8aa39c] mt-1 leading-relaxed">
                Your API key is saved only inside this browser and forwarded per request — never stored on the server, so Glyder stays completely free to publish and run.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">Provider</span>
              <select
                value={aiConfig.provider}
                onChange={(e) => handleProviderChange(e.target.value as AiProviderId)}
                className="w-full px-2.5 py-2 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
              >
                {AI_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <span className="block text-[11px] text-[#4e635d] dark:text-[#8aa39c]">{selectedProvider.hint}</span>
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">Model</span>
              <input
                value={aiConfig.model}
                onChange={(e) => onChangeAiConfig({ ...aiConfig, model: e.target.value })}
                placeholder={selectedProvider.defaultModel}
                className="w-full px-2.5 py-2 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
              />
            </label>
          </div>

          {aiConfig.provider === 'custom' && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">Custom Base URL</span>
              <input
                value={aiConfig.baseUrl || ''}
                onChange={(e) => onChangeAiConfig({ ...aiConfig, baseUrl: e.target.value })}
                placeholder="https://api.your-provider.com/v1"
                className="w-full px-2.5 py-2 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
              />
              <span className="block text-[11px] text-[#4e635d] dark:text-[#8aa39c]">
                Must be a public HTTPS/HTTP OpenAI-compatible endpoint.
              </span>
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">Your API Key</span>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={aiConfig.apiKey}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => {
                    setTestResult(null);
                    onChangeAiConfig({ ...aiConfig, apiKey: e.target.value });
                  }}
                  placeholder={selectedProvider.keyPlaceholder}
                  className="w-full pr-9 pl-2.5 py-2 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  title={showKey ? 'Hide key' : 'Show key'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#4e635d] hover:text-[#0f1f1b] dark:hover:text-[#e6f2ef] cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleTest()}
                className="px-3 py-2 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {testing ? 'Testing...' : 'Test Key'}
              </button>
              {aiConfig.apiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setTestResult(null);
                    onChangeAiConfig(clearAiKey(aiConfig));
                  }}
                  title="Remove saved key from this browser"
                  className="p-2 rounded border border-[#d5e1dc] dark:border-[#213832] text-[#4e635d] hover:text-red-500 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </label>

          {hasServerDefault && aiConfig.provider === 'gemini' && (
            <label className="flex items-center gap-2 text-xs text-[#374151] dark:text-[#c8ddd7] cursor-pointer">
              <input
                type="checkbox"
                checked={aiConfig.useServerDefault}
                onChange={(e) => onChangeAiConfig({ ...aiConfig, useServerDefault: e.target.checked })}
                className="accent-[#0f766e]"
              />
              <span>Fall back to host server Gemini key when no personal key is entered</span>
            </label>
          )}

          {testResult && (
            <p
              className={`text-xs flex items-center gap-1.5 ${
                testResult.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
              }`}
            >
              {testResult.ok && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
              <span>{testResult.text}</span>
            </p>
          )}
        </section>

        {/* Editor & Appearance */}
        <div className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] divide-y divide-[#d5e1dc] dark:divide-[#213832]">
          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">Color Theme</p>
              <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">Switch between deep pine dark and light sage themes</p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#ebf2ef] dark:bg-[#162622]">
              {(['light', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => onChange({ ...settings, theme: t })}
                  className={`px-3 py-1 text-xs rounded-md capitalize cursor-pointer ${
                    settings.theme === t
                      ? 'bg-white dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef] font-medium'
                      : 'text-[#4e635d] dark:text-[#8aa39c]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">Editor Font Size</p>
              <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">Monospace size in pixels</p>
            </div>
            <input
              type="number"
              min={11}
              max={22}
              value={settings.fontSize}
              onChange={(e) => onChange({ ...settings, fontSize: Number(e.target.value) || 13 })}
              className="w-20 px-2.5 py-1.5 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
            />
          </div>

          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">Tab Size</p>
              <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">Spaces per indentation level</p>
            </div>
            <select
              value={settings.tabSize}
              onChange={(e) => onChange({ ...settings, tabSize: Number(e.target.value) })}
              className="px-2.5 py-1.5 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
            >
              <option value={2}>2 spaces</option>
              <option value={4}>4 spaces</option>
            </select>
          </div>

          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">Word Wrap</p>
              <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">Wrap long lines inside the code editor</p>
            </div>
            <input
              type="checkbox"
              checked={settings.wordWrap}
              onChange={(e) => onChange({ ...settings, wordWrap: e.target.checked })}
              className="w-4 h-4 accent-[#0f766e] cursor-pointer"
            />
          </div>

          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">Auto Save</p>
              <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">Automatically write edits back to disk after pausing</p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoSave}
              onChange={(e) => onChange({ ...settings, autoSave: e.target.checked })}
              className="w-4 h-4 accent-[#0f766e] cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
