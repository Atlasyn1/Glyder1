import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  Package,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { detectBackendMode } from '../lib/api';
import {
  triggerStaticDesktopBundleDownload,
  triggerStaticLauncherDownload,
} from '../lib/localEngine';
import { usePwaInstall } from '../lib/pwaInstall';

type TargetOs = 'windows' | 'macos' | 'linux';

interface DesktopDownloadModalProps {
  open: boolean;
  onClose: () => void;
}

const OS_LABELS: Record<TargetOs, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};

export function DesktopDownloadModal({ open, onClose }: DesktopDownloadModalProps) {
  const [os, setOs] = useState<TargetOs>(() => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
    if (ua.includes('mac')) return 'macos';
    if (ua.includes('linux')) return 'linux';
    return 'windows';
  });
  const [backendMode, setBackendMode] = useState<'server' | 'static'>('static');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const { canInstall, isStandalone, promptInstall } = usePwaInstall();

  useEffect(() => {
    let active = true;
    void detectBackendMode().then((mode) => {
      if (active) setBackendMode(mode);
    });
    return () => {
      active = false;
    };
  }, []);

  const origin = useMemo(
    () => (typeof window !== 'undefined' ? window.location.origin : ''),
    [],
  );

  const base = import.meta.env.BASE_URL || '/';
  const archiveName = `glyder-ide-${os}.zip`;
  const launcherName =
    os === 'windows' ? 'Glyder-IDE-Setup.bat' : os === 'macos' ? 'Glyder-IDE.command' : 'glyder-ide.desktop';
  const serverDesktopUrl = `/api/download/desktop?os=${os}`;
  const serverLauncherUrl = `/api/download/launcher?os=${os}`;
  const staticDesktopZipUrl = `${base}downloads/${archiveName}`;
  const directLauncherUrl = backendMode === 'server' ? serverLauncherUrl : '';
  const directDesktopUrl = backendMode === 'server' ? serverDesktopUrl : staticDesktopZipUrl;
  const fullDirectDownloadUrl = backendMode === 'server' ? `${origin}${serverLauncherUrl}` : `${origin}${staticDesktopZipUrl}`;
  const ideUrl = `${origin}${base}?mode=ide`;

  // Safe single-line PowerShell installer that builds real native GlyderIDE.exe via built-in .NET csc.exe
  const quickCommand = useMemo(() => {
    if (os === 'windows') {
      const safeUrl = ideUrl.replace(/"/g, '');
      return `$u="${safeUrl}"; $d="$env:LOCALAPPDATA\\GlyderIDE"; New-Item -ItemType Directory -Force $d | Out-Null; $cs="$d\\G.cs"; $exe="$d\\GlyderIDE.exe"; "using System;using System.Diagnostics;static class P{static void Main(){try{Process.Start('msedge','--app=$u --new-window')}catch{try{Process.Start('chrome','--app=$u --new-window')}catch{Process.Start('$u')}}}}" | Set-Content $cs; $csc="$env:SystemRoot\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe"; if(Test-Path $csc){ & $csc /nologo /target:winexe /out:$exe $cs; Remove-Item $cs -Force; $s=(New-Object -COM WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\\Glyder IDE.lnk'); $s.TargetPath=$exe; $s.Save(); Start-Process $exe } else { Start-Process $u }`;
    }
    if (os === 'macos') {
      return `cat <<'EOF' > ~/Desktop/Glyder-IDE.command\n#!/usr/bin/env bash\nif [ -d "/Applications/Google Chrome.app" ]; then\n  open -na "Google Chrome" --args --app="${ideUrl}"\nelse\n  open "${ideUrl}"\nfi\nEOF\nchmod +x ~/Desktop/Glyder-IDE.command && ~/Desktop/Glyder-IDE.command`;
    }
    return `cat <<'EOF' > ~/Desktop/glyder-ide.desktop\n[Desktop Entry]\nName=Glyder IDE\nExec=xdg-open "${ideUrl}"\nType=Application\nCategories=Development;IDE;\nTerminal=false\nEOF\nchmod +x ~/Desktop/glyder-ide.desktop && xdg-open "${ideUrl}"`;
  }, [ideUrl, os]);

  if (!open) return null;

  const handleInstallApp = async () => {
    setError('');
    setStatus('');
    const result = await promptInstall();
    if (result === 'accepted') {
      setStatus('Glyder IDE is installed! Look for it in your Start Menu, Applications, or Desktop.');
    } else if (result === 'dismissed') {
      setStatus('Install cancelled. You can click Install App anytime or use the single-file setup below.');
    } else {
      setError('Click "Open IDE in Full Tab" first — then Chrome/Edge lets you click the Install icon in the address bar.');
    }
  };

  const handleStaticDownload = (kind: 'desktop' | 'launcher') => {
    setError('');
    setStatus('');
    try {
      const filename =
        kind === 'desktop'
          ? triggerStaticDesktopBundleDownload(os)
          : triggerStaticLauncherDownload(os);
      setStatus(
        kind === 'launcher' && os === 'windows'
          ? `Downloaded ${filename} (no zip!). Double-click it to compile & launch real GlyderIDE.exe on your PC.`
          : `Downloaded ${filename}. Double-click to launch straight into Glyder IDE.`,
      );
    } catch (err) {
      setError(
        `${err instanceof Error ? err.message : 'Download blocked by preview frame.'} Use "Open IDE in Full Tab" or the PowerShell command below.`,
      );
    }
  };

  const copyText = async (text: string, which: 'cmd' | 'url') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'cmd') {
        setCopiedCmd(true);
        window.setTimeout(() => setCopiedCmd(false), 2000);
      } else {
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 2000);
      }
    } catch {
      setError('Clipboard access was blocked — select the text manually and press Ctrl+C / Cmd+C.');
    }
  };

  const primaryTitle =
    os === 'windows'
      ? 'Download Windows EXE Setup (Glyder-IDE-Setup.bat)'
      : os === 'macos'
      ? 'Download macOS App Launcher (Glyder-IDE.command)'
      : 'Download Linux Desktop Entry (glyder-ide.desktop)';

  const primaryDesc =
    os === 'windows'
      ? 'Single file — NO zip! Builds real native GlyderIDE.exe & Desktop shortcut on double-click.'
      : os === 'macos'
      ? 'Single executable file — opens Glyder IDE in a standalone desktop window.'
      : 'Single desktop entry — launches Glyder IDE directly from your desktop.';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] sticky top-0 bg-white dark:bg-[#101c19]">
          <div className="flex items-center gap-2.5">
            <img
              src={`${base}assets/glyder-logo.png`}
              alt="Glyder logo"
              className="w-7 h-7 object-contain"
              referrerPolicy="no-referrer"
            />
            <div>
              <h2 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">
                Install Glyder IDE Desktop
              </h2>
              <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">
                No zip extraction needed — install directly or build a native .exe
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close download modal"
            className="p-1.5 rounded-md text-[#4e635d] dark:text-[#8aa39c] hover:bg-[#ebf2ef] dark:hover:bg-[#162622] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#ebf2ef] dark:bg-[#162622] w-fit">
            {(['windows', 'macos', 'linux'] as const).map((item) => (
              <button
                key={item}
                onClick={() => {
                  setOs(item);
                  setStatus('');
                  setError('');
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                  os === item
                    ? 'bg-white dark:bg-[#0b1412] text-[#0f1f1b] dark:text-white shadow-sm'
                    : 'text-[#4e635d] dark:text-[#8aa39c] hover:text-[#0f1f1b] dark:hover:text-white'
                }`}
              >
                {OS_LABELS[item]}
              </button>
            ))}
          </div>

          {/* Option 1: 1-Click Native Desktop App Install (PWA) */}
          {!isStandalone && (
            <div className="p-3 rounded-lg border border-[#14b8a6]/40 bg-[#0f766e]/5 dark:bg-[#14b8a6]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0f1f1b] dark:text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#2dd4bf]" />
                  Fastest: 1-Click Install App (Zero Download)
                </p>
                <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">
                  {canInstall
                    ? 'Ready! Pins Glyder IDE straight to your Start Menu, Taskbar & Desktop.'
                    : 'Open in a full Chrome or Edge tab, then click the Install icon in the address bar.'}
                </p>
              </div>
              {canInstall ? (
                <button
                  type="button"
                  onClick={() => void handleInstallApp()}
                  className="px-3.5 py-2 rounded-md bg-[#0f766e] hover:bg-[#0d625b] text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  Install App
                </button>
              ) : (
                <a
                  href={ideUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[#0f766e] hover:bg-[#0d625b] text-white text-xs font-semibold shrink-0"
                >
                  <ExternalLink className="w-3 h-3" />
                  Open to Install
                </a>
              )}
            </div>
          )}

          {/* Option 2: Single-file executable setup (NO ZIP!) */}
          <div className="space-y-2.5">
            {backendMode === 'server' ? (
              <a
                href={serverLauncherUrl}
                download={launcherName}
                onClick={() => {
                  setError('');
                  setStatus(
                    os === 'windows'
                      ? `Downloading ${launcherName} (no zip!). Double-click it to compile & launch real GlyderIDE.exe.`
                      : `Downloading ${launcherName} — opens straight into Glyder IDE.`,
                  );
                }}
                className="w-full px-4 py-3 rounded-lg bg-[#0f766e] hover:bg-[#0d625b] text-white text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Monitor className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">{primaryTitle}</p>
                    <p className="text-[11px] text-white/85">{primaryDesc}</p>
                  </div>
                </div>
                <Download className="w-4 h-4 shrink-0" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => handleStaticDownload('launcher')}
                className="w-full px-4 py-3 rounded-lg bg-[#0f766e] hover:bg-[#0d625b] text-white text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Monitor className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">{primaryTitle}</p>
                    <p className="text-[11px] text-white/85">{primaryDesc}</p>
                  </div>
                </div>
                <Download className="w-4 h-4 shrink-0" />
              </button>
            )}

            {os === 'windows' && (
              <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] leading-relaxed">
                This cloud server runs Linux (no Windows compiler or code-signing cert), so instead of giving you a broken fake <code className="font-mono">.exe</code> or a <code className="font-mono">.zip</code>, double-clicking <strong>Glyder-IDE-Setup.bat</strong> uses Windows&apos; built-in .NET compiler to build a real native <strong>GlyderIDE.exe</strong> on your PC in 2 seconds and runs it automatically.
              </p>
            )}
          </div>

          {/* Option 3: One-line PowerShell / Terminal command */}
          <div className="p-3 rounded-lg bg-[#f4f8f6] dark:bg-[#0b1412] border border-[#d5e1dc] dark:border-[#213832] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#2dd4bf]" />
                {os === 'windows'
                  ? 'Or Build & Run GlyderIDE.exe via PowerShell'
                  : os === 'macos'
                  ? 'Instant macOS Launcher (Terminal)'
                  : 'Instant Linux Launcher (Bash)'}
              </p>
              <button
                type="button"
                onClick={() => void copyText(quickCommand, 'cmd')}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer shrink-0"
              >
                {copiedCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedCmd ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <pre className="p-2 rounded bg-white dark:bg-[#101c19] border border-[#d5e1dc] dark:border-[#213832] text-[10px] font-mono text-[#374151] dark:text-[#c8ddd7] overflow-x-auto whitespace-pre-wrap break-all max-h-24">
              {quickCommand}
            </pre>
          </div>

          {/* Secondary optional offline Electron zip bundle */}
          <div className="pt-2 border-t border-[#d5e1dc] dark:border-[#213832] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-[#4e635d] dark:text-[#8aa39c] flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5" />
              Need offline Electron source bundle?
            </span>
            <div className="flex items-center gap-3">
              {directLauncherUrl && (
                <a
                  href={directLauncherUrl}
                  download={launcherName}
                  className="text-[#0f766e] dark:text-[#2dd4bf] hover:underline"
                >
                  Direct setup link
                </a>
              )}
              <a
                href={directDesktopUrl}
                download={archiveName}
                onClick={(e) => {
                  if (backendMode === 'static') {
                    e.preventDefault();
                    handleStaticDownload('desktop');
                  }
                }}
                className="text-[#4e635d] dark:text-[#8aa39c] hover:text-[#0f766e] dark:hover:text-[#2dd4bf] hover:underline"
              >
                {archiveName}
              </a>
              <button
                type="button"
                onClick={() => void copyText(fullDirectDownloadUrl, 'url')}
                className="text-[#4e635d] dark:text-[#8aa39c] hover:text-[#0f766e] cursor-pointer"
              >
                {copiedUrl ? 'Copied' : 'Copy URL'}
              </button>
            </div>
          </div>

          {status && (
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-start gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{status}</span>
            </p>
          )}
          {error && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
