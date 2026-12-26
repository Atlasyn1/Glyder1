import type {
  AiProviderId,
  ByokAiConfig,
  DependencyReport,
  FileNode,
  GitOverview,
  PackageEcosystem,
  ProjectMeta,
  QueryResult,
  RegistryPackage,
  RuntimeInfo,
  SearchMatch,
  SnapshotDetail,
  SnapshotSummary,
  SnapshotTrigger,
  TableSchema,
} from '../types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  listProjects: () => request<{ projects: ProjectMeta[] }>('/api/projects'),
  createProject: (payload: { name: string; template: string; description?: string }) =>
    request<{ project: ProjectMeta }>('/api/projects', { method: 'POST', body: JSON.stringify(payload) }),
  updateProjectMeta: (projectId: string, payload: Partial<ProjectMeta>) =>
    request<{ project: ProjectMeta }>(`/api/projects/${encodeURIComponent(projectId)}/meta`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getFileTree: (projectId: string) =>
    request<{ tree: FileNode[] }>(`/api/projects/${encodeURIComponent(projectId)}/tree`),
  readFile: (projectId: string, path: string) =>
    request<{ content: string; size: number; path: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(path)}`,
    ),
  saveFile: (projectId: string, path: string, content: string) =>
    request<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}/file`, {
      method: 'PUT',
      body: JSON.stringify({ path, content }),
    }),
  createEntry: (projectId: string, path: string, type: 'file' | 'directory') =>
    request<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}/entry`, {
      method: 'POST',
      body: JSON.stringify({ path, type }),
    }),
  renameEntry: (projectId: string, oldPath: string, newPath: string) =>
    request<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}/rename`, {
      method: 'POST',
      body: JSON.stringify({ oldPath, newPath }),
    }),
  deleteEntry: (projectId: string, path: string) =>
    request<{ ok: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/entry?path=${encodeURIComponent(path)}`,
      { method: 'DELETE' },
    ),
  search: (projectId: string, q: string, regex = false, caseSensitive = false) =>
    request<{ matches: SearchMatch[] }>(
      `/api/projects/${encodeURIComponent(projectId)}/search?q=${encodeURIComponent(q)}&regex=${regex}&caseSensitive=${caseSensitive}`,
    ),
  getDependencies: (projectId: string) =>
    request<DependencyReport>(`/api/projects/${encodeURIComponent(projectId)}/dependencies`),

  getRuntimes: () => request<{ runtimes: RuntimeInfo[] }>('/api/runtimes'),

  runCommand: (projectId: string, command: string) =>
    request<{
      command: string;
      stdout: string;
      stderr: string;
      exitCode: number | null;
      durationMs: number;
      parsedErrors: Array<{ file: string; line: number; column: number; message: string }>;
    }>(`/api/projects/${encodeURIComponent(projectId)}/terminal/run`, {
      method: 'POST',
      body: JSON.stringify({ command }),
    }),

  runFile: (projectId: string, path: string) =>
    request<{
      language: string;
      command: string;
      installed: boolean;
      stdout: string;
      stderr: string;
      exitCode: number | null;
      durationMs: number;
      installHint?: { windows: string; macos: string; linux: string };
      parsedErrors: Array<{ file: string; line: number; column: number; message: string }>;
      openPreview?: boolean;
    }>(`/api/projects/${encodeURIComponent(projectId)}/run-file`, {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),

  gitStatus: (projectId: string) =>
    request<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/status`),
  gitInit: (projectId: string) =>
    request<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/init`, { method: 'POST' }),
  gitStage: (projectId: string, path?: string) =>
    request<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/stage`, {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),
  gitUnstage: (projectId: string, path: string) =>
    request<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/unstage`, {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),
  gitCommit: (projectId: string, message: string) =>
    request<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/commit`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),
  gitBranch: (projectId: string, name: string, action: 'create' | 'checkout') =>
    request<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/branch`, {
      method: 'POST',
      body: JSON.stringify({ name, action }),
    }),
  gitDiff: (projectId: string, path: string, staged: boolean) =>
    request<{ diff: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/git/diff?path=${encodeURIComponent(path)}&staged=${staged}`,
    ),

  dbSchema: (projectId: string) =>
    request<{ tables: TableSchema[] }>(`/api/projects/${encodeURIComponent(projectId)}/db/schema`),
  dbQuery: (projectId: string, sql: string, confirmDestructive = false) =>
    request<QueryResult>(`/api/projects/${encodeURIComponent(projectId)}/db/query`, {
      method: 'POST',
      body: JSON.stringify({ sql, confirmDestructive }),
    }),

  proxyRequest: (payload: { url: string; method: string; headers?: Record<string, string>; body?: string }) =>
    request<{
      status: number;
      statusText: string;
      durationMs: number;
      sizeBytes: number;
      headers: Record<string, string>;
      body: string;
    }>('/api/proxy', { method: 'POST', body: JSON.stringify(payload) }),

  checkErrors: (projectId: string, path: string) =>
    request<{
      diagnostics: Array<{ file: string; line: number; column: number; severity: 'error' | 'warning'; message: string }>;
    }>(`/api/projects/${encodeURIComponent(projectId)}/check-errors`, {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),

  listSnapshots: (projectId: string) =>
    request<{ snapshots: SnapshotSummary[] }>(`/api/projects/${encodeURIComponent(projectId)}/snapshots`),
  createSnapshot: (projectId: string, label?: string, trigger: SnapshotTrigger = 'manual') =>
    request<{ snapshot: SnapshotSummary }>(`/api/projects/${encodeURIComponent(projectId)}/snapshots`, {
      method: 'POST',
      body: JSON.stringify({ label, trigger }),
    }),
  getSnapshot: (projectId: string, snapshotId: string) =>
    request<SnapshotDetail>(
      `/api/projects/${encodeURIComponent(projectId)}/snapshots/${encodeURIComponent(snapshotId)}`,
    ),
  restoreSnapshot: (projectId: string, snapshotId: string, path?: string) =>
    request<{ restoredFiles: string[]; backupId: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
      { method: 'POST', body: JSON.stringify({ path }) },
    ),
  deleteSnapshot: (projectId: string, snapshotId: string) =>
    request<{ ok: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/snapshots/${encodeURIComponent(snapshotId)}`,
      { method: 'DELETE' },
    ),

  searchPackages: (ecosystem: PackageEcosystem, q: string) =>
    request<{ packages: RegistryPackage[] }>(
      `/api/packages/search?ecosystem=${encodeURIComponent(ecosystem)}&q=${encodeURIComponent(q)}`,
    ),
  installPackage: (projectId: string, ecosystem: PackageEcosystem, name: string, dev = false) =>
    request<{ stdout: string; stderr: string; exitCode: number; command: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/packages/install`,
      { method: 'POST', body: JSON.stringify({ ecosystem, name, dev }) },
    ),
  uninstallPackage: (projectId: string, ecosystem: PackageEcosystem, name: string) =>
    request<{ stdout: string; stderr: string; exitCode: number; command: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/packages/uninstall`,
      { method: 'POST', body: JSON.stringify({ ecosystem, name }) },
    ),

  aiStatus: () => request<{ hasServerGeminiKey: boolean }>('/api/ai/status'),
  aiTest: (aiConfig: ByokAiConfig) =>
    request<{ ok: boolean; provider: AiProviderId; model: string; message: string }>('/api/ai/test', {
      method: 'POST',
      body: JSON.stringify({ aiConfig }),
    }),
  aiAssist: (payload: {
    prompt: string;
    action?: string;
    filePath?: string;
    fileContent?: string;
    language?: string;
    diagnosticsSummary?: string;
    aiConfig?: ByokAiConfig;
  }) =>
    request<{ text: string; model: string; provider: AiProviderId }>('/api/ai/assist', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  aiAutoFix: (payload: {
    filePath: string;
    fileContent: string;
    language?: string;
    errorMessage: string;
    errorLine?: number;
    aiConfig?: ByokAiConfig;
  }) =>
    request<{ summary: string; patchedCode: string; model: string; provider: AiProviderId }>('/api/ai/autofix', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export function detectLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    jsx: 'jsx',
    ts: 'typescript',
    tsx: 'tsx',
    py: 'python',
    java: 'java',
    c: 'c',
    h: 'c',
    cpp: 'cpp',
    hpp: 'cpp',
    cc: 'cpp',
    rs: 'rust',
    php: 'php',
    html: 'html',
    htm: 'html',
    css: 'css',
    json: 'json',
    sql: 'sql',
    md: 'markdown',
    xml: 'xml',
    svg: 'xml',
    yaml: 'yaml',
    yml: 'yaml',
    txt: 'text',
    sh: 'bash',
  };
  return map[ext] || 'text';
}
