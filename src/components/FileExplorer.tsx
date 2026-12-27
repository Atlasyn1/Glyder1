import { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  File,
  FilePlus,
  Folder,
  FolderMinus,
  FolderPlus,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { FileNode } from '../types';

interface FileExplorerProps {
  projectName: string;
  tree: FileNode[];
  activePath: string | null;
  onOpenFile: (path: string) => void;
  onCreateEntry: (path: string, type: 'file' | 'directory') => Promise<void>;
  onRenameEntry: (oldPath: string, newPath: string) => Promise<void>;
  onDuplicateFile: (path: string) => Promise<void>;
  onDeleteEntry: (path: string) => Promise<void>;
  onUploadFiles: (files: Array<{ name: string; content: string }>) => Promise<void>;
  onDownloadFile: (path: string) => void;
  onExportProjectZip: () => void;
  onRefresh: () => void;
}

export function FileExplorer({
  projectName,
  tree,
  activePath,
  onOpenFile,
  onCreateEntry,
  onRenameEntry,
  onDuplicateFile,
  onDeleteEntry,
  onUploadFiles,
  onDownloadFile,
  onExportProjectZip,
  onRefresh,
}: FileExplorerProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['src', 'tests', '.chordcode']));
  const [creating, setCreating] = useState<{ type: 'file' | 'directory'; parent: string } | null>(null);
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [error, setError] = useState('');
  const uploadRef = useRef<HTMLInputElement>(null);

  const toggleDir = (dirPath: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  };

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creating || !newName.trim()) return;
    setError('');
    const targetPath = creating.parent ? `${creating.parent}/${newName.trim()}` : newName.trim();
    try {
      await onCreateEntry(targetPath, creating.type);
      if (creating.type === 'file') {
        onOpenFile(targetPath);
      } else {
        setExpanded((prev) => new Set(prev).add(targetPath));
      }
      setCreating(null);
      setNewName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create entry');
    }
  };

  const handleSubmitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renaming || !renameValue.trim()) {
      setRenaming(null);
      return;
    }
    const clean = renameValue.trim().replace(/^[/\\]+/, '');
    if (clean === renaming) {
      setRenaming(null);
      return;
    }
    setError('');
    try {
      await onRenameEntry(renaming, clean);
      setRenaming(null);
      setRenameValue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename entry');
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const loaded: Array<{ name: string; content: string }> = [];
    for (const file of Array.from(fileList)) {
      try {
        const content = await file.text();
        loaded.push({ name: file.name, content });
      } catch {
        // skip unreadable binary
      }
    }
    if (loaded.length > 0) {
      await onUploadFiles(loaded);
    }
    e.target.value = '';
  };

  const renderNodes = (nodes: FileNode[], depth = 0) =>
    nodes.map((node) => {
      const isDir = node.type === 'directory';
      const isOpen = expanded.has(node.path);
      const isActive = node.path === activePath;
      const isRenaming = renaming === node.path;

      return (
        <div key={node.path}>
          {isRenaming ? (
            <form
              onSubmit={handleSubmitRename}
              style={{ paddingLeft: `${10 + depth * 12}px` }}
              className="py-1 pr-2 bg-[#f7faf8] dark:bg-[#0b1412]"
            >
              <input
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={() => setRenaming(null)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setRenaming(null);
                }}
                className="w-full px-1.5 py-0.5 text-xs rounded border border-[#14b8a6] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none"
              />
            </form>
          ) : (
            <div
              onClick={() => (isDir ? toggleDir(node.path) : onOpenFile(node.path))}
              style={{ paddingLeft: `${10 + depth * 12}px` }}
              className={`group h-7 pr-2 flex items-center justify-between text-xs cursor-pointer transition-colors ${
                isActive
                  ? 'bg-[#0f766e]/15 text-[#0f1f1b] dark:text-white font-medium'
                  : 'text-[#374151] dark:text-[#c8ddd7] hover:bg-[#ebf2ef] dark:hover:bg-[#162622]'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {isDir ? (
                  <>
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#4e635d]" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#4e635d]" />
                    )}
                    <Folder className="w-3.5 h-3.5 shrink-0 text-[#0f766e] dark:text-[#2dd4bf]" />
                  </>
                ) : (
                  <>
                    <span className="w-3.5 shrink-0" />
                    <File className="w-3.5 h-3.5 shrink-0 text-[#4e635d] dark:text-[#8aa39c]" />
                  </>
                )}
                <span className="truncate">{node.name}</span>
              </div>

              <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                {isDir && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpanded((prev) => new Set(prev).add(node.path));
                      setCreating({ type: 'file', parent: node.path });
                    }}
                    title="New file in folder"
                    className="p-0.5 rounded hover:bg-[#d5e1dc] dark:hover:bg-[#28443d] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
                  >
                    <FilePlus className="w-3 h-3" />
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setRenaming(node.path);
                    setRenameValue(node.path);
                  }}
                  title="Rename"
                  className="p-0.5 rounded hover:bg-[#d5e1dc] dark:hover:bg-[#28443d] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                </button>
                {!isDir && (
                  <>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDuplicateFile(node.path);
                      }}
                      title="Duplicate file"
                      className="p-0.5 rounded hover:bg-[#d5e1dc] dark:hover:bg-[#28443d] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDownloadFile(node.path);
                      }}
                      title="Download file"
                      className="p-0.5 rounded hover:bg-[#d5e1dc] dark:hover:bg-[#28443d] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                  </>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void onDeleteEntry(node.path);
                  }}
                  title="Delete"
                  className="p-0.5 rounded hover:bg-red-500/15 text-[#4e635d] hover:text-red-500 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
          {isDir && isOpen && node.children && node.children.length > 0 && renderNodes(node.children, depth + 1)}
        </div>
      );
    });

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#101c19]">
      <div className="h-9 px-3 flex items-center justify-between gap-1 border-b border-[#d5e1dc] dark:border-[#213832] shrink-0">
        <span className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] truncate">
          Explorer
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={() => setCreating({ type: 'file', parent: '' })}
            title="New File"
            className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <FilePlus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setCreating({ type: 'directory', parent: '' })}
            title="New Folder"
            className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => uploadRef.current?.click()}
            title="Upload file(s) from computer"
            className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onExportProjectZip}
            title="Export project as .zip"
            className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setExpanded(new Set())}
            title="Collapse all folders"
            className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <FolderMinus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onRefresh}
            title="Refresh Explorer"
            className="p-1 rounded hover:bg-[#ebf2ef] dark:hover:bg-[#162622] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <input
        ref={uploadRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => void handleFilesSelected(e)}
      />

      <div className="px-3 py-2 text-[11px] font-medium text-[#4e635d] dark:text-[#8aa39c] border-b border-[#d5e1dc] dark:border-[#213832] truncate shrink-0">
        {projectName}
      </div>

      {creating && (
        <form onSubmit={handleSubmitCreate} className="p-2 border-b border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#0b1412]">
          <label className="block text-[11px] text-[#4e635d] dark:text-[#8aa39c] mb-1">
            New {creating.type} {creating.parent ? `in ${creating.parent}` : 'at root'}
          </label>
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setCreating(null);
                setNewName('');
              }
            }}
            placeholder={creating.type === 'file' ? 'example.js' : 'components'}
            className="w-full px-2 py-1 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
          />
          {error && <p className="text-[11px] text-red-500 mt-1">{error}</p>}
          <div className="flex items-center gap-2 mt-1.5">
            <button
              type="submit"
              className="px-2.5 py-1 text-[11px] font-medium rounded bg-[#0f766e] text-white cursor-pointer"
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => {
                setCreating(null);
                setNewName('');
                setError('');
              }}
              className="px-2 py-1 text-[11px] text-[#4e635d] dark:text-[#8aa39c] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && !creating && (
        <p className="px-3 py-1.5 text-[11px] text-red-500 bg-red-500/5 border-b border-red-500/20">
          {error}
        </p>
      )}

      <div className="flex-1 overflow-y-auto py-1">
        {tree.length === 0 ? (
          <p className="px-3 py-4 text-xs text-[#4e635d] dark:text-[#8aa39c]">No files in this project yet.</p>
        ) : (
          renderNodes(tree)
        )}
      </div>
    </div>
  );
}
