import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { resolveProjectDir } from './workspace.ts';

const execFileAsync = promisify(execFile);

export type PackageEcosystem = 'npm' | 'pip';

export interface RegistryPackage {
  name: string;
  version: string;
  description: string;
  ecosystem: PackageEcosystem;
  links?: string;
}

const NPM_PKG_RE = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*(@[a-z0-9-._+^~]+)?$/i;
const PIP_PKG_RE = /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?(==[a-z0-9._+-]+)?$/i;

function validatePackageName(ecosystem: PackageEcosystem, name: string): string {
  const clean = name.trim();
  if (!clean || clean.length > 120) {
    throw new Error('Invalid package name.');
  }
  if (ecosystem === 'npm' && !NPM_PKG_RE.test(clean)) {
    throw new Error(`Invalid npm package name: "${clean}".`);
  }
  if (ecosystem === 'pip' && !PIP_PKG_RE.test(clean)) {
    throw new Error(`Invalid Python package name: "${clean}".`);
  }
  return clean;
}

export async function searchPackages(ecosystem: PackageEcosystem, query: string): Promise<RegistryPackage[]> {
  const q = query.trim();
  if (!q) return [];

  if (ecosystem === 'npm') {
    const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(q)}&size=12`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!resp.ok) {
      throw new Error(`npm registry returned ${resp.status}.`);
    }
    const data = (await resp.json()) as {
      objects?: Array<{ package: { name: string; version: string; description?: string; links?: { npm?: string } } }>;
    };
    return (data.objects || []).map((o) => ({
      name: o.package.name,
      version: o.package.version,
      description: o.package.description || '',
      ecosystem: 'npm',
      links: o.package.links?.npm,
    }));
  }

  // PyPI direct lookup (free, no API key)
  const slug = q.toLowerCase().replace(/[^a-z0-9._-]/g, '-');
  const url = `https://pypi.org/pypi/${encodeURIComponent(slug)}/json`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (resp.status === 404) {
    return [];
  }
  if (!resp.ok) {
    throw new Error(`PyPI registry returned ${resp.status}.`);
  }
  const data = (await resp.json()) as {
    info?: { name?: string; version?: string; summary?: string; project_url?: string };
  };
  if (!data.info?.name) return [];
  return [
    {
      name: data.info.name,
      version: data.info.version || 'latest',
      description: data.info.summary || '',
      ecosystem: 'pip',
      links: data.info.project_url,
    },
  ];
}

