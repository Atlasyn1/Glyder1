import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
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
import { FlyingGlyderOverlay } from './FlyingGlyderOverlay';
import { Reveal } from './Reveal';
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
    title: 'Movable Explorer, Editor & VS Code-style Terminal',
    problem: 'Rigid panels and juggling separate editors, consoles, and file managers.',
    outcome: 'Drag dividers to resize anything, move Explorer left or right, move the Terminal bottom or right, and run multi-session tabs with npm, pip, node, React scaffolding, and Git.',
  },
  {
    num: '02',
    title: 'Bring Your Own AI Key & Error Auto-Fix',
    problem: 'Expensive AI subscriptions or locked-in editors that send your code everywhere.',
    outcome: 'Plug in your own Gemini, Groq, OpenRouter, OpenAI, Anthropic, or custom API key stored strictly in your browser. Run free static error checks and preview inline AI fixes before applying.',
  },
  {
    num: '03',
    title: 'Code Time-Machine & Built-in Package Installer',
    problem: 'Losing working code after risky edits or wrestling with scattered package tools.',
    outcome: 'Scrub through automatic snapshots with diffs and single-file restores. Search and install npm and PyPI packages directly from one panel.',
  },
  {
    num: '04',
    title: 'API Studio, SQLite, Live Preview & Diagrams',
    problem: 'Installing five heavy desktop apps just to inspect a table, test an endpoint, or preview UI.',
    outcome: 'Test HTTP endpoints, query SQLite tables, edit HTML/CSS/JS beside a live sandboxed preview, sketch architecture diagrams, and commit Git diffs inside one workspace.',
  },
];

const OS_META: Record<
  TargetOs,
  { label: string; archive: string; launcher: string; requirement: string; note: string; cmdTitle: string }
> = {
  windows: {
    label: 'Windows',
    archive: 'glyder-ide-windows.zip',
    launcher: 'Glyder-IDE.bat',
    requirement: 'Windows 10 or 11 (x64 / ARM64)',
    note: 'Includes offline IDE bundle, silent Glyder.vbs launcher, Glyder.bat, and build-windows-exe.bat to compile real Glyder-Setup.exe & Glyder-Portable.exe installers.',
    cmdTitle: 'PowerShell',
  },
  macos: {
    label: 'macOS',
    archive: 'glyder-ide-macos.zip',
    launcher: 'Glyder-IDE.command',
    requirement: 'macOS 12+ (Apple Silicon & Intel)',
    note: 'Includes offline IDE bundle, launch-macos.command, and build-macos-dmg.command to package a native .dmg desktop app.',
    cmdTitle: 'Terminal',
  },
  linux: {
    label: 'Linux',
    archive: 'glyder-ide-linux.zip',
    launcher: 'glyder-ide.desktop',
    requirement: 'Ubuntu, Fedora, Arch, Debian (64-bit)',
    note: 'Includes offline IDE bundle, launch-linux.sh, and build-linux-appimage.sh to create native AppImage and .deb packages.',
    cmdTitle: 'Bash',
  },
};

