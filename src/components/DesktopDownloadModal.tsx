import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  Package,
  Terminal,
  X,
} from 'lucide-react';
import { detectBackendMode } from '../lib/api';
import {
  triggerStaticDesktopBundleDownload,
  triggerStaticLauncherDownload,
} from '../lib/localEngine';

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
    os === 'windows' ? 'Glyder-IDE.bat' : os === 'macos' ? 'Glyder-IDE.command' : 'glyder-ide.desktop';
  const serverDesktopUrl = `/api/download/desktop?os=${os}`;
  const serverLauncherUrl = `/api/download/launcher?os=${os}`;
  const staticDesktopZipUrl = `${base}downloads/${archiveName}`;
  const directDesktopUrl = backendMode === 'server' ? serverDesktopUrl : staticDesktopZipUrl;
  const fullDirectDownloadUrl = backendMode === 'server' ? `${origin}${serverDesktopUrl}` : `${origin}${staticDesktopZipUrl}`;
  const ideUrl = `${origin}${base}?mode=ide`;

  // Safe local launcher one-liners: they only write a tiny local shortcut file on the user's Desktop.
  const quickCommand = useMemo(() => {
    if (os === 'windows') {
      const safeUrl = ideUrl.replace(/'/g, "''");
      return `$u='${safeUrl}'; $p="$env:USERPROFILE\\Desktop\\Glyder-IDE.bat"; "@echo off\`r\`nwhere msedge >nul 2>nul && (start \`"\`" msedge --app=\`"$u\`" & exit /b 0)\`r\`nwhere chrome >nul 2>nul && (start \`"\`" chrome --app=\`"$u\`" & exit /b 0)\`r\`nstart \`"\`" \`"$u\`"" | Set-Content -Encoding ASCII $p; Start-Process $p`;
    }
    if (os === 'macos') {
      return `cat <<'EOF' > ~/Desktop/Glyder-IDE.command\n#!/usr/bin/env bash\nif [ -d "/Applications/Google Chrome.app" ]; then\n  open -na "Google Chrome" --args --app="${ideUrl}"\nelse\n  open "${ideUrl}"\nfi\nEOF\nchmod +x ~/Desktop/Glyder-IDE.command && ~/Desktop/Glyder-IDE.command`;
    }
    return `cat <<'EOF' > ~/Desktop/glyder-ide.desktop\n[Desktop Entry]\nName=Glyder IDE\nExec=xdg-open "${ideUrl}"\nType=Application\nCategories=Development;IDE;\nTerminal=false\nEOF\nchmod +x ~/Desktop/glyder-ide.desktop && xdg-open "${ideUrl}"`;
  }, [ideUrl, os]);

  if (!open) return null;

  const handleStaticDownload = (kind: 'desktop' | 'launcher') => {
    setError('');
    setStatus('');
    try {
      const filename =
        kind === 'desktop'
          ? triggerStaticDesktopBundleDownload(os)
          : triggerStaticLauncherDownload(os);
      setStatus(`Downloaded ${filename}. If blocked inside a preview frame, click "Open direct download link" or "Open IDE in Full Tab".`);
    } catch (err) {
      setError(
        `${err instanceof Error ? err.message : 'Download blocked by preview frame.'} Use "Open direct download link" or the terminal command below.`,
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

  const builderHint =
    os === 'windows'
      ? 'Includes offline IDE + Glyder.vbs + build-windows-exe.bat (.exe)'
      : os === 'macos'
      ? 'Includes offline IDE + launch-macos.command + build-macos-dmg.command (.dmg)'
      : 'Includes offline IDE + launch-linux.sh + build-linux-appimage.sh (.AppImage/.deb)';

  const launcherLabel =
    os === 'windows'
      ? 'Quick Windows Launcher (Glyder-IDE.bat)'
      : os === 'macos'
      ? 'Quick macOS Launcher (Glyder-IDE.command)'
      : 'Linux Desktop Entry (glyder-ide.desktop)';

  const terminalTitle =
    os === 'windows'
      ? 'Instant Windows Launcher (PowerShell)'
      : os === 'macos'
      ? 'Instant macOS Launcher (Terminal)'
      : 'Instant Linux Launcher (Bash)';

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
                Download Glyder IDE Desktop
              </h2>
              <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">
                Windows, macOS &amp; Linux — standalone IDE window only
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

          <div className="space-y-2.5">
            {backendMode === 'server' ? (
              <a
                href={serverDesktopUrl}
                download={archiveName}
                onClick={() => {
                  setError('');
                  setStatus(`Downloading ${archiveName}. Extract it and run the launcher inside.`);
                }}
                className="w-full px-4 py-3 rounded-lg bg-[#0f766e] hover:bg-[#0d625b] text-white text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Package className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">
                      Download {OS_LABELS[os]} Bundle (.zip)
                    </p>
                    <p className="text-[11px] text-white/80 truncate">{builderHint}</p>
                  </div>
                </div>
                <Download className="w-4 h-4 shrink-0" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => handleStaticDownload('desktop')}
                className="w-full px-4 py-3 rounded-lg bg-[#0f766e] hover:bg-[#0d625b] text-white text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Package className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">
                      Download {OS_LABELS[os]} Bundle (.zip)
                    </p>
                    <p className="text-[11px] text-white/80 truncate">{builderHint}</p>
                  </div>
                </div>
                <Download className="w-4 h-4 shrink-0" />
              </button>
            )}

            {backendMode === 'server' ? (
              <a
                href={serverLauncherUrl}
                download={launcherName}
                onClick={() => {
                  setError('');
                  setStatus(`Downloading ${launcherName} — opens straight into Glyder IDE.`);
                }}
                className="w-full px-4 py-2.5 rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] hover:border-[#14b8a6] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Monitor className="w-4 h-4 text-[#0f766e] dark:text-[#2dd4bf] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">
                      {launcherLabel}
                    </p>
                    <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] truncate">
                      Opens Glyder IDE in a frameless desktop window
                    </p>
                  </div>
                </div>
                <Download className="w-4 h-4 text-[#4e635d] shrink-0" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => handleStaticDownload('launcher')}
                className="w-full px-4 py-2.5 rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] hover:border-[#14b8a6] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Monitor className="w-4 h-4 text-[#0f766e] dark:text-[#2dd4bf] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">
                      {launcherLabel}
                    </p>
                    <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] truncate">
                      Opens Glyder IDE in a frameless desktop window
                    </p>
                  </div>
                </div>
                <Download className="w-4 h-4 text-[#4e635d] shrink-0" />
              </button>
            )}
          </div>

          <div className="p-3 rounded-lg bg-[#f4f8f6] dark:bg-[#0b1412] border border-[#d5e1dc] dark:border-[#213832] space-y-2">
            <p className="text-[11px] font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">
              Preview blocked the download? Use a direct link:
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={directDesktopUrl}
                download={archiveName}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f766e] dark:text-[#2dd4bf] hover:border-[#14b8a6]"
              >
                <ExternalLink className="w-3 h-3" />
                Open direct download link
              </a>
              <button
                type="button"
                onClick={() => void copyText(fullDirectDownloadUrl, 'url')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer"
              >
                {copiedUrl ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                {copiedUrl ? 'Link Copied' : 'Copy Download Link'}
              </button>
              <a
                href={ideUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6]"
              >
                <ExternalLink className="w-3 h-3" />
                Open IDE in Full Tab
              </a>
            </div>
            <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">
              On Chrome or Edge in a full tab, click the <strong>Install</strong> icon in the address bar to pin Glyder IDE directly as a native app window.
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[#f4f8f6] dark:bg-[#0b1412] border border-[#d5e1dc] dark:border-[#213832] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#2dd4bf]" />
                {terminalTitle}
              </p>
              <button
                type="button"
                onClick={() => void copyText(quickCommand, 'cmd')}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer shrink-0"
              >
                {copiedCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedCmd ? 'Copied!' : 'Copy Command'}
              </button>
            </div>
            <pre className="p-2 rounded bg-white dark:bg-[#101c19] border border-[#d5e1dc] dark:border-[#213832] text-[10px] font-mono text-[#374151] dark:text-[#c8ddd7] overflow-x-auto whitespace-pre-wrap break-all">
              {quickCommand}
            </pre>
            <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">
              Creates a local Glyder shortcut on your Desktop and launches the standalone IDE immediately (no remote scripts).
            </p>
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
