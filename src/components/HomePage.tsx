import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Menu,
  Moon,
  Pause,
  Play,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { detectBackendMode } from '../lib/api';
import {
  triggerStaticDesktopBundleDownload,
  triggerStaticLauncherDownload,
} from '../lib/localEngine';
import { usePwaInstall } from '../lib/pwaInstall';
import { FlyingGlyderOverlay } from './FlyingGlyderOverlay';
import { IdeShowcase } from './IdeShowcase';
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
    title: 'Full-Screen Glyder Browser, API Tester & SQLite',
    problem: 'Installing five heavy desktop apps just to preview UI, inspect network calls, or test an endpoint.',
    outcome: 'Click Run on HTML/CSS/SVG files to launch Glyder’s own full-screen browser instantly with multi-tabs, mobile/tablet viewports, live Console & Network capture, and a built-in API Tester alongside SQLite and Git.',
  },
];

const FAQS = [
  {
    q: 'Is Glyder free and does it work offline?',
    a: 'Yes. Glyder is completely free, local-first, and works offline directly in your browser or desktop bundle. Projects, files, snapshots, and terminal history stay on your device.',
  },
  {
    q: 'What is the difference between the website and the installed app?',
    a: 'This homepage is only for web visitors learning about Glyder and downloading it. When you open the installed Windows, macOS, Linux, or PWA app, it skips the homepage completely and launches straight into the IDE.',
  },
  {
    q: 'How does BYOK AI work — is my API key stored on your servers?',
    a: 'No. Bring Your Own Key lets you connect Gemini, Groq, OpenRouter, OpenAI, Anthropic, or a custom endpoint strictly inside your own browser storage. Free static error checks also work without any API key.',
  },
];

const OS_META: Record<
  TargetOs,
  { label: string; archive: string; launcher: string; requirement: string; note: string; cmdTitle: string }