export async function installPackage(
  projectId: string,
  ecosystem: PackageEcosystem,
  rawName: string,
  dev = false,
): Promise<{ stdout: string; stderr: string; exitCode: number; command: string }> {
  const pkgName = validatePackageName(ecosystem, rawName);
  const projectDir = resolveProjectDir(projectId);

  if (ecosystem === 'npm') {
    const manifestPath = path.join(projectDir, 'package.json');
    if (!fs.existsSync(manifestPath)) {
      fs.writeFileSync(
        manifestPath,
        JSON.stringify({ name: path.basename(projectDir), version: '1.0.0', private: true, dependencies: {} }, null, 2),
        'utf-8',
      );
    }
    const args = ['install', ...(dev ? ['--save-dev'] : []), pkgName];
    const command = `npm ${args.join(' ')}`;
    try {
      const { stdout, stderr } = await execFileAsync('npm', args, {
        cwd: projectDir,
        timeout: 60000,
        env: { ...process.env, GEMINI_API_KEY: '' },
      });
      return { stdout, stderr, exitCode: 0, command };
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; code?: number; message?: string };
      return {
        stdout: e.stdout || '',
        stderr: e.stderr || e.message || 'npm install failed.',
        exitCode: typeof e.code === 'number' ? e.code : 1,
        command,
      };
    }
  }

  // pip install + sync requirements.txt
  const reqPath = path.join(projectDir, 'requirements.txt');
  const command = `python3 -m pip install ${pkgName}`;
  try {
    const { stdout, stderr } = await execFileAsync('python3', ['-m', 'pip', 'install', pkgName], {
      cwd: projectDir,
      timeout: 60000,
      env: { ...process.env, GEMINI_API_KEY: '' },
    });
    const existing = fs.existsSync(reqPath) ? fs.readFileSync(reqPath, 'utf-8') : '';
    const basePkg = pkgName.split('==')[0].toLowerCase();
    const lines = existing.split(/\r?\n/).filter(Boolean);
    if (!lines.some((l) => l.split(/[=<>!~]/)[0].trim().toLowerCase() === basePkg)) {
      lines.push(pkgName);
      fs.writeFileSync(reqPath, `${lines.join('\n')}\n`, 'utf-8');
    }
    return { stdout, stderr, exitCode: 0, command };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; code?: number; message?: string };
    // Even if host blocks global pip, still record dependency in requirements.txt so project stays portable
    const existing = fs.existsSync(reqPath) ? fs.readFileSync(reqPath, 'utf-8') : '';
    const basePkg = pkgName.split('==')[0].toLowerCase();
    const lines = existing.split(/\r?\n/).filter(Boolean);
    let manifestNote = '';
    if (!lines.some((l) => l.split(/[=<>!~]/)[0].trim().toLowerCase() === basePkg)) {
      lines.push(pkgName);
      fs.writeFileSync(reqPath, `${lines.join('\n')}\n`, 'utf-8');
      manifestNote = `\nAdded "${pkgName}" to requirements.txt so you can install it locally with pip.`;
    }
    return {
      stdout: e.stdout || '',
      stderr: `${e.stderr || e.message || 'pip install unavailable on this host.'}${manifestNote}`,
      exitCode: typeof e.code === 'number' ? e.code : 1,
      command,
    };
  }
}

export async function uninstallPackage(
  projectId: string,
  ecosystem: PackageEcosystem,
  rawName: string,
): Promise<{ stdout: string; stderr: string; exitCode: number; command: string }> {
  const pkgName = validatePackageName(ecosystem, rawName);
  const projectDir = resolveProjectDir(projectId);

  if (ecosystem === 'npm') {
    const args = ['uninstall', pkgName];
    const command = `npm ${args.join(' ')}`;
    try {
      const { stdout, stderr } = await execFileAsync('npm', args, {
        cwd: projectDir,
        timeout: 45000,
        env: { ...process.env, GEMINI_API_KEY: '' },
      });
      return { stdout, stderr, exitCode: 0, command };
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; code?: number; message?: string };
      return {
        stdout: e.stdout || '',
        stderr: e.stderr || e.message || 'npm uninstall failed.',
        exitCode: typeof e.code === 'number' ? e.code : 1,
        command,
      };
    }
  }

  const reqPath = path.join(projectDir, 'requirements.txt');
  const command = `python3 -m pip uninstall -y ${pkgName}`;
  let removedFromFile = false;
  if (fs.existsSync(reqPath)) {
    const basePkg = pkgName.split('==')[0].toLowerCase();
    const lines = fs.readFileSync(reqPath, 'utf-8').split(/\r?\n/);
    const filtered = lines.filter((l) => l.split(/[=<>!~]/)[0].trim().toLowerCase() !== basePkg);
    if (filtered.length !== lines.length) {
      fs.writeFileSync(reqPath, `${filtered.join('\n').trim()}\n`, 'utf-8');
      removedFromFile = true;
    }
  }
  try {
    const { stdout, stderr } = await execFileAsync('python3', ['-m', 'pip', 'uninstall', '-y', pkgName], {
      cwd: projectDir,
      timeout: 30000,
      env: { ...process.env, GEMINI_API_KEY: '' },
    });
    return { stdout, stderr, exitCode: 0, command };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; code?: number; message?: string };
    return {
      stdout: removedFromFile ? `Removed ${pkgName} from requirements.txt.` : e.stdout || '',
      stderr: removedFromFile ? '' : e.stderr || e.message || 'pip uninstall failed.',
      exitCode: removedFromFile ? 0 : typeof e.code === 'number' ? e.code : 1,
      command,
    };
  }
}
