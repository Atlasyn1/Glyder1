import fs from 'node:fs';
import path from 'node:path';
import { resolveProjectDir, resolveProjectPath } from './workspace.ts';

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

const SKIP_DIRS = new Set(['node_modules', '.git', '.chordcode', '__pycache__', 'dist', 'build', '.venv']);
const MAX_FILE_BYTES = 512 * 1024;
const MAX_SNAPSHOTS = 40;

function snapshotsRoot(projectId: string): string {
  const dir = path.join(resolveProjectDir(projectId), '.chordcode', 'snapshots');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function sanitizeSnapshotId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9-_]/g, '');
  if (!cleaned) throw new Error('Invalid snapshot identifier.');
  return cleaned;
}

function collectProjectFiles(rootDir: string, currentDir = rootDir, out: Record<string, string> = {}): Record<string, string> {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      collectProjectFiles(rootDir, path.join(currentDir, entry.name), out);
    } else if (entry.isFile()) {
      const abs = path.join(currentDir, entry.name);
      const stat = fs.statSync(abs);
      if (stat.size > MAX_FILE_BYTES) continue;
      const rel = path.relative(rootDir, abs).split(path.sep).join('/');
      try {
        out[rel] = fs.readFileSync(abs, 'utf-8');
      } catch {
        // skip unreadable binary files
      }
    }
  }
  return out;
}

interface StoredSnapshot extends SnapshotSummary {
  contents: Record<string, string>;
}

function readSnapshotFile(projectId: string, snapshotId: string): StoredSnapshot {
  const root = snapshotsRoot(projectId);
  const safeId = sanitizeSnapshotId(snapshotId);
  const filePath = path.resolve(root, `${safeId}.json`);
  if (!filePath.startsWith(root + path.sep) || !fs.existsSync(filePath)) {
    throw new Error('Snapshot not found.');
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as StoredSnapshot;
}

function buildLineDiff(oldText: string, newText: string): { added: number; removed: number; diff: string } {
  const oldLines = oldText.split(/\r?\n/);
  const newLines = newText.split(/\r?\n/);
  const out: string[] = [];
  let added = 0;
  let removed = 0;

  const maxLen = Math.max(oldLines.length, newLines.length);
  if (maxLen > 450) {
    // Simple summary diff for very large files
    const a = new Set(oldLines);
    const b = new Set(newLines);
    for (const l of newLines) if (!a.has(l)) { added += 1; if (out.length < 180) out.push(`+ ${l}`); }
    for (const l of oldLines) if (!b.has(l)) { removed += 1; if (out.length < 180) out.push(`- ${l}`); }
    return { added, removed, diff: out.join('\n') };
  }

  let i = 0;
  let j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      out.push(`  ${oldLines[i]}`);
      i += 1;
      j += 1;
    } else if (j < newLines.length && (i >= oldLines.length || oldLines[i + 1] !== newLines[j + 1])) {
      if (i < oldLines.length && oldLines[i] !== newLines[j]) {
        out.push(`- ${oldLines[i]}`);
        removed += 1;
        i += 1;
      }
      if (j < newLines.length) {
        out.push(`+ ${newLines[j]}`);
        added += 1;
        j += 1;
      }
    } else if (i < oldLines.length) {
      out.push(`- ${oldLines[i]}`);
      removed += 1;
      i += 1;
    } else {
      out.push(`+ ${newLines[j]}`);
      added += 1;
      j += 1;
    }
  }

  // Trim untouched context to keep diff readable
  const changedIndices: number[] = [];
  out.forEach((line, idx) => {
    if (line.startsWith('+') || line.startsWith('-')) changedIndices.push(idx);
  });
  if (changedIndices.length === 0) return { added: 0, removed: 0, diff: '' };

  const visible = new Set<number>();
  for (const idx of changedIndices) {
    for (let k = Math.max(0, idx - 2); k <= Math.min(out.length - 1, idx + 2); k++) {
      visible.add(k);
    }
  }
  const compact: string[] = [];
  let prev = -2;
  for (let idx = 0; idx < out.length; idx++) {
    if (!visible.has(idx)) continue;
    if (idx > prev + 1 && compact.length > 0) compact.push('...');
    compact.push(out[idx]);
    prev = idx;
  }
  return { added, removed, diff: compact.join('\n') };
}

function pruneSnapshots(projectId: string): void {
  const all = listSnapshots(projectId);
  if (all.length <= MAX_SNAPSHOTS) return;
  const root = snapshotsRoot(projectId);
  const autoOnes = all.filter((s) => s.trigger !== 'manual').reverse();
  let toRemove = all.length - MAX_SNAPSHOTS;
  for (const snap of autoOnes) {
    if (toRemove <= 0) break;
    const p = path.resolve(root, `${sanitizeSnapshotId(snap.id)}.json`);
    if (p.startsWith(root + path.sep) && fs.existsSync(p)) {
      fs.unlinkSync(p);
      toRemove -= 1;
    }
  }
}

