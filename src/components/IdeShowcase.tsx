import { useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  FileCode2,
  FolderOpen,
  Globe,
  Maximize2,
  Play,
  Send,
  Terminal,
  Webhook,
} from 'lucide-react';

type ShowcaseTab = 'editor' | 'browser' | 'api' | 'terminal';

interface IdeShowcaseProps {
  onLaunchIde: (initialView?: 'explorer' | 'projects' | 'runtimes' | 'database' | 'api') => void;
}

const SHOWCASE_TABS: Array<{ id: ShowcaseTab; label: string; icon: typeof FileCode2 }> = [
  { id: 'editor', label: 'Movable Editor', icon: FileCode2 },
  { id: 'browser', label: 'Glyder Browser', icon: Globe },
  { id: 'api', label: 'API Tester', icon: Webhook },
  { id: 'terminal', label: 'VS Code Terminal', icon: Terminal },
];

export function IdeShowcase({ onLaunchIde }: IdeShowcaseProps) {
  const [active, setActive] = useState<ShowcaseTab>('browser');

  return (
    <div className="space-y-5">
      {/* Mode selector tabs */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {SHOWCASE_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = active === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActive(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md border transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#0f766e] border-[#0f766e] text-white shadow-sm'
                  : 'bg-white dark:bg-[#101c19] border-[#d5e1dc] dark:border-[#213832] text-[#4e635d] dark:text-[#94a3b8] hover:border-[#14b8a6] hover:text-[#0f1f1b] dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Realistic Glyder IDE window frame */}
      <div className="rounded-xl border border-[#d5e1dc] dark:border-[#213832] bg-[#0b1412] text-[#e6f2ef] shadow-xl overflow-hidden">
        {/* Mock top window bar */}
        <div className="h-10 px-4 flex items-center justify-between border-b border-[#213832] bg-[#101c19]">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]/80" />
            <span className="ml-2 text-xs font-mono text-[#8aa39c]">
              glyder-workspace /{' '}
              {active === 'editor'
                ? 'src/App.tsx'
                : active === 'browser'
                ? 'preview://index.html'
                : active === 'api'
                ? 'api://tester'
                : 'zsh — bash'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onLaunchIde(active === 'api' ? 'api' : 'explorer')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer transition-colors"
          >
            Open live
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        {/* Dynamic interactive content area */}
        <div className="min-h-[310px] grid grid-cols-1 md:grid-cols-12">
          {active === 'editor' && (
            <>
              <aside className="md:col-span-3 border-b md:border-b-0 md:border-r border-[#213832] p-3 text-xs font-mono space-y-1.5 bg-[#0e1916]">
                <div className="flex items-center justify-between text-[10px] text-[#8aa39c] uppercase tracking-wider pb-1">
                  <span className="flex items-center gap-1.5">
                    <FolderOpen className="w-3 h-3" />
                    Explorer
                  </span>
                  <span className="text-[#2dd4bf]">Left ↔ Right</span>
                </div>
                {['index.html', 'styles.css', 'src/App.tsx', 'src/api.ts', 'package.json'].map((file, i) => (
                  <div
                    key={file}
                    className={`px-2 py-1 rounded flex items-center gap-1.5 ${
                      i === 2 ? 'bg-[#0f766e]/25 text-[#5eead4]' : 'text-[#94a3b8]'
                    }`}
                  >
                    <ChevronRight className="w-3 h-3 opacity-60" />
                    <span>{file}</span>
                  </div>
                ))}
              </aside>
              <div className="md:col-span-9 p-5 font-mono text-xs leading-relaxed overflow-x-auto bg-[#0b1412]">
                <div className="text-[#5c7870] mb-3">// Drag panel dividers to resize · Ctrl+F Find/Replace · Code Outline</div>
                <div className="space-y-1">
                  <p><span className="text-[#2dd4bf]">import</span> {'{ useState }'} <span className="text-[#2dd4bf]">from</span> <span className="text-[#fcd34d]">&apos;react&apos;</span>;</p>
                  <p className="pt-2"><span className="text-[#2dd4bf]">export function</span> <span className="text-[#60a5fa]">Greeting</span>() {'{'}</p>
                  <p className="pl-4"><span className="text-[#2dd4bf]">const</span> [count, setCount] = <span className="text-[#60a5fa]">useState</span>(<span className="text-[#f472b6]">0</span>);</p>
                  <p className="pl-4"><span className="text-[#2dd4bf]">return</span> (</p>
                  <p className="pl-8 text-[#c8ddd7]">&lt;<span className="text-[#2dd4bf]">button</span> onClick={'{() => setCount(c => c + 1)}'}&gt;</p>
                  <p className="pl-12 text-[#e6f2ef]">Launched {'{count}'} times with Glyder</p>
                  <p className="pl-8 text-[#c8ddd7]">&lt;/<span className="text-[#2dd4bf]">button</span>&gt;</p>
                  <p className="pl-4">);</p>
                  <p>{'}'}</p>
                </div>
                <div className="mt-6 pt-3 border-t border-[#213832] flex flex-wrap items-center gap-3 text-[11px] text-[#8aa39c]">
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <Play className="w-3 h-3" /> Instant HTML preview (zero 502)
                  </span>
                  <span>·</span>
                  <span>Auto-saved Time-Machine snapshots</span>
                </div>
              </div>
            </>
          )}

          {active === 'browser' && (
            <div className="md:col-span-12 flex flex-col">
              <div className="h-9 px-3 flex items-center gap-2 border-b border-[#213832] bg-[#0e1916] text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded bg-[#162622] text-[#2dd4bf]">index.html</span>
                <span className="px-2 py-0.5 rounded text-[#8aa39c]">api://tester</span>
                <div className="flex-1 px-2.5 py-0.5 rounded-full bg-[#0b1412] border border-[#213832] text-[#c8ddd7] truncate">
                  preview://my-app/index.html
                </div>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0f766e]/20 text-[#5eead4]">
                  <Maximize2 className="w-3 h-3" /> Full Screen
                </span>
              </div>
              <div className="flex-1 grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-[#213832]">
                <div className="md:col-span-7 p-6 flex flex-col justify-center bg-[#f7faf8] text-[#0f1f1b]">
                  <p className="text-[11px] font-mono text-[#0f766e] mb-1">LIVE SANDBOXED PREVIEW</p>
                  <h4 className="text-xl font-bold tracking-tight mb-2">Your app renders right here.</h4>
                  <p className="text-xs text-[#4e635d] mb-4 max-w-sm">
                    Desktop, Tablet, and Mobile viewports with live rotation, HTML snapshot export, and full-screen browser mode.
                  </p>
                  <div className="inline-flex w-fit items-center gap-2 px-3 py-1.5 rounded bg-[#0f766e] text-white text-xs font-medium">
                    Click Run → Opens Instantly
                  </div>
                </div>
                <div className="md:col-span-5 p-3 font-mono text-[11px] bg-[#0b1412] space-y-2">
                  <div className="flex items-center gap-2 text-[10px] text-[#8aa39c] border-b border-[#213832] pb-1.5">
                    <span className="text-[#2dd4bf]">Console (2)</span>
                    <span>Network (3)</span>
                    <span>API Tester</span>
                  </div>
                  <p className="text-[#c8ddd7]">› App mounted in 14ms</p>
                  <p className="text-emerald-400">200 GET /api/users · 84ms</p>
                  <p className="text-emerald-400">201 POST /api/tasks · 112ms</p>
                  <p className="text-[#8aa39c] pt-2 text-[10px]">Click any captured fetch() request to replay it in the API Tester.</p>
                </div>
              </div>
            </div>
          )}

          {active === 'api' && (
            <div className="md:col-span-12 p-4 flex flex-col gap-3 font-mono text-xs bg-[#0b1412]">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1.5 rounded bg-[#0f766e]/25 text-[#5eead4] font-semibold">GET</span>
                <div className="flex-1 px-3 py-1.5 rounded bg-[#101c19] border border-[#213832] text-[#e6f2ef] truncate">
                  https://api.github.com/repos/nodejs/node
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0f766e] text-white">
                  <Send className="w-3 h-3" /> Send
                </span>
              </div>
              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#213832] bg-[#101c19] p-3 space-y-1.5 text-[11px]">
                  <p className="text-[#8aa39c] text-[10px] uppercase tracking-wider">Headers &amp; Body</p>
                  <p><span className="text-[#2dd4bf]">Accept:</span> application/json</p>
                  <p><span className="text-[#2dd4bf]">Content-Type:</span> application/json</p>
                  <p className="text-[#5c7870] pt-2">Direct-fetch fallback keeps requests working even on static hosts.</p>
                </div>
                <div className="rounded-lg border border-[#213832] bg-[#0e1916] p-3 space-y-1 text-[11px]">
                  <div className="flex items-center justify-between pb-1 border-b border-[#213832]">
                    <span className="text-emerald-400 font-semibold">200 OK</span>
                    <span className="text-[#8aa39c]">118ms · 4.2 KB</span>
                  </div>
                  <pre className="text-[#c8ddd7] pt-1 whitespace-pre-wrap">{`{\n  "name": "node",\n  "language": "JavaScript",\n  "status": "ready"\n}`}</pre>
                </div>
              </div>
            </div>
          )}

          {active === 'terminal' && (
            <div className="md:col-span-12 p-5 font-mono text-xs bg-[#0b1412] space-y-2">
              <div className="flex items-center gap-2 pb-2 mb-2 border-b border-[#213832] text-[11px]">
                <span className="px-2 py-0.5 rounded bg-[#162622] text-[#2dd4bf]">Terminal 1</span>
                <span className="px-2 py-0.5 rounded text-[#8aa39c]">Terminal 2</span>
                <span className="ml-auto text-[#8aa39c]">Dock: Bottom ↔ Right · Maximize</span>
              </div>
              <p className="text-[#c8ddd7]"><span className="text-[#2dd4bf]">$</span> pip install node</p>
              <p className="text-emerald-400">✓ Node.js v22 runtime linked to workspace.</p>
              <p className="text-[#c8ddd7] pt-1"><span className="text-[#2dd4bf]">$</span> npx create-react-app my-app</p>
              <p className="text-[#8aa39c]">Creating React files: src/App.jsx, src/main.jsx, index.html, package.json...</p>
              <p className="text-emerald-400">✓ Ready! Click Run to preview instantly in Glyder Browser.</p>
              <p className="text-[#c8ddd7] pt-1"><span className="text-[#2dd4bf]">$</span> <span className="inline-block w-2 h-3.5 bg-[#2dd4bf] align-middle animate-pulse" /></p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
