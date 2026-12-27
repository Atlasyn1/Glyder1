import { useState } from 'react';
import { CheckCircle2, Download, Monitor, Package, Terminal, X } from 'lucide-react';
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

export function DesktopDownloadModal({ open, onClose }: DesktopDownloadModalProps) {
  const [os, setOs] = useState<TargetOs>(() => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
    if (ua.includes('mac')) return 'macos';
    if (ua.includes('linux')) return 'linux';
    return 'windows';
  });
  const [status, setStatus] = useState('');

  if (!open) return null;

  const handleDownload = async (kind: 'desktop' | 'launcher') => {
    const mode = await detectBackendMode();
    if (mode === 'static') {
      const filename =
        kind === 'desktop'
          ? triggerStaticDesktopBundleDownload(os)
          : triggerStaticLauncherDownload(os);
      setStatus(`Downloaded ${filename}`);
      window.setTimeout(() => setStatus(''), 5000);
      return;
    }

    const url = `/api/download/${kind}?os=${os}`;
    const filename =
      kind === 'desktop'
        ? os === 'windows'
          ? 'glyder-ide-windows.zip'
          : `glyder-ide-${os}.tar.gz`
        : os === 'windows'
        ? 'Glyder-IDE.bat'
        : os === 'macos'
        ? 'Glyder-IDE.command'
        : 'glyder-ide.desktop';

    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setStatus(`Downloading ${filename}`);
    window.setTimeout(() => setStatus(''), 5000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832]">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/glyder-logo.png"
              alt="Glyder logo"
              className="w-7 h-7 object-contain"
              referrerPolicy="no-referrer"
            />
            <div>
              <h2 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">
                Download Glyder IDE Desktop
              </h2>
              <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">
                Opens directly into the IDE window — no browser tabs, no website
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
                onClick={() => setOs(item)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer transition-colors ${
                  os === item
                    ? 'bg-white dark:bg-[#0b1412] text-[#0f1f1b] dark:text-white shadow-sm'
                    : 'text-[#4e635d] dark:text-[#8aa39c] hover:text-[#0f1f1b] dark:hover:text-white'
                }`}
              >
                {item === 'macos' ? 'macOS' : item}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            <button
              onClick={() => void handleDownload('desktop')}
              className="w-full px-4 py-3 rounded-lg bg-[#0f766e] hover:bg-[#0d625b] text-white text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Package className="w-5 h-5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold">
                    {os === 'windows'
                      ? 'Windows Desktop Bundle (.zip)'
                      : os === 'macos'
                      ? 'macOS Desktop Bundle (.tar.gz)'
                      : 'Linux Desktop Bundle (.tar.gz)'}
                  </p>
                  <p className="text-[11px] text-white/80 truncate">
                    {os === 'windows'
                      ? 'Includes Glyder.vbs silent app launcher + build-windows-exe.bat'
                      : 'Electron desktop shell + native installer builder'}
                  </p>
                </div>
              </div>
              <Download className="w-4 h-4 shrink-0" />
            </button>

            <button
              onClick={() => void handleDownload('launcher')}
              className="w-full px-4 py-2.5 rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] hover:border-[#14b8a6] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Monitor className="w-4 h-4 text-[#0f766e] dark:text-[#2dd4bf] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">
                    {os === 'windows'
                      ? 'Quick Windows Launcher (Glyder-IDE.bat)'
                      : os === 'macos'
                      ? 'Quick macOS Launcher (Glyder-IDE.command)'
                      : 'Linux Desktop Entry (glyder-ide.desktop)'}
                  </p>
                  <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] truncate">
                    Double-click to open Glyder IDE in its own frameless app window
                  </p>
                </div>
              </div>
              <Download className="w-4 h-4 text-[#4e635d] shrink-0" />
            </button>
          </div>

          {os === 'windows' && (
            <div className="p-3 rounded-lg bg-[#f4f8f6] dark:bg-[#0b1412] border border-[#d5e1dc] dark:border-[#213832] space-y-1.5 text-[11px] text-[#374151] dark:text-[#c8ddd7]">
              <p className="font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#2dd4bf]" />
                How to get a native Windows .exe
              </p>
              <p>
                1. Extract <span className="font-mono">glyder-ide-windows.zip</span> and double-click <span className="font-mono">Glyder.vbs</span> to launch the IDE immediately with zero setup.
              </p>
              <p>
                2. To compile real <span className="font-mono">Glyder-Setup.exe</span> &amp; <span className="font-mono">Glyder-Portable.exe</span>, double-click <span className="font-mono">build-windows-exe.bat</span> (or run the included GitHub Actions workflow in the cloud for free).
              </p>
            </div>
          )}

          {status && (
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{status}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
