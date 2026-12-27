import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import {
  ensureProjectsRoot,
  listProjects,
  createProjectFromTemplate,
  writeMeta,
  getFileTree,
  readFileContent,
  writeFileContent,
  createEntry,
  renameEntry,
  deleteEntry,
  searchInProject,
  inspectDependencies,
} from './server/workspace.ts';
import { detectRuntimes } from './server/runtimes.ts';
import { runProjectCommand } from './server/terminal.ts';
import {
  getGitOverview,
  gitInit,
  gitStage,
  gitUnstage,
  gitCommit,
  gitCreateBranch,
  gitCheckout,
  gitDiff,
} from './server/git.ts';
import { getDatabaseSchema, executeSql } from './server/database.ts';
import { proxyApiRequest } from './server/apiProxy.ts';
import { runAiAssist, generateAutoFix, testAiConnection, type ByokAiConfig } from './server/aiProviders.ts';
import { checkFileDiagnostics } from './server/diagnostics.ts';
import {
  listSnapshots,
  createSnapshot,
  getSnapshotDetail,
  restoreSnapshot,
  deleteSnapshot,
  type SnapshotTrigger,
} from './server/snapshots.ts';
import { searchPackages, installPackage, uninstallPackage, type PackageEcosystem } from './server/packages.ts';
import { buildDesktopArchive, buildQuickLauncher, type TargetOs } from './server/desktopPackage.ts';
import { runProjectFile } from './server/runner.ts';

ensureProjectsRoot();

const app = express();
app.use(express.json({ limit: '4mb' }));

function sendError(res: express.Response, err: unknown, status = 400): void {
  const message = err instanceof Error ? err.message : 'Unexpected server error.';
  res.status(status).json({ error: message });
}

// --- Health / Runtime Mode Probe ---
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: 'server' });
});

// --- Projects ---
app.get('/api/projects', (_req, res) => {
  try {
    res.json({ projects: listProjects() });
  } catch (err) {
    sendError(res, err, 500);
  }
});

app.post('/api/projects', (req, res) => {
  try {
    const { name, template, description } = req.body || {};
    if (!name || typeof name !== 'string') {
      res.status(400).json({ error: 'Project name is required.' });
      return;
    }
    const project = createProjectFromTemplate({
      name,
      template: typeof template === 'string' ? template : 'web',
      description: typeof description === 'string' ? description : undefined,
    });
    res.status(201).json({ project });
  } catch (err) {
    sendError(res, err);
  }
});

app.patch('/api/projects/:projectId/meta', (req, res) => {
  try {
    const { favorite, notes, tasks, description, name } = req.body || {};
    const project = writeMeta(req.params.projectId, {
      ...(typeof favorite === 'boolean' ? { favorite } : {}),
      ...(typeof notes === 'string' ? { notes } : {}),
      ...(Array.isArray(tasks) ? { tasks } : {}),
      ...(typeof description === 'string' ? { description } : {}),
      ...(typeof name === 'string' ? { name } : {}),
    });
    res.json({ project });
  } catch (err) {
    sendError(res, err);
  }
});