> = {
  windows: {
    label: 'Windows',
    archive: 'glyder-ide-windows.zip',
    launcher: 'Glyder-IDE-Setup.bat',
    requirement: 'Windows 10 or 11 (x64 / ARM64)',
    note: 'Single-file setup (NO zip!). Double-click Glyder-IDE-Setup.bat to compile a real native GlyderIDE.exe using Windows built-in .NET, create a Desktop shortcut, and launch immediately.',
    cmdTitle: 'PowerShell',
  },
  macos: {
    label: 'macOS',
    archive: 'glyder-ide-macos.zip',
    launcher: 'Glyder-IDE.command',
    requirement: 'macOS 12+ (Apple Silicon & Intel)',
    note: 'Single executable launcher that opens Glyder IDE straight into a standalone desktop window. Offline Electron .dmg builder bundle available below.',
    cmdTitle: 'Terminal',
  },
  linux: {
    label: 'Linux',
    archive: 'glyder-ide-linux.zip',
    launcher: 'glyder-ide.desktop',
    requirement: 'Ubuntu, Fedora, Arch, Debian (64-bit)',
    note: 'Single desktop entry that launches Glyder IDE directly from your desktop. Offline AppImage/.deb builder bundle available below.',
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
  { id: 'html', name: 'HTML / CSS / SVG', ext: '.html / .css / .svg', mode: 'Instant Full-Screen Glyder Browser' },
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
  const { canInstall, isStandalone, promptInstall } = usePwaInstall();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [archImgFailed, setArchImgFailed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [flightEnabled, setFlightEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('glyder.flightEnabled') !== 'false';
    } catch {
      return true;
    }
  });
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const heroMediaRef = useRef<HTMLDivElement | null>(null);

  const toggleFlight = () => {
    setFlightEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('glyder.flightEnabled', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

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
        if (heroMediaRef.current) {
          const y = Math.min(480, el.scrollTop);
          heroMediaRef.current.style.transform = `translate3d(0, ${(y * 0.08).toFixed(1)}px, 0)`;
        }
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
      const safeUrl = ideUrl.replace(/"/g, '');
      return `$u="${safeUrl}"; $d="$env:LOCALAPPDATA\\GlyderIDE"; New-Item -ItemType Directory -Force $d | Out-Null; $cs="$d\\G.cs"; $exe="$d\\GlyderIDE.exe"; "using System;using System.Diagnostics;static class P{static void Main(){try{Process.Start('msedge','--app=$u --new-window')}catch{try{Process.Start('chrome','--app=$u --new-window')}catch{Process.Start('$u')}}}}" | Set-Content $cs; $csc="$env:SystemRoot\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe"; if(Test-Path $csc){ & $csc /nologo /target:winexe /out:$exe $cs; Remove-Item $cs -Force; $s=(New-Object -COM WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\\Glyder IDE.lnk'); $s.TargetPath=$exe; $s.Save(); Start-Process $exe } else { Start-Process $u }`;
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
      setDownloadedMsg(
        kind === 'launcher' && selectedOs === 'windows'
          ? `Downloaded ${name} (no zip!). Double-click it to compile & launch real GlyderIDE.exe on your PC.`
          : `Downloaded ${name} — opens straight into Glyder IDE (no homepage).`,
      );
    } catch (err) {
      setDownloadErr(
        `${err instanceof Error ? err.message : 'Download blocked.'} Use "Open to Install" or the ${osInfo.cmdTitle} command below.`,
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
      {/* Scroll-linked Flying Glyder Logo + Wind Ribbon Trail */}
      <FlyingGlyderOverlay
        scrollRef={scrollRef}
        logoSrc={`${base}assets/glyder-logo.png`}
        enabled={flightEnabled}
      />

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

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4e635d] dark:text-[#94a3b8]">
            <button onClick={() => scrollToSection('showcase')} className="hover:text-[#0f1f1b] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              Preview
            </button>
            <button onClick={() => scrollToSection('features')} className="hover:text-[#0f1f1b] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              Features
            </button>
            <button onClick={() => scrollToSection('languages')} className="hover:text-[#0f1f1b] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              Languages
            </button>
            <button onClick={() => scrollToSection('download')} className="hover:text-[#0f1f1b] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              Download
            </button>
            <button onClick={() => scrollToSection('faq')} className="hover:text-[#0f1f1b] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              FAQ
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleFlight}
              title={flightEnabled ? 'Pause flying Glyder animation' : 'Resume flying Glyder animation'}
              aria-label={flightEnabled ? 'Pause flying animation' : 'Resume flying animation'}
              className="hidden sm:inline-flex p-2 rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#4e635d] dark:text-[#94a3b8] hover:border-[#14b8a6] hover:text-[#0f766e] dark:hover:text-[#2dd4bf] transition-colors cursor-pointer"
            >
              {flightEnabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label="Toggle color theme"
              className="inline-flex p-2 rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#4e635d] dark:text-[#94a3b8] hover:border-[#14b8a6] hover:text-[#0f766e] dark:hover:text-[#2dd4bf] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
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
              { id: 'showcase', label: 'Preview' },
              { id: 'features', label: 'Features' },
              { id: 'languages', label: 'Languages' },
              { id: 'download', label: 'Download' },
              { id: 'faq', label: 'FAQ' },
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

          <div className="relative z-10 max-w-[1200px] mx-auto px-6 pt-16 pb-16 lg:pt-20 lg:pb-20">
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
                  Stop juggling a code editor, browser console, terminal, HTTP client, SQL viewer, and Git app. Build with Glyder’s movable panels and full-screen built-in browser — and open straight into the standalone IDE when installed.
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
                    onClick={() => scrollToSection('showcase')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] hover:-translate-y-0.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    See Live Preview
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
                <p className="glyder-hero-enter-delay-3 mt-5 text-xs text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                  Windows, macOS, and Linux · Installed app launches straight into the IDE only · {installedCount > 0 ? `${installedCount} runtimes detected` : 'Free & local-first'}
                </p>
              </div>

              <div
                ref={heroMediaRef}
                className="lg:col-span-6 flex items-stretch glyder-hero-enter-delay-2"
                style={{ willChange: 'transform' }}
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
                    <p className="text-xs text-[#4e635d] dark:text-[#94a3b8] mt-1">Editor · Terminal · Glyder Browser · API · SQLite</p>
                  </div>
                )}
              </div>
            </div>

            {/* Summary strip */}
            <div className="mt-14 pt-8 border-t border-[#d5e1dc] dark:border-[#213832] grid grid-cols-2 md:grid-cols-4 gap-8">
              {[
                { val: 'Full', label: 'Built-in browser & API tester' },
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

            {/* Subtle Scroll-to-Glide Cue */}
            <div className="mt-10 flex justify-center">
              <button
                type="button"
                onClick={() => scrollToSection('showcase')}
                className="inline-flex flex-col items-center gap-1 text-xs font-medium text-[#0f766e] dark:text-[#2dd4bf] hover:opacity-80 transition-opacity cursor-pointer"
              >
                <span>{flightEnabled ? 'Scroll to watch Glyder glide' : 'Scroll to explore'}</span>
                <ChevronDown className="w-4 h-4 animate-bounce" />
              </button>
            </div>
          </div>
        </section>

        {/* Interactive Mini IDE Showcase */}
        <section id="showcase" className="border-t border-[#d5e1dc] dark:border-[#213832] bg-[#f1f6f4] dark:bg-[#0d1714]">
          <div className="max-w-[1100px] mx-auto px-6 py-20">
            <Reveal className="text-center max-w-2xl mx-auto mb-10">
              <h2 className="text-3xl font-bold tracking-tight text-[#0f1f1b] dark:text-white mb-2">
                See Glyder in action
              </h2>
              <p className="text-sm text-[#4e635d] dark:text-[#94a3b8]">
                Click through the movable editor, full-screen built-in browser, API Tester, and VS Code-style terminal before launching or downloading.
              </p>
            </Reveal>
            <Reveal direction="scale" delayMs={80}>
              <IdeShowcase onLaunchIde={onLaunchIde} />
            </Reveal>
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

              <div className="md:col-span-5 flex flex-col gap-2.5">
                {backendMode === 'server' ? (
                  <a
                    href={serverLauncherUrl}
                    download={osInfo.launcher}
                    onClick={() => {
                      setDownloadErr('');
                      setDownloadedMsg(
                        selectedOs === 'windows'
                          ? `Downloading ${osInfo.launcher} (no zip!). Double-click to build & launch real GlyderIDE.exe.`
                          : `Downloading ${osInfo.launcher} — opens straight into Glyder IDE.`,
                      );
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d625b] text-white transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    {selectedOs === 'windows' ? 'Download EXE Setup (No Zip)' : `Download ${osInfo.launcher}`}
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => triggerStaticDownload('launcher')}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d625b] text-white transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    {selectedOs === 'windows' ? 'Download EXE Setup (No Zip)' : `Download ${osInfo.launcher}`}
                  </button>
                )}

                {!isStandalone && canInstall ? (
                  <button
                    type="button"
                    onClick={async () => {
                      setDownloadErr('');
                      const res = await promptInstall();
                      if (res === 'accepted') {
                        setDownloadedMsg('Glyder IDE installed directly to your Desktop & Start Menu!');
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-md border border-[#14b8a6] bg-[#0f766e]/10 text-[#0f766e] dark:text-[#2dd4bf] hover:bg-[#0f766e]/20 transition-colors cursor-pointer"
                  >
                    1-Click Install App (Chrome / Edge)
                  </button>
                ) : !isStandalone ? (
                  <a
                    href={ideUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open to Install App (No Download)
                  </a>
                ) : null}

                <a
                  href={directDesktopUrl}
                  download={osInfo.archive}
                  onClick={(e) => {
                    if (backendMode === 'static') {
                      e.preventDefault();
                      triggerStaticDownload('desktop');
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 text-[11px] text-[#4e635d] dark:text-[#8aa39c] hover:text-[#0f766e] dark:hover:text-[#2dd4bf] hover:underline"
                >
                  Optional offline Electron bundle ({osInfo.archive})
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

        {/* FAQ Strip */}
        <section id="faq" className="border-t border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]">
          <div className="max-w-[900px] mx-auto px-6 py-20">
            <Reveal className="text-center mb-10">
              <h2 className="text-3xl font-bold tracking-tight text-[#0f1f1b] dark:text-white mb-2">
                Frequently asked questions
              </h2>
              <p className="text-sm text-[#4e635d] dark:text-[#94a3b8]">
                Quick answers about offline use, desktop installs, and privacy.
              </p>
            </Reveal>
            <div className="divide-y divide-[#d5e1dc] dark:divide-[#213832] rounded-xl border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-hidden">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#f7faf8] dark:hover:bg-[#162622]/60 transition-colors cursor-pointer"
                    >
                      <span className="text-sm font-semibold text-[#0f1f1b] dark:text-white">{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#0f766e] dark:text-[#2dd4bf] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-6 pb-5 text-sm text-[#4e635d] dark:text-[#94a3b8] leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Try IDE at the very end */}
        <section id="try-ide" className="relative overflow-hidden border-t border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19]">
          <div
            aria-hidden="true"
            className="glyder-float-slow pointer-events-none absolute -bottom-24 left-1/2 -translate-x-1/2 w-[36rem] h-[20rem] rounded-full bg-[#14b8a6]/14 dark:bg-[#2dd4bf]/14 blur-3xl"
          />

          <Reveal className="relative z-10 max-w-[1200px] mx-auto px-6 py-24 text-center space-y-5">
            <h2 className="text-3xl font-bold tracking-tight text-[#0f1f1b] dark:text-white">
              Try Glyder IDE right in your browser
            </h2>
            <p className="text-sm text-[#4e635d] dark:text-[#94a3b8] max-w-xl mx-auto leading-relaxed">
              Want to test the movable Explorer, multi-session terminal, full-screen Glyder Browser, live Network &amp; API Tester, SQLite, and Time-Machine before downloading? Launch the live IDE instantly below.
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
