import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  Menu,
  Moon,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { detectBackendMode } from '../lib/api';
import {
  triggerStaticDesktopBundleDownload,
  triggerStaticLauncherDownload,
} from '../lib/localEngine';
import type { RuntimeInfo } from '../types';

type TargetOs = 'windows' | 'macos' | 'linux';

interface HomePageProps {
  theme: 'dark' | 'light';
  runtimes: RuntimeInfo[];
  onToggleTheme: () => void;
  onLaunchIde: (initialView?: 'explorer' | 'projects' | 'runtimes' | 'database' | 'api') => void;
}

const SOLUTIONS = [
  {
    num: '01',
    title: 'Code, preview, and console in one window',
    problem: 'Constantly switching between an editor, Chrome DevTools, and separate error logs.',
    outcome: 'Edit HTML, CSS, and JavaScript beside a sandboxed live preview. Click any logged browser error to jump straight to the source file.',
  },
  {
    num: '02',
    title: 'Universal multi-language execution',
    problem: 'Hunting down scattered terminals, compiler flags, and missing runtime paths for every project.',
    outcome: 'Run JavaScript, TypeScript, Python, C, C++, Java, Go, Rust, PHP, Ruby, SQL, JSON, and Bash from one Run button with real host detection.',
  },
  {
    num: '03',
    title: 'Built-in API Studio & SQLite Database',
    problem: 'Installing separate HTTP clients and SQL GUIs just to verify an endpoint or inspect a table.',
    outcome: 'Send HTTP requests with headers, payloads, and formatted JSON responses, or query local SQLite databases with schema inspection and CSV export.',
  },
  {
    num: '04',
    title: 'Integrated Git, Tests, Diagrams & AI',
    problem: 'Fragmented workflows across source control GUIs, test runners, whiteboard tools, and documentation.',
    outcome: 'Stage commits and view diffs, run unit tests, draw architecture diagrams saved in the repo, and ask a consent-gated AI coding assistant.',
  },
];

const OS_META: Record<TargetOs, { label: string; archive: string; launcher: string; requirement: string; note: string }> = {
  windows: {
    label: 'Windows',
    archive: 'glyder-desktop-windows.tar.gz',
    launcher: 'Glyder-Launcher.bat',
    requirement: 'Windows 10 or 11 (x64 / ARM64)',
    note: 'Includes Electron desktop wrapper, launch-windows.bat, and electron-builder config to produce a native .exe installer.',
  },
  macos: {
    label: 'macOS',
    archive: 'glyder-desktop-macos.tar.gz',
    launcher: 'Glyder-Launcher.command',
    requirement: 'macOS 12+ (Apple Silicon & Intel)',
    note: 'Includes Electron desktop wrapper, launch-macos.command, and electron-builder config to package a native .dmg.',
  },
  linux: {
    label: 'Linux',
    archive: 'glyder-desktop-linux.tar.gz',
    launcher: 'glyder.desktop',
    requirement: 'Ubuntu, Fedora, Arch, Debian (64-bit)',
    note: 'Includes Electron desktop wrapper, launch-linux.sh, and electron-builder config for AppImage and .deb packages.',
  },
};

const LANGUAGES = [
  { id: 'node', name: 'JavaScript', ext: '.js / .mjs', mode: 'Node.js runtime' },
  { id: 'node', name: 'TypeScript', ext: '.ts / .tsx', mode: 'Node strip-types' },
  { id: 'python3', name: 'Python', ext: '.py', mode: 'Python 3 + unittest' },
  { id: 'gcc', name: 'C', ext: '.c', mode: 'GCC native compile' },
  { id: 'g++', name: 'C++', ext: '.cpp', mode: 'G++ C++17 compile' },
  { id: 'java', name: 'Java', ext: '.java', mode: 'JDK / Maven' },
  { id: 'go', name: 'Go', ext: '.go', mode: 'go run' },
  { id: 'rustc', name: 'Rust', ext: '.rs', mode: 'rustc native binary' },
  { id: 'php', name: 'PHP', ext: '.php', mode: 'PHP CLI' },
  { id: 'ruby', name: 'Ruby', ext: '.rb', mode: 'Ruby interpreter' },
  { id: 'sql', name: 'SQL', ext: '.sql', mode: 'Built-in SQLite' },
  { id: 'html', name: 'HTML / CSS', ext: '.html / .css', mode: 'Live Browser Preview' },
];

