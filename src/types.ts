export type ActivityId =
  | 'explorer'
  | 'search'
  | 'git'
  | 'debug'
  | 'runtimes'
  | 'dependencies'
  | 'api'
  | 'database'
  | 'architecture'
  | 'tests'
  | 'toolbox'
  | 'notebook'
  | 'projects'
  | 'history'
  | 'settings';

export type RightPanelTab = 'browser' | 'ai';
export type BottomPanelTab = 'terminal' | 'problems' | 'console' | 'output';

export interface ProjectMeta {
  id: string;
  name: string;
  template: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  favorite?: boolean;
  notes?: string;
  tasks?: Array<{ id: string; title: string; done: boolean }>;
  runtimeHint?: string;
}

export interface FileNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  size?: number;
  children?: FileNode[];
}

export interface OpenTab {
  path: string;
  content: string;
  savedContent: string;
  language: string;
}

export interface DiagnosticItem {
  id: string;
  source: 'terminal' | 'browser' | 'output' | 'editor';
  severity: 'error' | 'warning' | 'info';
  message: string;
  file?: string;
  line?: number;
  column?: number;
  timestamp: string;
}

export interface BrowserLog {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error';
  text: string;
  timestamp: string;
  file?: string;
  line?: number;
}

export interface RuntimeInfo {
  id: string;
  language: string;
  name: string;
  command: string;
  installed: boolean;
  version: string | null;
  path: string | null;
  installHint: string;
}

export interface DependencyReport {
  ecosystem: string;
  manifestFile: string | null;
  dependencies: Array<{
    name: string;
    version: string;
    section: string;
    ecosystem: string;
  }>;
  runtimeRequired: string;
}

export interface GitOverview {
  initialized: boolean;
  branch: string;
  branches: string[];
  changes: Array<{ status: string; staged: boolean; path: string }>;
  commits: Array<{ hash: string; author: string; date: string; message: string }>;
}

export interface TableSchema {
  name: string;
  rowCount: number;
  columns: Array<{
    cid: number;
    name: string;
    type: string;
    notnull: number;
    dflt_value: string | null;
    pk: number;
  }>;
  foreignKeys: Array<{ table: string; from: string; to: string }>;
  indexes: Array<{ name: string; unique: number }>;
}

export interface QueryResult {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  durationMs: number;
  changes?: number;
  warning?: string;
}

export interface SearchMatch {
  path: string;
  line: number;
  column: number;
  preview: string;
}

export interface EditorSettings {
  theme: 'dark' | 'light';
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  autoSave: boolean;
  showMinimapHints: boolean;
}

export interface ArchNode {
  id: string;
  label: string;
  kind: 'client' | 'service' | 'database' | 'queue' | 'ai';
  x: number;
  y: number;
}

export interface ArchEdge {
  id: string;
  from: string;
  to: string;
  label: string;
}

export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'groq' | 'openrouter' | 'custom';

export interface ByokAiConfig {
  provider: AiProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string;
  useServerDefault: boolean;
}

export interface AutoFixProposal {
  filePath: string;
  originalContent: string;
  patchedCode: string;
  summary: string;
  errorMessage: string;
  errorLine?: number;
  model?: string;
  provider?: AiProviderId;
}

export type SnapshotTrigger = 'manual' | 'save' | 'ai-patch' | 'run' | 'restore-backup';

export interface SnapshotSummary {
  id: string;
  label: string;
  trigger: SnapshotTrigger;
  createdAt: string;
  fileCount: number;
  files: string[];
}

export interface SnapshotFileDiff {
  path: string;
  status: 'modified' | 'added' | 'removed' | 'unchanged';
  added: number;
  removed: number;
  diff: string;
}

export interface SnapshotDetail extends SnapshotSummary {
  diffs: SnapshotFileDiff[];
}

export type PackageEcosystem = 'npm' | 'pip';

export interface RegistryPackage {
  name: string;
  version: string;
  description: string;
  ecosystem: PackageEcosystem;
  links?: string;
}

