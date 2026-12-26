import { useState } from 'react';
import { Check, Plus, Star } from 'lucide-react';
import type { ProjectMeta } from '../types';

interface ProjectsViewProps {
  projects: ProjectMeta[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onCreateProject: (payload: { name: string; template: string; description?: string }) => Promise<void>;
  onUpdateProject: (id: string, payload: Partial<ProjectMeta>) => Promise<void>;
}

const TEMPLATES = [
  { id: 'web', label: 'Web App (HTML/CSS/JS)' },
  { id: 'node', label: 'Node.js Service & Tests' },
  { id: 'python', label: 'Python Script & unittest' },
  { id: 'java', label: 'Java Maven Project' },
  { id: 'cpp', label: 'C++ Console App' },
];

export function ProjectsView({
  projects,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onUpdateProject,
}: ProjectsViewProps) {
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('web');
  const [description, setDescription] = useState('');
  const [newTask, setNewTask] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const active = projects.find((p) => p.id === activeProjectId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError('');
    try {
      await onCreateProject({ name: name.trim(), template, description: description.trim() });
      setName('');
      setDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Project Manager</h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
            Create multi-language projects on disk, switch workspaces, and track project tasks
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-8">
        {/* Create new project */}
        <section className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] p-5">
          <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] mb-3">
            New Project from Template
          </h2>
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Project name (e.g. Chord Analytics)"
              className="md:col-span-4 px-3 py-2 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
            />
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              className="md:col-span-3 px-3 py-2 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
            >
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description (optional)"
              className="md:col-span-3 px-3 py-2 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
            />
            <button
              type="submit"
              disabled={busy || !name.trim()}
              className="md:col-span-2 flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Create
            </button>
          </form>
          {error && <p className="text-xs text-red-500 mt-2">{error}</p>}
        </section>

        {/* Project list */}
        <section>
          <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] mb-3">
            Workspace Projects ({projects.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((p) => {
              const isActive = p.id === activeProjectId;
              return (
                <div
                  key={p.id}
                  className={`p-4 rounded-lg border bg-white dark:bg-[#101c19] flex flex-col justify-between gap-3 ${
                    isActive
                      ? 'border-[#14b8a6]'
                      : 'border-[#d5e1dc] dark:border-[#213832]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">
                        {p.name}
                      </h3>
                      <button
                        onClick={() => void onUpdateProject(p.id, { favorite: !p.favorite })}
                        title="Toggle favorite"
                        className="text-[#4e635d] hover:text-amber-500 cursor-pointer"
                      >
                        <Star className={`w-4 h-4 ${p.favorite ? 'fill-amber-400 text-amber-400' : ''}`} />
                      </button>
                    </div>
                    <p className="text-xs text-[#4e635d] dark:text-[#8aa39c] mt-1">
                      {p.description || `${p.template} workspace`}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#d5e1dc] dark:border-[#213832] text-[11px]">
                    <span className="font-mono text-[#4e635d] dark:text-[#8aa39c]">
                      {p.template} · {p.runtimeHint || 'node'}
                    </span>
                    <button
                      onClick={() => onSelectProject(p.id)}
                      className={`font-medium cursor-pointer ${
                        isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#0f766e] dark:text-[#2dd4bf]'
                      }`}
                    >
                      {isActive ? 'Active' : 'Open'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Active project tasks */}
        {active && (
          <section className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] p-5 space-y-3">
            <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">
              Tasks · {active.name}
            </h2>
            <div className="divide-y divide-[#d5e1dc] dark:divide-[#213832]">
              {(active.tasks || []).map((task) => (
                <button
                  key={task.id}
                  onClick={() => {
                    const nextTasks = (active.tasks || []).map((t) =>
                      t.id === task.id ? { ...t, done: !t.done } : t,
                    );
                    void onUpdateProject(active.id, { tasks: nextTasks });
                  }}
                  className="w-full py-2 flex items-center gap-2.5 text-left text-xs cursor-pointer"
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                      task.done
                        ? 'bg-[#0f766e] border-[#0f766e] text-white'
                        : 'border-[#d5e1dc] dark:border-[#334155]'
                    }`}
                  >
                    {task.done && <Check className="w-3 h-3" />}
                  </span>
                  <span className={task.done ? 'line-through text-[#4e635d]' : 'text-[#0f1f1b] dark:text-[#e6f2ef]'}>
                    {task.title}
                  </span>
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTask.trim()) return;
                const nextTasks = [
                  ...(active.tasks || []),
                  { id: `t-${Date.now()}`, title: newTask.trim(), done: false },
                ];
                void onUpdateProject(active.id, { tasks: nextTasks });
                setNewTask('');
              }}
              className="flex items-center gap-2 pt-2"
            >
              <input
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
                placeholder="Add a project task..."
                className="flex-1 px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium rounded bg-[#0f766e] text-white cursor-pointer"
              >
                Add
              </button>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}
