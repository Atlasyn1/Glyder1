import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { resolveProjectDir } from './workspace.ts';

const execFileAsync = promisify(execFile);

export interface GitStatusEntry {
  status: string;
  staged: boolean;
  path: string;
}

export interface GitCommit {
  hash: string;
  author: string;
  date: string;
  message: string;
}

export interface GitOverview {
  initialized: boolean;
  branch: string;
  branches: string[];
  changes: GitStatusEntry[];
  commits: GitCommit[];
}

async function runGit(projectId: string, args: string[]): Promise<string> {
  const cwd = resolveProjectDir(projectId);
  const { stdout } = await execFileAsync('git', args, { cwd, timeout: 8000, maxBuffer: 2 * 1024 * 1024 });
  return stdout;
}

export async function getGitOverview(projectId: string): Promise<GitOverview> {
  const cwd = resolveProjectDir(projectId);
  if (!fs.existsSync(path.join(cwd, '.git'))) {
    return { initialized: false, branch: '', branches: [], changes: [], commits: [] };
  }

  let branch = 'main';
  try {
    branch = (await runGit(projectId, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  } catch {
    branch = 'main';
  }

  let branches: string[] = [];
  try {
    const raw = await runGit(projectId, ['branch', '--format=%(refname:short)']);
    branches = raw.split(/\r?\n/).map((b) => b.trim()).filter(Boolean);
  } catch {
    branches = [branch];
  }

  const changes: GitStatusEntry[] = [];
  try {
    const porcelain = await runGit(projectId, ['status', '--porcelain=v1']);
    for (const line of porcelain.split(/\r?\n/)) {
      if (line.length < 4) continue;
      const x = line[0];
      const y = line[1];
      const filePath = line.slice(3).trim();
      if (x !== ' ' && x !== '?') {
        changes.push({ status: x, staged: true, path: filePath });
      }
      if (y !== ' ' || x === '?') {
        changes.push({ status: x === '?' ? 'U' : y, staged: false, path: filePath });
      }
    }
  } catch {
    // ignore
  }

  const commits: GitCommit[] = [];
  try {
    const logRaw = await runGit(projectId, ['log', '-n', '20', '--pretty=format:%h\t%an\t%ar\t%s']);
    for (const line of logRaw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [hash, author, date, ...rest] = line.split('\t');
      commits.push({ hash, author, date, message: rest.join('\t') });
    }
  } catch {
    // repo may have no commits yet
  }

  return { initialized: true, branch, branches, changes, commits };
}

export async function gitInit(projectId: string): Promise<void> {
  await runGit(projectId, ['init']);
  await runGit(projectId, ['config', 'user.email', 'dev@chordcode.local']);
  await runGit(projectId, ['config', 'user.name', 'ChordCode Developer']);
}

export async function gitStage(projectId: string, filePath?: string): Promise<void> {
  if (filePath) {
    await runGit(projectId, ['add', '--', filePath]);
  } else {
    await runGit(projectId, ['add', '-A']);
  }
}

export async function gitUnstage(projectId: string, filePath: string): Promise<void> {
  await runGit(projectId, ['restore', '--staged', '--', filePath]);
}

export async function gitCommit(projectId: string, message: string): Promise<string> {
  const trimmed = message.trim();
  if (!trimmed) throw new Error('Commit message is required.');
  return await runGit(projectId, ['commit', '-m', trimmed]);
}

export async function gitCreateBranch(projectId: string, name: string): Promise<void> {
  const safe = name.trim().replace(/[^a-zA-Z0-9/_-]/g, '-');
  if (!safe) throw new Error('Invalid branch name.');
  await runGit(projectId, ['checkout', '-b', safe]);
}

export async function gitCheckout(projectId: string, name: string): Promise<void> {
  const safe = name.trim();
  if (!safe || safe.startsWith('-')) throw new Error('Invalid branch name.');
  await runGit(projectId, ['checkout', safe]);
}

export async function gitDiff(projectId: string, filePath: string, staged: boolean): Promise<string> {
  const args = staged ? ['diff', '--cached', '--', filePath] : ['diff', '--', filePath];
  const output = await runGit(projectId, args);
  if (output.trim()) return output;
  // For untracked files show contents as additions
  const cwd = resolveProjectDir(projectId);
  const full = path.resolve(cwd, filePath);
  if (full.startsWith(cwd + path.sep) && fs.existsSync(full) && fs.statSync(full).isFile()) {
    const content = fs.readFileSync(full, 'utf-8').slice(0, 8000);
    return content
      .split(/\r?\n/)
      .map((l) => `+${l}`)
      .join('\n');
  }
  return 'No diff changes.';
}