// --- Files ---
app.get('/api/projects/:projectId/tree', (req, res) => {
  try {
    res.json({ tree: getFileTree(req.params.projectId) });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/projects/:projectId/file', (req, res) => {
  try {
    const relPath = String(req.query.path || '');
    if (!relPath) {
      res.status(400).json({ error: 'Query parameter "path" is required.' });
      return;
    }
    res.json(readFileContent(req.params.projectId, relPath));
  } catch (err) {
    sendError(res, err, 404);
  }
});

app.put('/api/projects/:projectId/file', (req, res) => {
  try {
    const { path: relPath, content } = req.body || {};
    if (typeof relPath !== 'string' || typeof content !== 'string') {
      res.status(400).json({ error: 'Valid path and content strings are required.' });
      return;
    }
    writeFileContent(req.params.projectId, relPath, content);
    res.json({ ok: true, path: relPath });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/projects/:projectId/entry', (req, res) => {
  try {
    const { path: relPath, type } = req.body || {};
    if (typeof relPath !== 'string' || (type !== 'file' && type !== 'directory')) {
      res.status(400).json({ error: 'Valid path and type (file|directory) are required.' });
      return;
    }
    createEntry(req.params.projectId, relPath, type);
    res.status(201).json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/projects/:projectId/rename', (req, res) => {
  try {
    const { oldPath, newPath } = req.body || {};
    if (typeof oldPath !== 'string' || typeof newPath !== 'string') {
      res.status(400).json({ error: 'Valid oldPath and newPath are required.' });
      return;
    }
    renameEntry(req.params.projectId, oldPath, newPath);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

app.delete('/api/projects/:projectId/entry', (req, res) => {
  try {
    const relPath = String(req.query.path || '');
    if (!relPath) {
      res.status(400).json({ error: 'Query parameter "path" is required.' });
      return;
    }
    deleteEntry(req.params.projectId, relPath);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/projects/:projectId/search', (req, res) => {
  try {
    const q = String(req.query.q || '');
    const regex = req.query.regex === 'true';
    const caseSensitive = req.query.caseSensitive === 'true';
    res.json({ matches: searchInProject(req.params.projectId, q, regex, caseSensitive) });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/projects/:projectId/dependencies', (req, res) => {
  try {
    res.json(inspectDependencies(req.params.projectId));
  } catch (err) {
    sendError(res, err);
  }
});

// --- Runtimes ---
app.get('/api/runtimes', async (_req, res) => {
  try {
    const runtimes = await detectRuntimes();
    res.json({ runtimes });
  } catch (err) {
    sendError(res, err, 500);
  }
});

// --- Terminal ---
app.post('/api/projects/:projectId/terminal/run', async (req, res) => {
  try {
    const { command } = req.body || {};
    if (typeof command !== 'string') {
      res.status(400).json({ error: 'Command string is required.' });
      return;
    }
    const result = await runProjectCommand(req.params.projectId, command);
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

// --- Git ---
app.get('/api/projects/:projectId/git/status', async (req, res) => {
  try {
    res.json(await getGitOverview(req.params.projectId));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/projects/:projectId/git/init', async (req, res) => {
  try {
    await gitInit(req.params.projectId);
    res.json(await getGitOverview(req.params.projectId));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/projects/:projectId/git/stage', async (req, res) => {
  try {
    const { path: filePath } = req.body || {};
    await gitStage(req.params.projectId, typeof filePath === 'string' ? filePath : undefined);
    res.json(await getGitOverview(req.params.projectId));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/projects/:projectId/git/unstage', async (req, res) => {
  try {
    const { path: filePath } = req.body || {};
    if (typeof filePath !== 'string') {
      res.status(400).json({ error: 'File path is required.' });
      return;
    }
    await gitUnstage(req.params.projectId, filePath);
    res.json(await getGitOverview(req.params.projectId));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/projects/:projectId/git/commit', async (req, res) => {
  try {
    const { message } = req.body || {};
    await gitCommit(req.params.projectId, String(message || ''));
    res.json(await getGitOverview(req.params.projectId));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/projects/:projectId/git/branch', async (req, res) => {
  try {
    const { name, action } = req.body || {};
    if (typeof name !== 'string') {
      res.status(400).json({ error: 'Branch name is required.' });
      return;
    }
    if (action === 'checkout') {
      await gitCheckout(req.params.projectId, name);
    } else {
      await gitCreateBranch(req.params.projectId, name);
    }
    res.json(await getGitOverview(req.params.projectId));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/projects/:projectId/git/diff', async (req, res) => {
  try {
    const filePath = String(req.query.path || '');
    const staged = req.query.staged === 'true';
    const diff = await gitDiff(req.params.projectId, filePath, staged);
    res.json({ diff });
  } catch (err) {
    sendError(res, err);
  }
});

// --- SQLite Database Studio ---
app.get('/api/projects/:projectId/db/schema', (req, res) => {
  try {
    res.json({ tables: getDatabaseSchema(req.params.projectId) });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/projects/:projectId/db/query', (req, res) => {
  try {
    const { sql, confirmDestructive } = req.body || {};
    if (typeof sql !== 'string') {
      res.status(400).json({ error: 'SQL query string is required.' });
      return;
    }
    res.json(executeSql(req.params.projectId, sql, Boolean(confirmDestructive)));
  } catch (err) {
    sendError(res, err);
  }
});

// --- API Studio Proxy ---
app.post('/api/proxy', async (req, res) => {
  try {
    const { url, method, headers, body } = req.body || {};
    if (typeof url !== 'string' || typeof method !== 'string') {
      res.status(400).json({ error: 'URL and method are required.' });
      return;
    }
    const result = await proxyApiRequest({ url, method, headers, body });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

// --- Universal Multi-Language File Runner ---
app.post('/api/projects/:projectId/run-file', async (req, res) => {
  try {
    const { path: relPath } = req.body || {};
    if (typeof relPath !== 'string' || !relPath.trim()) {
      res.status(400).json({ error: 'File path is required.' });
      return;
    }
    const result = await runProjectFile(req.params.projectId, relPath.trim());
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

// --- Desktop App Download Bundles ---
app.get('/api/download/desktop', (req, res) => {
  try {
    const rawOs = String(req.query.os || 'windows').toLowerCase();
    const targetOs: TargetOs = rawOs === 'macos' || rawOs === 'linux' ? rawOs : 'windows';
    const origin = `${req.protocol}://${req.get('host')}`;
    const { buffer, filename, mime } = buildDesktopArchive(targetOs, process.env.APP_URL || origin);
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    sendError(res, err, 500);
  }
});

app.get('/api/download/launcher', (req, res) => {
  try {
    const rawOs = String(req.query.os || 'windows').toLowerCase();
    const targetOs: TargetOs = rawOs === 'macos' || rawOs === 'linux' ? rawOs : 'windows';
    const origin = `${req.protocol}://${req.get('host')}`;
    const { content, filename, mime } = buildQuickLauncher(targetOs, process.env.APP_URL || origin);
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(content);
  } catch (err) {
    sendError(res, err, 500);
  }
});

// --- Free Local Static Diagnostics ---
app.post('/api/projects/:projectId/check-errors', async (req, res) => {
  try {
    const { path: relPath } = req.body || {};
    if (typeof relPath !== 'string' || !relPath.trim()) {
      res.status(400).json({ error: 'File path is required.' });
      return;
    }
    const diagnostics = await checkFileDiagnostics(req.params.projectId, relPath.trim());
    res.json({ diagnostics });
  } catch (err) {
    sendError(res, err);
  }
});

// --- Code Time-Machine Snapshots ---
app.get('/api/projects/:projectId/snapshots', (req, res) => {
  try {
    res.json({ snapshots: listSnapshots(req.params.projectId) });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/projects/:projectId/snapshots', (req, res) => {
  try {
    const { label, trigger } = req.body || {};
    const validTriggers: SnapshotTrigger[] = ['manual', 'save', 'ai-patch', 'run', 'restore-backup'];
    const safeTrigger: SnapshotTrigger = validTriggers.includes(trigger) ? trigger : 'manual';
    const snapshot = createSnapshot(
      req.params.projectId,
      typeof label === 'string' ? label : undefined,
      safeTrigger,
    );
    res.status(201).json({ snapshot });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/projects/:projectId/snapshots/:snapshotId', (req, res) => {
  try {
    res.json(getSnapshotDetail(req.params.projectId, req.params.snapshotId));
  } catch (err) {
    sendError(res, err, 404);
  }
});

app.post('/api/projects/:projectId/snapshots/:snapshotId/restore', (req, res) => {
  try {
    const { path: targetPath } = req.body || {};
    const result = restoreSnapshot(
      req.params.projectId,
      req.params.snapshotId,
      typeof targetPath === 'string' && targetPath.trim() ? targetPath.trim() : undefined,
    );
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.delete('/api/projects/:projectId/snapshots/:snapshotId', (req, res) => {
  try {
    deleteSnapshot(req.params.projectId, req.params.snapshotId);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, 404);
  }
});

// --- Built-in Package Installer (npm & pip) ---
app.get('/api/packages/search', async (req, res) => {
  try {
    const ecosystem: PackageEcosystem = req.query.ecosystem === 'pip' ? 'pip' : 'npm';
    const q = String(req.query.q || '');
    const packages = await searchPackages(ecosystem, q);
    res.json({ packages });
  } catch (err) {
    sendError(res, err, 502);
  }
});

app.post('/api/projects/:projectId/packages/install', async (req, res) => {
  try {
    const { ecosystem, name, dev } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Package name is required.' });
      return;
    }
    const eco: PackageEcosystem = ecosystem === 'pip' ? 'pip' : 'npm';
    const result = await installPackage(req.params.projectId, eco, name.trim(), Boolean(dev));
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/projects/:projectId/packages/uninstall', async (req, res) => {
  try {
    const { ecosystem, name } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Package name is required.' });
      return;
    }
    const eco: PackageEcosystem = ecosystem === 'pip' ? 'pip' : 'npm';
    const result = await uninstallPackage(req.params.projectId, eco, name.trim());
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

// --- BYOK Multi-Provider AI Assistant & Auto-Fix ---
app.get('/api/ai/status', (_req, res) => {
  res.json({ hasServerGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
});

app.post('/api/ai/test', async (req, res) => {
  try {
    const aiConfig = req.body?.aiConfig as ByokAiConfig | undefined;
    res.json(await testAiConnection(aiConfig));
  } catch (err) {
    sendError(res, err, 400);
  }
});

app.post('/api/ai/assist', async (req, res) => {
  try {
    const { prompt, action, filePath, fileContent, language, diagnosticsSummary, aiConfig } = req.body || {};
    if (typeof prompt !== 'string' && typeof action !== 'string') {
      res.status(400).json({ error: 'Prompt or action is required.' });
      return;
    }
    const reply = await runAiAssist({
      prompt: typeof prompt === 'string' ? prompt : '',
      action: typeof action === 'string' ? action : undefined,
      filePath: typeof filePath === 'string' ? filePath : undefined,
      fileContent: typeof fileContent === 'string' ? fileContent : undefined,
      language: typeof language === 'string' ? language : undefined,
      diagnosticsSummary: typeof diagnosticsSummary === 'string' ? diagnosticsSummary : undefined,
      aiConfig: aiConfig && typeof aiConfig === 'object' ? (aiConfig as ByokAiConfig) : undefined,
    });
    res.json(reply);
  } catch (err) {
    sendError(res, err, 502);
  }
});

app.post('/api/ai/autofix', async (req, res) => {
  try {
    const { filePath, fileContent, language, errorMessage, errorLine, aiConfig } = req.body || {};
    if (typeof filePath !== 'string' || typeof fileContent !== 'string' || typeof errorMessage !== 'string') {
      res.status(400).json({ error: 'filePath, fileContent, and errorMessage are required.' });
      return;
    }
    const patch = await generateAutoFix({
      filePath,
      fileContent,
      language: typeof language === 'string' ? language : undefined,
      errorMessage,
      errorLine: typeof errorLine === 'number' ? errorLine : undefined,
      aiConfig: aiConfig && typeof aiConfig === 'object' ? (aiConfig as ByokAiConfig) : undefined,
    });
    res.json(patch);
  } catch (err) {
    sendError(res, err, 502);
  }
});

// --- Serve Vite in dev or dist in production ---
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function start(): Promise<void> {
  // Always serve pre-built static desktop downloads directly (application/zip) before SPA fallback
  const downloadsDir = path.resolve(process.cwd(), 'public', 'downloads');
  if (fs.existsSync(downloadsDir)) {
    app.use('/downloads', express.static(downloadsDir));
  }

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Glyder server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start Glyder server:', err);
  process.exit(1);
});