export function HomePage({ theme, runtimes, onToggleTheme, onLaunchIde }: HomePageProps) {
  const [selectedOs, setSelectedOs] = useState<TargetOs>(() => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
    if (ua.includes('mac')) return 'macos';
    if (ua.includes('linux')) return 'linux';
    return 'windows';
  });
  const [downloadedMsg, setDownloadedMsg] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [archImgFailed, setArchImgFailed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const osInfo = OS_META[selectedOs];
  const installedCount = runtimes.filter((r) => r.installed).length;

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const triggerDownload = async (kind: 'desktop' | 'launcher') => {
    const mode = await detectBackendMode();
    if (mode === 'static') {
      const name =
        kind === 'desktop'
          ? triggerStaticDesktopBundleDownload(selectedOs)
          : triggerStaticLauncherDownload(selectedOs);
      setDownloadedMsg(`Downloaded ${name}`);
      window.setTimeout(() => setDownloadedMsg(''), 4000);
      return;
    }

    const url = `/api/download/${kind}?os=${selectedOs}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = kind === 'desktop' ? `glyder-ide-${selectedOs}.zip` : osInfo.launcher;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setDownloadedMsg(
      kind === 'desktop'
        ? `Downloading glyder-ide-${selectedOs}.zip`
        : `Downloading ${osInfo.launcher}`,
    );
    window.setTimeout(() => setDownloadedMsg(''), 4000);
  };

  return (
    <div className="h-screen w-screen overflow-y-auto scroll-smooth bg-[#f7faf8] dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef]">
      {/* Strict 3-zone Top Bar Contract with Mobile Drawer */}
      <header className="sticky top-0 z-30 h-16 border-b border-[#d5e1dc] dark:border-[#213832] bg-white/95 dark:bg-[#0b1412]/95 backdrop-blur">
        <div className="max-w-[1200px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 md:gap-8">
          <button
            onClick={() => scrollToSection('top')}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0f1f1b] dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-9 h-9 shrink-0 flex items-center justify-center">
              <img
                src={`${import.meta.env.BASE_URL}assets/glyder-logo.png`}
                alt="Glyder logo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </span>
            <span>Glyder</span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4e635d] dark:text-[#94a3b8]">
            <button onClick={() => scrollToSection('features')} className="hover:text-[#0f1f1b] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              Features
            </button>
            <button onClick={() => scrollToSection('languages')} className="hover:text-[#0f1f1b] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              Languages
            </button>
            <button onClick={() => scrollToSection('workflow')} className="hover:text-[#0f1f1b] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              Workflow
            </button>
            <button onClick={() => scrollToSection('download')} className="hover:text-[#0f1f1b] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              Download
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onLaunchIde('explorer')}
              className="px-3.5 sm:px-4 py-2 text-xs font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d625b] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Live IDE
            </button>
            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 rounded-md border border-[#d5e1dc] dark:border-[#213832] text-[#0f1f1b] dark:text-[#e6f2ef] hover:bg-[#eef4f1] dark:hover:bg-[#162622] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile slide-down navigation drawer */}
        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] px-4 py-3 flex flex-col gap-1 shadow-lg">
            {[
              { id: 'features', label: 'Features' },
              { id: 'languages', label: 'Languages' },
              { id: 'workflow', label: 'Workflow' },
              { id: 'download', label: 'Download' },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => scrollToSection(item.id)}
                className="w-full text-left px-3 py-2.5 text-sm font-medium rounded-md text-[#0f1f1b] dark:text-[#e6f2ef] hover:bg-[#eef4f1] dark:hover:bg-[#162622] cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}
      </header>

      <main id="top">
        {/* Hero */}
        <section className="max-w-[1200px] mx-auto px-6 pt-16 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#0f766e] dark:text-[#2dd4bf] mb-4">
                A Chord product · Independent developer workspace
              </p>
              <h1
                className="font-bold tracking-tight text-[#0f1f1b] dark:text-white leading-[1.08] mb-5"
                style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.6rem)', textWrap: 'balance' }}
              >
                Your entire development world. One workspace.
              </h1>
              <p className="text-base leading-relaxed text-[#4e635d] dark:text-[#94a3b8] max-w-xl mb-8">
                Stop jumping between a code editor, browser console, terminal, HTTP client, SQL viewer, and Git app. Glyder combines editing, multi-language execution, live preview, debugging, APIs, databases, and diagrams in one downloadable environment.
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  onClick={() => scrollToSection('download')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d625b] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download for {osInfo.label}
                </button>
                <button
                  onClick={() => onLaunchIde('explorer')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Launch Web IDE
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-5 text-xs text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                Windows, macOS, and Linux · {installedCount > 0 ? `${installedCount} runtimes detected live on this host` : 'Cross-platform toolchain support'}
              </p>
            </div>

            <div className="lg:col-span-6 flex items-stretch">
              {!heroImgFailed ? (
                <div className="w-full rounded-xl overflow-hidden border border-[#d5e1dc] dark:border-[#213832] bg-[#eef4f1] dark:bg-[#101c19]">
                  <img
                    src="/src/assets/images/glyder_hero_desk_1798268318752.jpg"
                    alt="Bright sunlit Glyder developer desk with widescreen monitor, cream and pine mechanical keyboard, and notebook"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover min-h-[280px]"
                  />
                </div>
              ) : (
                <div className="w-full min-h-[280px] rounded-xl border border-[#d5e1dc] dark:border-[#213832] bg-gradient-to-br from-[#eef4f1] to-[#dcebe4] dark:from-[#101c19] dark:to-[#123029] flex flex-col items-center justify-center p-8 text-center">
                  <Terminal className="w-10 h-10 text-[#0f766e] dark:text-[#2dd4bf] mb-3" />
                  <p className="text-sm font-semibold text-[#0f1f1b] dark:text-white">Glyder Desktop Workspace</p>
                  <p className="text-xs text-[#4e635d] dark:text-[#94a3b8] mt-1">Editor · Terminal · Browser · API · SQLite</p>
                </div>
              )}
            </div>
          </div>

          {/* Full-width workspace summary strip */}
          <div className="mt-14 pt-8 border-t border-[#d5e1dc] dark:border-[#213832] grid grid-cols-2 md:grid-cols-4 gap-8">
            <div>
              <p className="font-mono text-2xl font-semibold text-[#0f1f1b] dark:text-white tabular-nums">14</p>
              <p className="text-xs text-[#4e635d] dark:text-[#8aa39c] mt-1">Integrated developer studios</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-[#0f1f1b] dark:text-white tabular-nums">12+</p>
              <p className="text-xs text-[#4e635d] dark:text-[#8aa39c] mt-1">Runnable languages &amp; compilers</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-[#0f1f1b] dark:text-white tabular-nums">3</p>
              <p className="text-xs text-[#4e635d] dark:text-[#8aa39c] mt-1">Desktop OS packages (Win, Mac, Linux)</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-[#0f1f1b] dark:text-white tabular-nums">SQLite</p>
              <p className="text-xs text-[#4e635d] dark:text-[#8aa39c] mt-1">Built-in local relational database</p>
            </div>
          </div>
        </section>

        {/* Core Solutions */}
        <section id="features" className="border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19]">
          <div className="max-w-[1200px] mx-auto px-6 py-20">
            <div className="max-w-2xl mb-14">
              <h2 className="text-3xl font-bold tracking-tight text-[#0f1f1b] dark:text-white mb-3">
                Built to remove daily developer friction
              </h2>
              <p className="text-sm text-[#4e635d] dark:text-[#94a3b8] leading-relaxed">
                Every module inside Glyder solves a real interruption in the edit-run-debug loop without adding clutter or fake telemetry.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
              <div className="lg:col-span-7 divide-y divide-[#d5e1dc] dark:divide-[#213832] border-y border-[#d5e1dc] dark:border-[#213832]">
                {SOLUTIONS.map((item) => (
                  <div key={item.num} className="py-6 grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <span className="sm:col-span-2 font-mono text-xs text-[#4e635d] dark:text-[#8aa39c] tabular-nums pt-0.5">
                      {item.num}.
                    </span>
                    <div className="sm:col-span-10 space-y-2">
                      <h3 className="text-base font-semibold text-[#0f1f1b] dark:text-white">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
                        Pain point: {item.problem}
                      </p>
                      <p className="text-sm text-[#374151] dark:text-[#c8ddd7] leading-relaxed">
                        {item.outcome}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-5">
                {!archImgFailed ? (
                  <div className="rounded-xl overflow-hidden border border-[#d5e1dc] dark:border-[#213832] bg-[#eef4f1] dark:bg-[#0b1412]">
                    <img
                      src="/src/assets/images/glyder_studio_craft_1798268319065.jpg"
                      alt="Minimalist pine, cream, and brass developer desk tools on pale sage stone"
                      referrerPolicy="no-referrer"
                      onError={() => setArchImgFailed(true)}
                      className="w-full h-auto object-cover"
                    />
                  </div>
                ) : null}
                <div className="mt-6 flex flex-wrap gap-3 text-xs">
                  <button
                    onClick={() => onLaunchIde('database')}
                    className="inline-flex items-center gap-1.5 text-[#0f766e] dark:text-[#2dd4bf] font-medium hover:underline cursor-pointer"
                  >
                    Try Database Studio <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[#4e635d]">·</span>
                  <button
                    onClick={() => onLaunchIde('api')}
                    className="inline-flex items-center gap-1.5 text-[#0f766e] dark:text-[#2dd4bf] font-medium hover:underline cursor-pointer"
                  >
                    Try API Studio <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[#4e635d]">·</span>
                  <button
                    onClick={() => onLaunchIde('runtimes')}
                    className="inline-flex items-center gap-1.5 text-[#0f766e] dark:text-[#2dd4bf] font-medium hover:underline cursor-pointer"
                  >
                    Inspect Host Runtimes <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Languages Matrix */}
        <section id="languages" className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="text-3xl font-bold tracking-tight text-[#0f1f1b] dark:text-white mb-2">
                Multi-language editor &amp; runner
              </h2>
              <p className="text-sm text-[#4e635d] dark:text-[#94a3b8]">
                Real compiler and interpreter checks pulled directly from the host environment—no simulated output.
              </p>
            </div>
            <button
              onClick={() => onLaunchIde('runtimes')}
              className="text-xs font-medium text-[#0f766e] dark:text-[#2dd4bf] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Runtime Manager →
            </button>
          </div>

          <div className="rounded-xl border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#d5e1dc] dark:border-[#213832] text-xs text-[#4e635d] dark:text-[#8aa39c]">
                  <th className="py-3 px-5 font-medium">Language</th>
                  <th className="py-3 px-5 font-medium">Extensions</th>
                  <th className="py-3 px-5 font-medium">Execution Engine</th>
                  <th className="py-3 px-5 font-medium">Live Host Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d5e1dc] dark:divide-[#213832]">
                {LANGUAGES.map((lang) => {
                  const builtin = lang.id === 'sql' || lang.id === 'html';
                  const rt = runtimes.find((r) => r.id === lang.id);
                  const ready = builtin || Boolean(rt?.installed);
                  return (
                    <tr key={lang.name} className="hover:bg-[#f7faf8] dark:hover:bg-[#162622]">
                      <td className="py-3 px-5 font-medium text-[#0f1f1b] dark:text-white">{lang.name}</td>
                      <td className="py-3 px-5 font-mono text-xs text-[#4e635d] dark:text-[#8aa39c]">{lang.ext}</td>
                      <td className="py-3 px-5 text-xs text-[#374151] dark:text-[#c8ddd7]">{lang.mode}</td>
                      <td className="py-3 px-5 text-xs">
                        {ready ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {builtin ? 'Built-in ready' : rt?.version || 'Installed'}
                          </span>
                        ) : (
                          <span className="text-[#4e635d] dark:text-[#8aa39c]">
                            Editor ready · install hint provided on Run
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Workflow */}
        <section id="workflow" className="border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19]">
          <div className="max-w-[1200px] mx-auto px-6 py-20 grid grid-cols-1 md:grid-cols-3 gap-10">
            <div>
              <p className="font-mono text-xs text-[#0f766e] dark:text-[#2dd4bf] mb-2">Step 1</p>
              <h3 className="text-base font-semibold text-[#0f1f1b] dark:text-white mb-2">
                Open or scaffold a project
              </h3>
              <p className="text-sm text-[#4e635d] dark:text-[#94a3b8] leading-relaxed">
                Start from Web, Node.js, Python, Java, or C++ templates. Glyder initializes files, project metadata, and Git right away.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#0f766e] dark:text-[#2dd4bf] mb-2">Step 2</p>
              <h3 className="text-base font-semibold text-[#0f1f1b] dark:text-white mb-2">
                Edit, format, run, and inspect
              </h3>
              <p className="text-sm text-[#4e635d] dark:text-[#94a3b8] leading-relaxed">
                Write with multi-tab CodeMirror 6 highlighting and formatting, click Run for real execution, and inspect output alongside browser logs.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#0f766e] dark:text-[#2dd4bf] mb-2">Step 3</p>
              <h3 className="text-base font-semibold text-[#0f1f1b] dark:text-white mb-2">
                Test, diagram, and commit
              </h3>
              <p className="text-sm text-[#4e635d] dark:text-[#94a3b8] leading-relaxed">
                Verify endpoints in API Studio, query SQLite tables, sketch system architecture, run unit tests, and commit diffs without switching apps.
              </p>
            </div>
          </div>
        </section>

        {/* Download Section */}
        <section id="download" className="max-w-[1200px] mx-auto px-6 py-24">
          <div className="rounded-xl border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] p-8 md:p-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#d5e1dc] dark:border-[#213832]">
              <div className="max-w-xl">
                <h2 className="text-3xl font-bold tracking-tight text-[#0f1f1b] dark:text-white mb-2">
                  Download Glyder Desktop
                </h2>
                <p className="text-sm text-[#4e635d] dark:text-[#94a3b8] leading-relaxed">
                  Grab the standalone Electron desktop package or a lightweight quick-launcher for your operating system, or run the full IDE immediately in your browser.
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#ebf2ef] dark:bg-[#162622] shrink-0 w-fit">
                {(['windows', 'macos', 'linux'] as const).map((os) => (
                  <button
                    key={os}
                    onClick={() => setSelectedOs(os)}
                    className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      selectedOs === os
                        ? 'bg-white dark:bg-[#0b1412] text-[#0f1f1b] dark:text-white shadow-sm'
                        : 'text-[#4e635d] dark:text-[#8aa39c] hover:text-[#0f1f1b] dark:hover:text-white'
                    }`}
                  >
                    {OS_META[os].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-8 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
              <div className="md:col-span-7 space-y-3">
                <h3 className="text-lg font-semibold text-[#0f1f1b] dark:text-white flex items-center gap-2.5">
                  <span className="w-8 h-8 shrink-0 flex items-center justify-center">
                    <img
                      src={`${import.meta.env.BASE_URL}assets/glyder-logo.png`}
                      alt="Glyder icon"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </span>
                  <span>Glyder Desktop for {osInfo.label}</span>
                </h3>
                <p className="text-xs font-mono text-[#4e635d] dark:text-[#8aa39c]">
                  {osInfo.requirement} · {osInfo.archive}
                </p>
                <p className="text-sm text-[#374151] dark:text-[#c8ddd7] leading-relaxed">
                  {osInfo.note}
                </p>
                {downloadedMsg && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    {downloadedMsg} — extract and run the launcher inside to start Glyder Desktop.
                  </p>
                )}
              </div>

              <div className="md:col-span-5 flex flex-col gap-3">
                <button
                  onClick={() => void triggerDownload('desktop')}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d625b] text-white transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download Desktop Bundle
                </button>
                <button
                  onClick={() => void triggerDownload('launcher')}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] transition-colors cursor-pointer"
                >
                  Download Quick App Launcher ({osInfo.launcher})
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19]">
        <div className="max-w-[1200px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#4e635d] dark:text-[#8aa39c]">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 shrink-0 flex items-center justify-center">
              <img
                src={`${import.meta.env.BASE_URL}assets/glyder-logo.png`}
                alt="Glyder logo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </span>
            <span className="font-semibold text-[#0f1f1b] dark:text-white">Glyder</span>
            <span aria-hidden="true">·</span>
            <span>A CHORD product</span>
          </div>
          <div className="flex items-center gap-5">
            <button onClick={() => onLaunchIde('explorer')} className="hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer">
              Open IDE
            </button>
            <button onClick={() => onLaunchIde('projects')} className="hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer">
              Projects
            </button>
            <button onClick={() => scrollToSection('download')} className="hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer">
              Download
            </button>
            <button
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
