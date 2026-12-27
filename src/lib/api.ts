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
import { localEngine } from './localEngine';

let modePromise: Promise<'server' | 'static'> | null = null;
let detectedMode: 'server' | 'static' | null = null;

export function getRuntimeMode(): 'server' | 'static' {
  return detectedMode || 'server';
}

export function detectBackendMode(): Promise<'server' | 'static'> {
  if (modePromise) return modePromise;
  modePromise = (async () => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 1400);
      const res = await fetch('/api/health', { signal: controller.signal, cache: 'no-store' });
      window.clearTimeout(timer);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json().catch(() => null)) as { ok?: boolean; mode?: string } | null;
        if (data?.ok && data?.mode === 'server') {
          detectedMode = 'server';
          return 'server';
        }
      }
    } catch {
      // Static host or offline — fall through cleanly to browser engine
    }
    detectedMode = 'static';
    return 'static';
  })();
  return modePromise;
}

async function serverRequest<T>(url: string, options?: RequestInit): Promise<T> {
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

async function withFallback<T>(
  serverFn: () => Promise<T>,
  staticFn: () => T | Promise<T>,
): Promise<T> {
  const mode = await detectBackendMode();
  if (mode === 'static') return staticFn();
  return serverFn();
}

export const api = {
  listProjects: () =>
    withFallback(
      () => serverRequest<{ projects: ProjectMeta[] }>('/api/projects'),
      () => localEngine.listProjects(),
    ),
  createProject: (payload: { name: string; template: string; description?: string }) =>
    withFallback(
      () => serverRequest<{ project: ProjectMeta }>('/api/projects', { method: 'POST', body: JSON.stringify(payload) }),
      () => localEngine.createProject(payload),
    ),
  updateProjectMeta: (projectId: string, payload: Partial<ProjectMeta>) =>
    withFallback(
      () =>
        serverRequest<{ project: ProjectMeta }>(`/api/projects/${encodeURIComponent(projectId)}/meta`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),
      () => localEngine.updateProjectMeta(projectId, payload),
    ),

  getFileTree: (projectId: string) =>
    withFallback(
      () => serverRequest<{ tree: FileNode[] }>(`/api/projects/${encodeURIComponent(projectId)}/tree`),
      () => localEngine.getFileTree(projectId),
    ),
  readFile: (projectId: string, path: string) =>
    withFallback(
      () =>
        serverRequest<{ content: string; size: number; path: string }>(
          `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(path)}`,
        ),
      () => localEngine.readFile(projectId, path),
    ),
  saveFile: (projectId: string, path: string, content: string) =>
    withFallback(
      () =>
        serverRequest<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}/file`, {
          method: 'PUT',
          body: JSON.stringify({ path, content }),
        }),
      () => localEngine.saveFile(projectId, path, content),
    ),
  createEntry: (projectId: string, path: string, type: 'file' | 'directory') =>
    withFallback(
      () =>
        serverRequest<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}/entry`, {
          method: 'POST',
          body: JSON.stringify({ path, type }),
        }),
      () => localEngine.createEntry(projectId, path, type),
    ),
  renameEntry: (projectId: string, oldPath: string, newPath: string) =>
    withFallback(
      () =>
        serverRequest<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}/rename`, {
          method: 'POST',
          body: JSON.stringify({ oldPath, newPath }),
        }),
      () => localEngine.renameEntry(projectId, oldPath, newPath),
    ),
  deleteEntry: (projectId: string, path: string) =>
    withFallback(
      () =>
        serverRequest<{ ok: boolean }>(
          `/api/projects/${encodeURIComponent(projectId)}/entry?path=${encodeURIComponent(path)}`,
          { method: 'DELETE' },
        ),
      () => localEngine.deleteEntry(projectId, path),
    ),
  search: (projectId: string, q: string, regex = false, caseSensitive = false) =>
    withFallback(
      () =>
        serverRequest<{ matches: SearchMatch[] }>(
          `/api/projects/${encodeURIComponent(projectId)}/search?q=${encodeURIComponent(q)}&regex=${regex}&caseSensitive=${caseSensitive}`,
        ),
      () => localEngine.search(projectId, q, regex, caseSensitive),
    ),
  getDependencies: (projectId: string) =>
    withFallback(
      () => serverRequest<DependencyReport>(`/api/projects/${encodeURIComponent(projectId)}/dependencies`),
      () => localEngine.getDependencies(projectId),
    ),

  getRuntimes: () =>
    withFallback(
      () => serverRequest<{ runtimes: RuntimeInfo[] }>('/api/runtimes'),
      () => localEngine.getRuntimes(),
    ),

  runCommand: (projectId: string, command: string) =>
    withFallback(
      () =>
        serverRequest<{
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
      () => localEngine.runCommand(projectId, command),
    ),

  runFile: (projectId: string, path: string) =>
    withFallback(
      () =>
        serverRequest<{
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
      () => localEngine.runFile(projectId, path),
    ),

  gitStatus: (projectId: string) =>
    withFallback(
      () => serverRequest<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/status`),
      () => localEngine.gitStatus(projectId),
    ),
  gitInit: (projectId: string) =>
    withFallback(
      () => serverRequest<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/init`, { method: 'POST' }),
      () => localEngine.gitInit(projectId),
    ),
  gitStage: (projectId: string, path?: string) =>
    withFallback(
      () =>
        serverRequest<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/stage`, {
          method: 'POST',
          body: JSON.stringify({ path }),
        }),
      () => localEngine.gitStage(projectId, path),
    ),
  gitUnstage: (projectId: string, path: string) =>
    withFallback(
      () =>
        serverRequest<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/unstage`, {
          method: 'POST',
          body: JSON.stringify({ path }),
        }),
      () => localEngine.gitUnstage(projectId, path),
    ),
  gitCommit: (projectId: string, message: string) =>
    withFallback(
      () =>
        serverRequest<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/commit`, {
          method: 'POST',
          body: JSON.stringify({ message }),
        }),
      () => localEngine.gitCommit(projectId, message),
    ),
  gitBranch: (projectId: string, name: string, action: 'create' | 'checkout') =>
    withFallback(
      () =>
        serverRequest<GitOverview>(`/api/projects/${encodeURIComponent(projectId)}/git/branch`, {
          method: 'POST',
          body: JSON.stringify({ name, action }),
        }),
      () => localEngine.gitBranch(projectId, name, action),
    ),
  gitDiff: (projectId: string, path: string, staged: boolean) =>
    withFallback(
      () =>
        serverRequest<{ diff: string }>(
          `/api/projects/${encodeURIComponent(projectId)}/git/diff?path=${encodeURIComponent(path)}&staged=${staged}`,
        ),
      () => localEngine.gitDiff(projectId, path),
    ),

  dbSchema: (projectId: string) =>
    withFallback(
      () => serverRequest<{ tables: TableSchema[] }>(`/api/projects/${encodeURIComponent(projectId)}/db/schema`),
      () => localEngine.dbSchema(projectId),
    ),
  dbQuery: (projectId: string, sql: string, confirmDestructive = false) =>
    withFallback(
      () =>
        serverRequest<QueryResult>(`/api/projects/${encodeURIComponent(projectId)}/db/query`, {
          method: 'POST',
          body: JSON.stringify({ sql, confirmDestructive }),
        }),
      () => localEngine.dbQuery(projectId, sql, confirmDestructive),
    ),

  proxyRequest: (payload: { url: string; method: string; headers?: Record<string, string>; body?: string }) =>
    withFallback(
      () =>
        serverRequest<{
          status: number;
          statusText: string;
          durationMs: number;
          sizeBytes: number;
          headers: Record<string, string>;
          body: string;
        }>('/api/proxy', { method: 'POST', body: JSON.stringify(payload) }),
      () => localEngine.proxyRequest(payload),
    ),

  checkErrors: (projectId: string, path: string) =>
    withFallback(
      () =>
        serverRequest<{
          diagnostics: Array<{ file: string; line: number; column: number; severity: 'error' | 'warning'; message: string }>;
        }>(`/api/projects/${encodeURIComponent(projectId)}/check-errors`, {
          method: 'POST',
          body: JSON.stringify({ path }),
        }),
      () => localEngine.checkErrors(projectId, path),
    ),

  listSnapshots: (projectId: string) =>
    withFallback(
      () => serverRequest<{ snapshots: SnapshotSummary[] }>(`/api/projects/${encodeURIComponent(projectId)}/snapshots`),
      () => localEngine.listSnapshots(projectId),
    ),
  createSnapshot: (projectId: string, label?: string, trigger: SnapshotTrigger = 'manual') =>
    withFallback(
      () =>
        serverRequest<{ snapshot: SnapshotSummary }>(`/api/projects/${encodeURIComponent(projectId)}/snapshots`, {
          method: 'POST',
          body: JSON.stringify({ label, trigger }),
        }),
      () => localEngine.createSnapshot(projectId, label, trigger),
    ),
  getSnapshot: (projectId: string, snapshotId: string) =>
    withFallback(
      () =>
        serverRequest<SnapshotDetail>(
          `/api/projects/${encodeURIComponent(projectId)}/snapshots/${encodeURIComponent(snapshotId)}`,
        ),
      () => localEngine.getSnapshot(projectId, snapshotId),
    ),
  restoreSnapshot: (projectId: string, snapshotId: string, path?: string) =>
    withFallback(
      () =>
        serverRequest<{ restoredFiles: string[]; backupId: string }>(
          `/api/projects/${encodeURIComponent(projectId)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
          { method: 'POST', body: JSON.stringify({ path }) },
        ),
      () => localEngine.restoreSnapshot(projectId, snapshotId, path),
    ),
  deleteSnapshot: (projectId: string, snapshotId: string) =>
    withFallback(
      () =>
        serverRequest<{ ok: boolean }>(
          `/api/projects/${encodeURIComponent(projectId)}/snapshots/${encodeURIComponent(snapshotId)}`,
          { method: 'DELETE' },
        ),
      () => localEngine.deleteSnapshot(projectId, snapshotId),
    ),

  searchPackages: (ecosystem: PackageEcosystem, q: string) =>
    withFallback(
      () =>
        serverRequest<{ packages: RegistryPackage[] }>(
          `/api/packages/search?ecosystem=${encodeURIComponent(ecosystem)}&q=${encodeURIComponent(q)}`,
        ),
      () => localEngine.searchPackages(ecosystem, q),
    ),
  installPackage: (projectId: string, ecosystem: PackageEcosystem, name: string, dev = false) =>
    withFallback(
      () =>
        serverRequest<{ stdout: string; stderr: string; exitCode: number; command: string }>(
          `/api/projects/${encodeURIComponent(projectId)}/packages/install`,
          { method: 'POST', body: JSON.stringify({ ecosystem, name, dev }) },
        ),
      () => localEngine.installPackage(projectId, ecosystem, name, dev),
    ),
  uninstallPackage: (projectId: string, ecosystem: PackageEcosystem, name: string) =>
    withFallback(
      () =>
        serverRequest<{ stdout: string; stderr: string; exitCode: number; command: string }>(
          `/api/projects/${encodeURIComponent(projectId)}/packages/uninstall`,
          { method: 'POST', body: JSON.stringify({ ecosystem, name }) },
        ),
      () => localEngine.uninstallPackage(projectId, ecosystem, name),
    ),

  aiStatus: () =>
    withFallback(
      () => serverRequest<{ hasServerGeminiKey: boolean }>('/api/ai/status'),
      () => localEngine.aiStatus(),
    ),
  aiTest: (aiConfig: ByokAiConfig) =>
    withFallback(
      () =>
        serverRequest<{ ok: boolean; provider: AiProviderId; model: string; message: string }>('/api/ai/test', {
          method: 'POST',
          body: JSON.stringify({ aiConfig }),
        }),
      () => localEngine.aiTest(aiConfig),
    ),
  aiAssist: (payload: {
    prompt: string;
    action?: string;
    filePath?: string;
    fileContent?: string;
    language?: string;
    diagnosticsSummary?: string;
    aiConfig?: ByokAiConfig;
  }) =>
    withFallback(
      () =>
        serverRequest<{ text: string; model: string; provider: AiProviderId }>('/api/ai/assist', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localEngine.aiAssist(payload),
    ),
  aiAutoFix: (payload: {
    filePath: string;
    fileContent: string;
    language?: string;
    errorMessage: string;
    errorLine?: number;
    aiConfig?: ByokAiConfig;
  }) =>
    withFallback(
      () =>
        serverRequest<{ summary: string; patchedCode: string; model: string; provider: AiProviderId }>('/api/ai/autofix', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localEngine.aiAutoFix(payload),
    ),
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