const LANGUAGES = [
  { id: 'node', name: 'JavaScript / React', ext: '.js / .jsx', mode: 'Node.js / Sandbox + Vite' },
  { id: 'node', name: 'TypeScript', ext: '.ts / .tsx', mode: 'Node strip-types' },
  { id: 'python3', name: 'Python', ext: '.py', mode: 'Python 3 + pip' },
  { id: 'gcc', name: 'C', ext: '.c', mode: 'GCC native compile' },
  { id: 'g++', name: 'C++', ext: '.cpp', mode: 'G++ C++17 compile' },
  { id: 'java', name: 'Java', ext: '.java', mode: 'JDK / Maven' },
  { id: 'go', name: 'Go', ext: '.go', mode: 'go run' },
  { id: 'rustc', name: 'Rust', ext: '.rs', mode: 'rustc native binary' },
  { id: 'php', name: 'PHP', ext: '.php', mode: 'PHP CLI' },
  { id: 'ruby', name: 'Ruby', ext: '.rb', mode: 'Ruby interpreter' },
  { id: 'sql', name: 'SQL', ext: '.sql', mode: 'Built-in SQLite / Local SQL' },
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
  const [downloadErr, setDownloadErr] = useState('');
  const [backendMode, setBackendMode] = useState<'server' | 'static'>('static');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [archImgFailed, setArchImgFailed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroParallax, setHeroParallax] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    void detectBackendMode().then((mode) => {
      if (active) setBackendMode(mode);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const y = Math.min(480, el.scrollTop);
        setHeroParallax(y * 0.08);
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  const base = import.meta.env.BASE_URL || '/';
  const origin = useMemo(() => (typeof window !== 'undefined' ? window.location.origin : ''), []);
  const ideUrl = `${origin}${base}?mode=ide`;
  const staticDesktopZipUrl = `${base}downloads/${OS_META[selectedOs].archive}`;
  const serverDesktopUrl = `/api/download/desktop?os=${selectedOs}`;
  const serverLauncherUrl = `/api/download/launcher?os=${selectedOs}`;
  const directDesktopUrl = backendMode === 'server' ? serverDesktopUrl : staticDesktopZipUrl;

  const osInfo = OS_META[selectedOs];
  const installedCount = runtimes.filter((r) => r.installed).length;

  const quickCommand = useMemo(() => {
    if (selectedOs === 'windows') {
      const safeUrl = ideUrl.replace(/'/g, "''");
      return `$u='${safeUrl}'; $p="$env:USERPROFILE\\Desktop\\Glyder-IDE.bat"; "@echo off\`r\`nwhere msedge >nul 2>nul && (start \`"\`" msedge --app=\`"$u\`" & exit /b 0)\`r\`nwhere chrome >nul 2>nul && (start \`"\`" chrome --app=\`"$u\`" & exit /b 0)\`r\`nstart \`"\`" \`"$u\`"" | Set-Content -Encoding ASCII $p; Start-Process $p`;
    }
    if (selectedOs === 'macos') {
      return `cat <<'EOF' > ~/Desktop/Glyder-IDE.command\n#!/usr/bin/env bash\nif [ -d "/Applications/Google Chrome.app" ]; then\n  open -na "Google Chrome" --args --app="${ideUrl}"\nelse\n  open "${ideUrl}"\nfi\nEOF\nchmod +x ~/Desktop/Glyder-IDE.command && ~/Desktop/Glyder-IDE.command`;
    }
    return `cat <<'EOF' > ~/Desktop/glyder-ide.desktop\n[Desktop Entry]\nName=Glyder IDE\nExec=xdg-open "${ideUrl}"\nType=Application\nCategories=Development;IDE;\nTerminal=false\nEOF\nchmod +x ~/Desktop/glyder-ide.desktop && xdg-open "${ideUrl}"`;
  }, [ideUrl, selectedOs]);

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const triggerStaticDownload = (kind: 'desktop' | 'launcher') => {
    setDownloadErr('');
    setDownloadedMsg('');
    try {
      const name =
        kind === 'desktop'
          ? triggerStaticDesktopBundleDownload(selectedOs)
          : triggerStaticLauncherDownload(selectedOs);
      setDownloadedMsg(`Downloaded ${name} — opens straight into Glyder IDE (no homepage). If your browser blocked it, click "Direct download link" below.`);
    } catch (err) {
      setDownloadErr(
        `${err instanceof Error ? err.message : 'Download blocked.'} Use "Direct download link" or the ${osInfo.cmdTitle} command below.`,
      );
    }
  };

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(quickCommand);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      setDownloadErr('Clipboard blocked — select the command text manually and copy it.');
    }
  };

  return (
    <div
      ref={scrollRef}
      className="relative h-screen w-screen overflow-y-auto overflow-x-hidden scroll-smooth bg-[#f7faf8] dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef]"
    >
      {/* Scroll-linked Flying Glyder Logo + Wind Ribbon Trail + Top Progress Bar */}
      <FlyingGlyderOverlay scrollRef={scrollRef} logoSrc={`${base}assets/glyder-logo.png`} />

      {/* Sticky Top Navigation */}
      <header className="sticky top-0 z-30 h-16 border-b border-[#d5e1dc] dark:border-[#213832] bg-white/95 dark:bg-[#0b1412]/95 backdrop-blur">
        <div className="max-w-[1200px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 md:gap-8">
          <button
            onClick={() => scrollToSection('top')}
            className="glyder-logo-hover flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0f1f1b] dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-9 h-9 shrink-0 flex items-center justify-center">
              <img
                src={`${base}assets/glyder-logo.png`}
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
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] hover:-translate-y-0.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              Try IDE
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => scrollToSection('download')}
              className="glyder-cta-shimmer inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d625b] hover:-translate-y-0.5 text-white transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download App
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

        {/* Mobile slide-down drawer */}
        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] px-4 py-3 flex flex-col gap-1 shadow-lg">
            {[
              { id: 'features', label: 'Features' },
              { id: 'languages', label: 'Languages' },
              { id: 'workflow', label: 'Workflow' },
              { id: 'download', label: 'Download' },
              { id: 'try-ide', label: 'Try IDE' },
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

      <main id="top" className="relative">
        {/* Hero */}
        <section className="relative overflow-hidden">
          {/* Ambient drifting gradient orbs */}
          <div
            aria-hidden="true"
            className="glyder-float-slow pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-[#14b8a6]/12 dark:bg-[#14b8a6]/14 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="glyder-float-reverse pointer-events-none absolute top-16 -right-28 w-[26rem] h-[26rem] rounded-full bg-[#5eead4]/16 dark:bg-[#0f766e]/20 blur-3xl"
          />

          <div className="relative max-w-[1200px] mx-auto px-6 pt-16 pb-20 lg:pt-20 lg:pb-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="glyder-hero-enter text-xs font-medium text-[#0f766e] dark:text-[#2dd4bf] mb-4">
                  A CHORD product · Independent developer workspace
                </p>
                <h1
                  className="glyder-hero-enter-delay-1 font-bold tracking-tight text-[#0f1f1b] dark:text-white leading-[1.08] mb-5"
                  style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.6rem)', textWrap: 'balance' }}
                >
                  Your entire development world. One workspace.
                </h1>
                <p className="glyder-hero-enter-delay-2 text-base leading-relaxed text-[#4e635d] dark:text-[#94a3b8] max-w-xl mb-8">
                  Stop jumping between a code editor, browser console, terminal, HTTP client, SQL viewer, and Git app. Download Glyder to open straight into the standalone IDE — no homepage, no browser tabs, no clutter.
                </p>
                <div className="glyder-hero-enter-delay-3 flex flex-wrap items-center gap-4">
                  <button
                    onClick={() => scrollToSection('download')}
                    className="glyder-cta-shimmer inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d625b] hover:-translate-y-0.5 shadow-sm hover:shadow-md text-white transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Download for {osInfo.label}
                  </button>
                  <button
                    onClick={() => scrollToSection('features')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] hover:-translate-y-0.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Explore Features
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
                <p className="glyder-hero-enter-delay-3 mt-5 text-xs text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                  Windows, macOS, and Linux · Installed app launches straight into the IDE only · {installedCount > 0 ? `${installedCount} runtimes detected` : 'Free & local-first'}
                </p>
              </div>

              <div
                className="lg:col-span-6 flex items-stretch glyder-hero-enter-delay-2"
                style={{ transform: `translate3d(0, ${heroParallax.toFixed(1)}px, 0)` }}
              >
                {!heroImgFailed ? (
                  <div className="w-full rounded-xl overflow-hidden border border-[#d5e1dc] dark:border-[#213832] bg-[#eef4f1] dark:bg-[#101c19] shadow-lg transition-transform duration-500 hover:scale-[1.015]">
                    <img
                      src={`${base}src/assets/images/glyder_hero_desk_1798268318752.jpg`}
                      alt="Bright sunlit Glyder developer desk with widescreen monitor, cream and pine mechanical keyboard, and notebook"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover min-h-[280px]"
                    />
                  </div>
                ) : (
                  <div className="w-full min-h-[280px] rounded-xl border border-[#d5e1dc] dark:border-[#213832] bg-gradient-to-br from-[#eef4f1] to-[#dcebe4] dark:from-[#101c19] dark:to-[#123029] flex flex-col items-center justify-center p-8 text-center">
                    <Terminal className="w-10 h-10 text-[#0f766e] dark:text-[#2dd4bf] mb-3" />
                    <p className="text-sm font-semibold text-[#0f1f1b] dark:text-white">Glyder Desktop IDE</p>
                    <p className="text-xs text-[#4e635d] dark:text-[#94a3b8] mt-1">Editor · Terminal · Browser · API · SQLite</p>
                  </div>
                )}
              </div>
            </div>

            {/* Summary strip */}
            <div className="mt-14 pt-8 border-t border-[#d5e1dc] dark:border-[#213832] grid grid-cols-2 md:grid-cols-4 gap-8">
              {[
                { val: '15', label: 'Integrated developer studios' },
                { val: '12+', label: 'Runnable languages & React' },
                { val: '3 OS', label: 'Windows, macOS & Linux bundles' },
                { val: 'Free', label: 'Bring your own AI key or offline' },
              ].map((stat, idx) => (
                <Reveal key={stat.label} delayMs={idx * 70}>
                  <div className="transition-transform duration-300 hover:-translate-y-0.5">
                    <p className="font-mono text-2xl font-semibold text-[#0f1f1b] dark:text-white tabular-nums">{stat.val}</p>
                    <p className="text-xs text-[#4e635d] dark:text-[#8aa39c] mt-1">{stat.label}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Core Solutions */}
        <section id="features" className="border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19]">
          <div className="max-w-[1200px] mx-auto px-6 py-20">
            <Reveal className="max-w-2xl mb-14">
              <h2 className="text-3xl font-bold tracking-tight text-[#0f1f1b] dark:text-white mb-3">
                Built to remove daily developer friction
              </h2>
              <p className="text-sm text-[#4e635d] dark:text-[#94a3b8] leading-relaxed">
                Every studio inside Glyder solves a real interruption in the edit-run-debug loop — completely movable, local-first, and distraction-free.
              </p>
            </Reveal>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
              <div className="lg:col-span-7 divide-y divide-[#d5e1dc] dark:divide-[#213832] border-y border-[#d5e1dc] dark:border-[#213832]">
                {SOLUTIONS.map((item, idx) => (
                  <Reveal key={item.num} direction="left" delayMs={idx * 80}>
                    <div className="py-6 grid grid-cols-1 sm:grid-cols-12 gap-3 transition-colors duration-300 hover:bg-[#f7faf8]/60 dark:hover:bg-[#162622]/40 px-2 -mx-2 rounded-lg">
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
                  </Reveal>
                ))}
              </div>

              <Reveal direction="right" delayMs={150} className="lg:col-span-5">
                {!archImgFailed ? (
                  <div className="rounded-xl overflow-hidden border border-[#d5e1dc] dark:border-[#213832] bg-[#eef4f1] dark:bg-[#0b1412] shadow-md transition-transform duration-500 hover:scale-[1.02]">
                    <img
                      src={`${base}src/assets/images/glyder_studio_craft_1798268319065.jpg`}
                      alt="Minimalist pine, cream, and brass developer desk tools on pale sage stone"
                      referrerPolicy="no-referrer"
                      onError={() => setArchImgFailed(true)}
                      className="w-full h-auto object-cover"
                    />
                  </div>
                ) : null}
                <div className="mt-6 space-y-2 text-xs text-[#4e635d] dark:text-[#8aa39c]">
                  <p className="font-medium text-[#0f1f1b] dark:text-white">
                    Installed app opens straight to code
                  </p>
                  <p className="leading-relaxed">
                    This homepage is only for web visitors learning about Glyder and downloading the app. When you open the installed Windows, macOS, Linux, or PWA app, it launches directly into the IDE.
                  </p>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* Languages Matrix */}
        <section id="languages" className="max-w-[1200px] mx-auto px-6 py-20">
          <Reveal className="mb-10">
            <h2 className="text-3xl font-bold tracking-tight text-[#0f1f1b] dark:text-white mb-2">
              Multi-language editor &amp; runner
            </h2>
            <p className="text-sm text-[#4e635d] dark:text-[#94a3b8]">
              Syntax highlighting, free static error checks, Find/Replace, Code Outline, and React project scaffolding built right in.
            </p>
          </Reveal>

          <Reveal direction="scale" delayMs={80}>
            <div className="rounded-xl border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-x-auto shadow-sm">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#d5e1dc] dark:border-[#213832] text-xs text-[#4e635d] dark:text-[#8aa39c]">
                  <th className="py-3 px-5 font-medium">Language</th>
                  <th className="py-3 px-5 font-medium">Extensions</th>
                  <th className="py-3 px-5 font-medium">Execution Engine</th>
                  <th className="py-3 px-5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d5e1dc] dark:divide-[#213832]">
                {LANGUAGES.map((lang) => {
                  const builtin = lang.id === 'sql' || lang.id === 'html' || lang.id === 'node';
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
                            {rt?.version || 'Built-in ready'}
                          </span>
                        ) : (
                          <span className="text-[#4e635d] dark:text-[#8aa39c]">
                            Editor ready · runs on desktop host
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </Reveal>
        </section>

        {/* Workflow */}
        <section id="workflow" className="border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19]">
          <div className="max-w-[1200px] mx-auto px-6 py-20 grid grid-cols-1 md:grid-cols-3 gap-10">
            {[
              {
                step: 'Step 1',
                title: 'Download for your OS',
                desc: 'Grab the Windows, macOS, or Linux desktop bundle below. Once installed, Glyder skips this homepage and opens straight into the IDE.',
              },
              {
                step: 'Step 2',
                title: 'Arrange panels your way',
                desc: 'Drag dividers to resize Explorer, Terminal, and Preview. Move Explorer left or right, dock the Terminal bottom or right, and open multiple shell tabs.',
              },
              {
                step: 'Step 3',
                title: 'Build, fix, snapshot, and ship',
                desc: 'Use free static checks, optional BYOK AI auto-fixes, Code Time-Machine restores, API Studio, SQLite, and Git — all saved locally.',
              },
            ].map((item, idx) => (
              <Reveal key={item.step} delayMs={idx * 100}>
                <div className="p-5 rounded-xl border border-transparent hover:border-[#d5e1dc] dark:hover:border-[#213832] hover:bg-[#f7faf8] dark:hover:bg-[#162622]/50 hover:-translate-y-1 transition-all duration-300">
                  <p className="font-mono text-xs text-[#0f766e] dark:text-[#2dd4bf] mb-2">{item.step}</p>
                  <h3 className="text-base font-semibold text-[#0f1f1b] dark:text-white mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#4e635d] dark:text-[#94a3b8] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* Download Section */}
        <section id="download" className="max-w-[1200px] mx-auto px-6 py-20">
          <Reveal direction="scale">
          <div className="rounded-xl border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] p-8 md:p-12 space-y-8 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#d5e1dc] dark:border-[#213832]">
              <div className="max-w-xl">
                <h2 className="text-3xl font-bold tracking-tight text-[#0f1f1b] dark:text-white mb-2">
                  Download Glyder IDE Desktop
                </h2>
                <p className="text-sm text-[#4e635d] dark:text-[#94a3b8] leading-relaxed">
                  Installed desktop apps launch directly into the Glyder IDE — no website, no browser tabs.
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#ebf2ef] dark:bg-[#162622] shrink-0 w-fit">
                {(['windows', 'macos', 'linux'] as const).map((os) => (
                  <button
                    key={os}
                    onClick={() => {
                      setSelectedOs(os);
                      setDownloadedMsg('');
                      setDownloadErr('');
                    }}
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

            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
              <div className="md:col-span-7 space-y-3">
                <h3 className="text-lg font-semibold text-[#0f1f1b] dark:text-white flex items-center gap-2.5">
                  <span className="w-8 h-8 shrink-0 flex items-center justify-center">
                    <img
                      src={`${base}assets/glyder-logo.png`}
                      alt="Glyder icon"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </span>
                  <span>Glyder IDE for {osInfo.label}</span>
                </h3>
                <p className="text-xs font-mono text-[#4e635d] dark:text-[#8aa39c]">
                  {osInfo.requirement} · {osInfo.archive}
                </p>
                <p className="text-sm text-[#374151] dark:text-[#c8ddd7] leading-relaxed">
                  {osInfo.note}
                </p>
                {downloadedMsg && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    {downloadedMsg}
                  </p>
                )}
                {downloadErr && (
                  <p className="text-xs text-red-600 dark:text-red-400 font-medium">
                    {downloadErr}
                  </p>
                )}
              </div>

              <div className="md:col-span-5 flex flex-col gap-3">
                {backendMode === 'server' ? (
                  <a
                    href={serverDesktopUrl}
                    download={osInfo.archive}
                    onClick={() => {
                      setDownloadErr('');
                      setDownloadedMsg(`Downloading ${osInfo.archive} — extract and run the launcher inside.`);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d625b] text-white transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Download {osInfo.label} Bundle (.zip)
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => triggerStaticDownload('desktop')}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d625b] text-white transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Download {osInfo.label} Bundle (.zip)
                  </button>
                )}

                {backendMode === 'server' ? (
                  <a
                    href={serverLauncherUrl}
                    download={osInfo.launcher}
                    onClick={() => {
                      setDownloadErr('');
                      setDownloadedMsg(`Downloading ${osInfo.launcher} — opens straight into Glyder IDE.`);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] transition-colors cursor-pointer"
                  >
                    Quick Launcher ({osInfo.launcher})
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => triggerStaticDownload('launcher')}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] transition-colors cursor-pointer"
                  >
                    Quick Launcher ({osInfo.launcher})
                  </button>
                )}

                <a
                  href={directDesktopUrl}
                  download={osInfo.archive}
                  className="inline-flex items-center justify-center gap-1.5 text-xs text-[#0f766e] dark:text-[#2dd4bf] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Direct download link ({osInfo.archive})
                </a>
              </div>
            </div>

            <div className="pt-6 border-t border-[#d5e1dc] dark:border-[#213832] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#0f1f1b] dark:text-white flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#2dd4bf]" />
                  Instant {osInfo.label} Desktop Shortcut ({osInfo.cmdTitle})
                </p>
                <button
                  type="button"
                  onClick={() => void copyCommand()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer"
                >
                  {copiedCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedCmd ? 'Copied!' : 'Copy Command'}
                </button>
              </div>
              <pre className="p-2.5 rounded-md bg-[#f4f8f6] dark:bg-[#0b1412] border border-[#d5e1dc] dark:border-[#213832] text-[10px] font-mono text-[#374151] dark:text-[#c8ddd7] overflow-x-auto whitespace-pre-wrap break-all">
                {quickCommand}
              </pre>
            </div>
          </div>
          </Reveal>
        </section>

        {/* Try IDE at the very end */}
        <section id="try-ide" className="relative overflow-hidden border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19]">
          <div
            aria-hidden="true"
            className="glyder-float-slow pointer-events-none absolute -bottom-24 left-1/2 -translate-x-1/2 w-[36rem] h-[20rem] rounded-full bg-[#14b8a6]/14 dark:bg-[#2dd4bf]/14 blur-3xl"
          />
          <Reveal className="relative max-w-[1200px] mx-auto px-6 py-24 text-center space-y-5">
            <div className="mx-auto w-16 h-16 relative flex items-center justify-center mb-2">
              <div
                className="glyder-aura absolute inset-[-8px] rounded-full"
                style={{
                  background: 'radial-gradient(circle, rgba(20,184,166,0.35) 0%, transparent 70%)',
                }}
              />
              <img
                src={`${base}assets/glyder-logo.png`}
                alt="Glyder flying badge"
                referrerPolicy="no-referrer"
                className="glyder-bob relative w-14 h-14 object-contain drop-shadow-[0_8px_16px_rgba(15,118,110,0.35)]"
              />
            </div>
            <h2 className="text-3xl font-bold tracking-tight text-[#0f1f1b] dark:text-white">
              Try Glyder IDE right in your browser
            </h2>
            <p className="text-sm text-[#4e635d] dark:text-[#94a3b8] max-w-xl mx-auto leading-relaxed">
              Want to test the editor, movable Explorer, multi-session terminal, live Glyder Browser, API Tester, SQLite, and Time-Machine before downloading? Launch the live IDE instantly below.
            </p>
            <div className="flex items-center justify-center pt-2">
              <button
                onClick={() => onLaunchIde('explorer')}
                className="glyder-cta-shimmer inline-flex items-center gap-2 px-7 py-3 text-sm font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d625b] hover:-translate-y-0.5 shadow-md hover:shadow-lg text-white transition-all cursor-pointer"
              >
                Try IDE
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </Reveal>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]">
        <div className="max-w-[1200px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#4e635d] dark:text-[#8aa39c]">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 shrink-0 flex items-center justify-center">
              <img
                src={`${base}assets/glyder-logo.png`}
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
            <button onClick={() => scrollToSection('features')} className="hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer">
              Features
            </button>
            <button onClick={() => scrollToSection('download')} className="hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer">
              Download
            </button>
            <button onClick={() => onLaunchIde('explorer')} className="hover:text-[#0f1f1b] dark:hover:text-white cursor-pointer">
              Try IDE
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