export function listSnapshots(projectId: string): SnapshotSummary[] {
  const root = snapshotsRoot(projectId);
  const files = fs.readdirSync(root).filter((f) => f.endsWith('.json'));
  const summaries: SnapshotSummary[] = [];
  for (const file of files) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(root, file), 'utf-8')) as StoredSnapshot;
      summaries.push({
        id: parsed.id,
        label: parsed.label,
        trigger: parsed.trigger,
        createdAt: parsed.createdAt,
        fileCount: parsed.fileCount,
        files: parsed.files,
      });
    } catch {
      // skip corrupt snapshot
    }
  }
  return summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createSnapshot(projectId: string, label?: string, trigger: SnapshotTrigger = 'manual'): SnapshotSummary {
  const projectDir = resolveProjectDir(projectId);
  const contents = collectProjectFiles(projectDir);
  const files = Object.keys(contents).sort();
  const now = new Date();
  const id = `snap-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;
  const cleanLabel = (label || '').trim() || `Snapshot (${trigger})`;

  const snap: StoredSnapshot = {
    id,
    label: cleanLabel.slice(0, 120),
    trigger,
    createdAt: now.toISOString(),
    fileCount: files.length,
    files,
    contents,
  };

  const root = snapshotsRoot(projectId);
  const target = path.resolve(root, `${id}.json`);
  if (!target.startsWith(root + path.sep)) {
    throw new Error('Invalid snapshot path.');
  }
  fs.writeFileSync(target, JSON.stringify(snap), 'utf-8');
  pruneSnapshots(projectId);

  return {
    id: snap.id,
    label: snap.label,
    trigger: snap.trigger,
    createdAt: snap.createdAt,
    fileCount: snap.fileCount,
    files: snap.files,
  };
}

export function getSnapshotDetail(projectId: string, snapshotId: string): SnapshotDetail {
  const snap = readSnapshotFile(projectId, snapshotId);
  const projectDir = resolveProjectDir(projectId);
  const current = collectProjectFiles(projectDir);
  const allPaths = Array.from(new Set([...Object.keys(snap.contents), ...Object.keys(current)])).sort();

  const diffs: SnapshotFileDiff[] = allPaths.map((p) => {
    const inSnap = Object.prototype.hasOwnProperty.call(snap.contents, p);
    const inCurr = Object.prototype.hasOwnProperty.call(current, p);
    if (inSnap && !inCurr) {
      return {
        path: p,
        status: 'removed',
        added: 0,
        removed: snap.contents[p].split(/\r?\n/).length,
        diff: snap.contents[p].split(/\r?\n/).slice(0, 60).map((l) => `- ${l}`).join('\n'),
      };
    }
    if (!inSnap && inCurr) {
      return {
        path: p,
        status: 'added',
        added: current[p].split(/\r?\n/).length,
        removed: 0,
        diff: current[p].split(/\r?\n/).slice(0, 60).map((l) => `+ ${l}`).join('\n'),
      };
    }
    if (snap.contents[p] === current[p]) {
      return { path: p, status: 'unchanged', added: 0, removed: 0, diff: '' };
    }
    const { added, removed, diff } = buildLineDiff(snap.contents[p], current[p]);
    return { path: p, status: 'modified', added, removed, diff };
  });

  return {
    id: snap.id,
    label: snap.label,
    trigger: snap.trigger,
    createdAt: snap.createdAt,
    fileCount: snap.fileCount,
    files: snap.files,
    diffs,
  };
}

export function restoreSnapshot(projectId: string, snapshotId: string, targetPath?: string): { restoredFiles: string[]; backupId: string } {
  const snap = readSnapshotFile(projectId, snapshotId);
  const backup = createSnapshot(projectId, `Before restoring "${snap.label}"`, 'restore-backup');
  const restoredFiles: string[] = [];

  if (targetPath) {
    if (!Object.prototype.hasOwnProperty.call(snap.contents, targetPath)) {
      throw new Error(`File "${targetPath}" was not present in this snapshot.`);
    }
    const abs = resolveProjectPath(projectId, targetPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, snap.contents[targetPath], 'utf-8');
    restoredFiles.push(targetPath);
  } else {
    for (const [rel, content] of Object.entries(snap.contents)) {
      const abs = resolveProjectPath(projectId, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content, 'utf-8');
      restoredFiles.push(rel);
    }
  }

  return { restoredFiles, backupId: backup.id };
}

export function deleteSnapshot(projectId: string, snapshotId: string): void {
  const root = snapshotsRoot(projectId);
  const safeId = sanitizeSnapshotId(snapshotId);
  const target = path.resolve(root, `${safeId}.json`);
  if (!target.startsWith(root + path.sep) || !fs.existsSync(target)) {
    throw new Error('Snapshot not found.');
  }
  fs.unlinkSync(target);
}
