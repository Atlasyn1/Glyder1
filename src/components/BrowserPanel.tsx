import { useEffect, useMemo, useState } from 'react';
import { Monitor, RefreshCw, Smartphone, Tablet } from 'lucide-react';
import type { BrowserLog, OpenTab } from '../types';

interface BrowserPanelProps {
  projectId: string;
  tabs: OpenTab[];
  htmlContent: string | null;
  cssContent: string | null;
  jsContent: string | null;
  onLog: (log: BrowserLog) => void;
  onJumpToFile: (file: string, line?: number) => void;
}

export function BrowserPanel({
  projectId,
  htmlContent,
  cssContent,
  jsContent,
  onLog,
}: BrowserPanelProps) {
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [reloadKey, setReloadKey] = useState(0);
  const [address, setAddress] = useState(`preview://${projectId}/index.html`);

  useEffect(() => {
    setAddress(`preview://${projectId}/index.html`);
  }, [projectId]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || event.data.__chordcode !== true) return;
      const level = (['log', 'info', 'warn', 'error'].includes(event.data.level)
        ? event.data.level
        : 'log') as BrowserLog['level'];
      const text = String(event.data.text || '');
      const locMatch = /([a-zA-Z0-9_./-]+\.(?:js|ts|html|css)):(\d+)/.exec(text);
      onLog({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        level,
        text,
        timestamp: new Date().toLocaleTimeString(),
        file: locMatch ? locMatch[1] : undefined,
        line: locMatch ? Number(locMatch[2]) : undefined,
      });
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onLog]);

  const srcDoc = useMemo(() => {
    if (!htmlContent) {
      return `<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:24px;background:#0d1117;color:#8aa39c;margin:0"><h3 style="color:#e6f2ef;margin:0 0 8px">No index.html found</h3><p style="margin:0;font-size:13px">Add an index.html file to this project to inspect a live browser preview inside Glyder.</p></body></html>`;
    }

    const consoleBridge = `<script>
      (function () {
        function send(level, args) {
          var text = Array.prototype.slice.call(args).map(function (a) {
            try { return typeof a === 'object' ? JSON.stringify(a) : String(a); } catch (e) { return String(a); }
          }).join(' ');
          window.parent.postMessage({ __chordcode: true, level: level, text: text }, '*');
        }
        ['log', 'info', 'warn', 'error'].forEach(function (lvl) {
          var orig = console[lvl];
          console[lvl] = function () {
            send(lvl, arguments);
            if (orig) orig.apply(console, arguments);
          };
        });
        window.addEventListener('error', function (e) {
          send('error', [e.message + (e.lineno ? ' at app.js:' + e.lineno : '')]);
        });
      })();
    </script>`;

    let doc = htmlContent;
    if (cssContent) {
      doc = doc.replace(/<link[^>]*href=["']styles\.css["'][^>]*>/i, `<style>${cssContent}</style>`);
      if (!doc.includes(cssContent)) {
        doc = doc.replace('</head>', `<style>${cssContent}</style></head>`);
      }
    }
    doc = doc.replace('<head>', `<head>${consoleBridge}`);
    if (jsContent) {
      doc = doc.replace(/<script[^>]*src=["']app\.js["'][^>]*><\/script>/i, `<script>${jsContent}<\/script>`);
    }
    return doc;
  }, [htmlContent, cssContent, jsContent, reloadKey]);

  const widthClass =
    viewport === 'mobile' ? 'w-[375px] max-w-full' : viewport === 'tablet' ? 'w-[680px] max-w-full' : 'w-full';

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412]">
      <div className="h-9 px-2 flex items-center gap-1.5 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <button
          onClick={() => setReloadKey((k) => k + 1)}
          title="Reload preview"
          className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
        <input
          value={address}
          readOnly
          className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c]"
        />
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={() => setViewport('desktop')}
            title="Desktop viewport"
            className={`p-1 rounded cursor-pointer ${
              viewport === 'desktop'
                ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                : 'text-[#4e635d] dark:text-[#8aa39c]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setViewport('tablet')}
            title="Tablet viewport"
            className={`p-1 rounded cursor-pointer ${
              viewport === 'tablet'
                ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                : 'text-[#4e635d] dark:text-[#8aa39c]'
            }`}
          >
            <Tablet className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setViewport('mobile')}
            title="Mobile viewport"
            className={`p-1 rounded cursor-pointer ${
              viewport === 'mobile'
                ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                : 'text-[#4e635d] dark:text-[#8aa39c]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto flex justify-center p-2">
        <iframe
          key={`${projectId}-${reloadKey}`}
          title="Glyder Live Browser Preview"
          srcDoc={srcDoc}
          sandbox="allow-scripts"
          className={`${widthClass} h-full rounded border border-[#d5e1dc] dark:border-[#213832] bg-white`}
        />
      </div>
    </div>
  );
}
