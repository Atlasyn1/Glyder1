import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Save } from 'lucide-react';
import type { ProjectMeta } from '../types';

interface NotebookViewProps {
  project: ProjectMeta;
  onSaveNotes: (notes: string) => Promise<void>;
}

export function NotebookView({ project, onSaveNotes }: NotebookViewProps) {
  const [notes, setNotes] = useState(project.notes || '');
  const [status, setStatus] = useState('');

  useEffect(() => {
    setNotes(project.notes || '');
  }, [project.id, project.notes]);

  const handleSave = async () => {
    await onSaveNotes(notes);
    setStatus('Saved');
    setTimeout(() => setStatus(''), 2000);
  };

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Documentation &amp; Notebook</h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">{project.name} · Markdown notes &amp; snippets</p>
        </div>
        <div className="flex items-center gap-3">
          {status && <span className="text-xs text-emerald-600 dark:text-emerald-400">{status}</span>}
          <button
            onClick={() => void handleSave()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Notes
          </button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 min-h-0 divide-y lg:divide-y-0 lg:divide-x divide-[#d5e1dc] dark:divide-[#213832]">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="# Engineering Notes..."
          className="w-full h-full p-5 font-mono text-xs leading-6 bg-white dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef] resize-none focus:outline-none"
        />
        <div className="h-full overflow-y-auto p-6 bg-[#f7faf8] dark:bg-[#101c19] prose prose-sm dark:prose-invert max-w-none">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{notes || '*Start typing Markdown notes on the left.*'}</ReactMarkdown>
        </div>
      </div>
    </div>
  );
}
