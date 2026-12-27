import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ActivityId } from '../types';

interface PaletteAction {
  id: string;
  label: string;
  category: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (id: ActivityId) => void;
  onToggleTheme: () => void;
  onRunActive: () => void;
  onOpenFile: (path: string) => void;
  onDownloadDesktop: () => void;
  onToggleSidebar: () => void;
  onMoveExplorer: () => void;
  onMoveTerminal: () => void;
  onToggleTerminal: () => void;
  onResetLayout: () => void;
  onGoToLine: () => void;
  filePaths: string[];
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onToggleTheme,
  onRunActive,
  onOpenFile,
  onDownloadDesktop,
  onToggleSidebar,
  onMoveExplorer,
  onMoveTerminal,
  onToggleTerminal,
  onResetLayout,
  onGoToLine,
  filePaths,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  const actions = useMemo<PaletteAction[]>(() => {
    const tools: Array<{ id: ActivityId; label: string }> = [
      { id: 'explorer', label: 'Open Explorer & Code Editor' },
      { id: 'search', label: 'Search Across Project Files' },
      { id: 'git', label: 'Open Source Control (Git)' },
      { id: 'history', label: 'Open Code Time-Machine (Snapshots)' },
      { id: 'debug', label: 'Open Error Intelligence & Debugging' },
      { id: 'runtimes', label: 'Open Runtime Manager' },
      { id: 'dependencies', label: 'Open Dependencies & Package Installer' },
      { id: 'api', label: 'Open API Studio' },
      { id: 'database', label: 'Open Database Studio (SQLite)' },
      { id: 'architecture', label: 'Open Visual Architecture Studio' },
      { id: 'tests', label: 'Open Testing Lab' },
      { id: 'toolbox', label: 'Open Developer Toolbox' },
      { id: 'notebook', label: 'Open Documentation & Notebook' },
      { id: 'projects', label: 'Open Project Manager' },
      { id: 'settings', label: 'Open Settings & AI API Key' },
    ];

    return [
      { id: 'run', label: 'Run Active File / Project', category: 'Command', run: onRunActive },
      { id: 'goto', label: 'Go to Line (Ctrl+G)', category: 'Editor', run: onGoToLine },
      { id: 'dl-win', label: 'Download Windows Desktop App (.zip / .exe builder)', category: 'Desktop', run: onDownloadDesktop },
      { id: 'toggle-sidebar', label: 'Toggle Explorer Sidebar (Ctrl+B)', category: 'Layout', run: onToggleSidebar },
      { id: 'move-explorer', label: 'Move Explorer Side (Left ↔ Right)', category: 'Layout', run: onMoveExplorer },
      { id: 'toggle-terminal', label: 'Toggle Terminal Panel (Ctrl+`)', category: 'Layout', run: onToggleTerminal },
      { id: 'move-terminal', label: 'Move Terminal Position (Bottom ↔ Right)', category: 'Layout', run: onMoveTerminal },
      { id: 'reset-layout', label: 'Reset Workspace Layout', category: 'Layout', run: onResetLayout },
      { id: 'theme', label: 'Toggle Light / Dark Theme', category: 'Appearance', run: onToggleTheme },
      ...tools.map((t) => ({ id: `nav-${t.id}`, label: t.label, category: 'Workspace', run: () => onNavigate(t.id) })),
      ...filePaths.slice(0, 60).map((p) => ({
        id: `file-${p}`,
        label: p,
        category: 'File',
        run: () => onOpenFile(p),
      })),
    ];
  }, [
    filePaths,
    onDownloadDesktop,
    onGoToLine,
    onMoveExplorer,
    onMoveTerminal,
    onNavigate,
    onOpenFile,
    onResetLayout,
    onRunActive,
    onToggleSidebar,
    onToggleTerminal,
    onToggleTheme,
  ]);

  if (!open) return null;

  const filtered = actions.filter((a) =>
    `${a.label} ${a.category}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 h-12 flex items-center gap-3 border-b border-[#d5e1dc] dark:border-[#213832]">
          <Search className="w-4 h-4 text-[#4e635d]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && filtered[0]) {
                filtered[0].run();
                setQuery('');
                onClose();
              }
            }}
            placeholder="Search commands, layout actions, or project files..."
            className="flex-1 bg-transparent text-sm text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none"
          />
          <button
            onClick={onClose}
            className="text-[11px] font-mono text-[#4e635d] px-1.5 py-0.5 rounded border border-[#d5e1dc] dark:border-[#213832] cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-[#d5e1dc] dark:divide-[#213832]">
          {filtered.length === 0 ? (
            <p className="p-4 text-xs text-[#4e635d]">No matching commands or files.</p>
          ) : (
            filtered.slice(0, 35).map((action) => (
              <button
                key={action.id}
                onClick={() => {
                  action.run();
                  setQuery('');
                  onClose();
                }}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-4 text-left hover:bg-[#f7faf8] dark:hover:bg-[#162622] cursor-pointer"
              >
                <span className="text-xs font-medium text-[#0f1f1b] dark:text-[#e6f2ef] truncate">
                  {action.label}
                </span>
                <span className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] shrink-0">
                  {action.category}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
