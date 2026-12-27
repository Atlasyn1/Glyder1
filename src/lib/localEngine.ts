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
  SnapshotFileDiff,
  SnapshotSummary,
  SnapshotTrigger,
  TableSchema,
} from '../types';
import { buildZipBlob, triggerBlobDownload } from './zip';

const WS_KEY = 'glyder.static.workspace.v1';

interface StoredGitCommit {
  hash: string;
  author: string;
  date: string;
  message: string;
  branch: string;
  files: Record<string, string>;
}

interface StoredGitState {
  initialized: boolean;
  branch: string;
  branches: string[];
  staged: string[];
  commits: StoredGitCommit[];
}

interface StoredSnapshot extends SnapshotSummary {
  contents: Record<string, string>;
}

interface StoredTable {
  columns: Array<{ name: string; type: string; pk?: number; notnull?: number }>;
  rows: Array<Record<string, unknown>>;
}

interface StoredProject {
  meta: ProjectMeta;
  files: Record<string, string>;
  git: StoredGitState;
  snapshots: StoredSnapshot[];
  db: Record<string, StoredTable>;
}

interface WorkspaceStore {
  projects: Record<string, StoredProject>;
}

function nowIso(): string {
  return new Date().toISOString();
}

function defaultDb(): Record<string, StoredTable> {
  return {
    users: {
      columns: [
        { name: 'id', type: 'INTEGER', pk: 1, notnull: 1 },
        { name: 'name', type: 'TEXT', notnull: 1 },
        { name: 'role', type: 'TEXT', notnull: 1 },
        { name: 'email', type: 'TEXT', notnull: 1 },
      ],
      rows: [
        { id: 1, name: 'Maya Chen', role: 'Lead Engineer', email: 'maya@chord.dev' },
        { id: 2, name: 'Arjun Patel', role: 'Backend Engineer', email: 'arjun@chord.dev' },
        { id: 3, name: 'Elena Novak', role: 'Designer', email: 'elena@chord.dev' },
      ],
    },
    projects: {
      columns: [
        { name: 'id', type: 'INTEGER', pk: 1, notnull: 1 },
        { name: 'name', type: 'TEXT', notnull: 1 },
        { name: 'stack', type: 'TEXT', notnull: 1 },
        { name: 'status', type: 'TEXT', notnull: 1 },
      ],
      rows: [
        { id: 1, name: 'Glyder Core', stack: 'TypeScript / Vite', status: 'active' },
        { id: 2, name: 'Runtime Bridge', stack: 'Python / FastAPI', status: 'active' },
        { id: 3, name: 'Release Portal', stack: 'HTML / CSS / JS', status: 'review' },
      ],
    },
    tasks: {
      columns: [
        { name: 'id', type: 'INTEGER', pk: 1, notnull: 1 },
        { name: 'project_id', type: 'INTEGER', notnull: 1 },
        { name: 'title', type: 'TEXT', notnull: 1 },
        { name: 'done', type: 'INTEGER', notnull: 1 },
      ],
      rows: [
        { id: 1, project_id: 1, title: 'Ship static free hosting mode', done: 1 },
        { id: 2, project_id: 1, title: 'Wire browser SQLite store', done: 1 },
        { id: 3, project_id: 2, title: 'Add unit tests for health check', done: 0 },
      ],
    },
  };
}

function createTemplateFiles(template: string, name: string): Record<string, string> {
  if (template === 'python') {
    return {
      'main.py': `"""${name} — Starter Python Project"""\n\ndef greet(user: str) -> str:\n    return f"Hello from {user} in Glyder!"\n\nif __name__ == "__main__":\n    print(greet("${name}"))\n`,
      'requirements.txt': 'requests==2.32.3\npytest==8.3.4\n',
      'README.md': `# ${name}\n\nPython starter project created in Glyder.\n`,
    };
  }
  if (template === 'node') {
    return {
      'index.js': `console.log("Running ${name} inside Glyder!");\nconst items = [1, 2, 3, 4];\nconsole.log("Sum:", items.reduce((a, b) => a + b, 0));\n`,
      'package.json': JSON.stringify(
        { name: name.toLowerCase().replace(/[^a-z0-9-]/g, '-'), version: '1.0.0', type: 'module', dependencies: {} },
        null,
        2,
      ),
      'README.md': `# ${name}\n\nNode.js starter project.\n`,
    };
  }
  if (template === 'java') {
    return {
      'src/Main.java': `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from ${name} in Glyder!");\n    }\n}\n`,
      'README.md': `# ${name}\n\nJava starter project.\n`,
    };
  }
  if (template === 'cpp') {
    return {
      'main.cpp': `#include <iostream>\n\nint main() {\n    std::cout << "Hello from ${name} in Glyder!" << std::endl;\n    return 0;\n}\n`,
      'README.md': `# ${name}\n\nC++ starter project.\n`,
    };
  }
  return {
    'index.html': `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <title>${name}</title>\n    <link rel="stylesheet" href="styles.css" />\n  </head>\n  <body>\n    <main class="card">\n      <h1>${name}</h1>\n      <p>Edit HTML, CSS, or JS and watch the live preview update instantly.</p>\n      <button id="btn">Click me</button>\n      <p id="out" class="muted">Ready.</p>\n    </main>\n    <script src="app.js"></script>\n  </body>\n</html>\n`,
    'styles.css': `body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  background: #f7faf8;\n  color: #0f1f1b;\n}\n.card {\n  background: #ffffff;\n  border: 1px solid #d5e1dc;\n  border-radius: 12px;\n  padding: 28px 32px;\n  max-width: 420px;\n  box-shadow: 0 8px 24px rgba(15, 31, 27, 0.06);\n}\nbutton {\n  background: #0f766e;\n  color: #fff;\n  border: 0;\n  border-radius: 6px;\n  padding: 8px 16px;\n  font-weight: 600;\n  cursor: pointer;\n}\n.muted {\n  color: #4e635d;\n  font-size: 13px;\n}\n`,
    'app.js': `let count = 0;\nconst btn = document.getElementById('btn');\nconst out = document.getElementById('out');\nif (btn && out) {\n  btn.addEventListener('click', () => {\n    count += 1;\n    out.textContent = \`Clicked \${count} time\${count === 1 ? '' : 's'}.\`;\n    console.log('Button clicked:', count);\n  });\n}\nconsole.log('${name} loaded cleanly!');\n`,
    'package.json': JSON.stringify(
      { name: 'glyder-web-starter', version: '1.0.0', private: true, dependencies: { dayjs: '^1.11.13' } },
      null,
      2,
    ),
    'schema.sql': `-- Sample query for Database Studio\nSELECT name, stack, status FROM projects ORDER BY id ASC;\n`,
    'README.md': `# ${name}\n\nEditable starter web workspace hosted right in your browser.\n`,
  };
}

function seedWorkspace(): WorkspaceStore {
  const ts = nowIso();
  const webFiles = createTemplateFiles('web', 'Glyder Web Starter');
  const pyFiles = createTemplateFiles('python', 'Python API Kit');

  return {
    projects: {
      'glyder-web-starter': {
        meta: {
          id: 'glyder-web-starter',
          name: 'Glyder Web Starter',
          template: 'web',
          description: 'Live HTML, CSS, JS preview starter with SQL schema and Git history.',
          createdAt: ts,
          updatedAt: ts,
          favorite: true,
          notes: '# Glyder Notes\n\n- Edit `index.html`, `styles.css`, or `app.js` to see live updates.\n- Open **Database Studio** to run SQL right in your browser.\n- Open **Settings** to paste your own free AI API key.\n',
          tasks: [
            { id: 't1', title: 'Customize index.html greeting', done: false },
            { id: 't2', title: 'Try a Code Time-Machine snapshot', done: false },
          ],
          runtimeHint: 'node',
        },
        files: {
          ...webFiles,
          'README.md': `${webFiles['README.md']}\nUpdated locally for demonstration.\n`,
        },
        git: {
          initialized: true,
          branch: 'main',
          branches: ['main'],
          staged: [],
          commits: [
            {
              hash: 'a1b2c3d',
              author: 'Glyder Workspace',
              date: ts.slice(0, 10),
              message: 'Initial starter project commit',
              branch: 'main',
              files: { ...webFiles },
            },
          ],
        },
        snapshots: [
          {
            id: `snap-${Date.now()}-init`,
            label: 'Initial project seed',
            trigger: 'manual',
            createdAt: ts,
            fileCount: Object.keys(webFiles).length,
            files: Object.keys(webFiles).sort(),
            contents: { ...webFiles },
          },
        ],
        db: defaultDb(),
      },
      'python-api-kit': {
        meta: {
          id: 'python-api-kit',
          name: 'Python API Kit',
          template: 'python',
          description: 'Starter Python project with requirements.txt and documentation.',
          createdAt: ts,
          updatedAt: ts,
          favorite: false,
          notes: 'Edit `main.py` or search PyPI packages in the Dependencies panel.\n',
          tasks: [],
          runtimeHint: 'python3',
        },
        files: pyFiles,
        git: {
          initialized: true,
          branch: 'main',
          branches: ['main'],
          staged: [],
          commits: [
            {
              hash: 'd4e5f6a',
              author: 'Glyder Workspace',
              date: ts.slice(0, 10),
              message: 'Seed Python API starter',
              branch: 'main',
              files: { ...pyFiles },
            },
          ],
        },
        snapshots: [],
        db: defaultDb(),
      },
    },
  };
}

function readStore(): WorkspaceStore {
  try {
    const raw = localStorage.getItem(WS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceStore;
      if (parsed && parsed.projects && Object.keys(parsed.projects).length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupt storage
  }
  const seeded = seedWorkspace();
  writeStore(seeded);
  return seeded;
}

function writeStore(store: WorkspaceStore): void {
  try {
    localStorage.setItem(WS_KEY, JSON.stringify(store));
  } catch {
    // ignore quota exceeded
  }
}

function getProject(store: WorkspaceStore, projectId: string): StoredProject {
  const proj = store.projects[projectId];
  if (!proj) throw new Error(`Project "${projectId}" not found.`);
  return proj;
}

function buildTree(files: Record<string, string>): FileNode[] {
  const root: FileNode = { name: '', path: '', type: 'directory', children: [] };
  const sortedPaths = Object.keys(files).sort((a, b) => a.localeCompare(b));
  for (const p of sortedPaths) {
    const parts = p.split('/').filter(Boolean);
    let curr = root;
    let builtPath = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      builtPath = builtPath ? `${builtPath}/${part}` : part;
      const isFile = i === parts.length - 1;
      if (!curr.children) curr.children = [];
      let next = curr.children.find((c) => c.name === part && c.type === (isFile ? 'file' : 'directory'));
      if (!next) {
        next = isFile
          ? { name: part, path: builtPath, type: 'file', size: files[p].length }
          : { name: part, path: builtPath, type: 'directory', children: [] };
        curr.children.push(next);
      }
      curr = next;
    }
  }
  const sortNodes = (nodes: FileNode[]) => {
    nodes.sort((a, b) => (a.type !== b.type ? (a.type === 'directory' ? -1 : 1) : a.name.localeCompare(b.name)));
    for (const n of nodes) if (n.children) sortNodes(n.children);
  };
  if (root.children) sortNodes(root.children);
  return root.children || [];
}

function lineDiff(oldText: string, newText: string): { added: number; removed: number; diff: string } {
  const a = oldText.split(/\r?\n/);
  const b = newText.split(/\r?\n/);
  const out: string[] = [];
  let added = 0;
  let removed = 0;
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) {
    if (a[i] === b[i]) {
      out.push(`  ${a[i] ?? ''}`);
    } else {
      if (a[i] !== undefined) {
        out.push(`- ${a[i]}`);
        removed += 1;
      }
      if (b[i] !== undefined) {
        out.push(`+ ${b[i]}`);
        added += 1;
      }
    }
  }
  return { added, removed, diff: out.slice(0, 220).join('\n') };
}

function runSandboxedJs(code: string): Promise<{ stdout: string; stderr: string; exitCode: number; parsedErrors: Array<{ file: string; line: number; column: number; message: string }> }> {
  return new Promise((resolve) => {
    const logs: string[] = [];
    const errs: string[] = [];
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.style.display = 'none';

    const done = (exitCode: number) => {
      window.clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      iframe.remove();
      resolve({
        stdout: logs.join('\n'),
        stderr: errs.join('\n'),
        exitCode,
        parsedErrors: errs.length > 0 ? [{ file: 'script.js', line: 1, column: 1, message: errs[0] }] : [],
      });
    };

    const timer = window.setTimeout(() => {
      errs.push('Execution timed out (3s browser safety limit).');
      done(1);
    }, 3000);

    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== iframe.contentWindow || !ev.data || ev.data.__glyderRunner !== true) return;
      if (ev.data.kind === 'log') logs.push(String(ev.data.text));
      else if (ev.data.kind === 'err') errs.push(String(ev.data.text));
      else if (ev.data.kind === 'done') done(errs.length > 0 ? 1 : 0);
    };
    window.addEventListener('message', onMsg);

    const safeCode = JSON.stringify(code);
    iframe.srcdoc = `<!doctype html><html><body><script>
      const send = (kind, text) => parent.postMessage({ __glyderRunner: true, kind, text }, '*');
      const fmt = (args) => args.map(a => { try { return typeof a === 'object' ? JSON.stringify(a) : String(a); } catch { return String(a); } }).join(' ');
      console.log = (...a) => send('log', fmt(a));
      console.info = (...a) => send('log', fmt(a));
      console.warn = (...a) => send('log', '[warn] ' + fmt(a));
      console.error = (...a) => send('err', fmt(a));
      window.onerror = (m) => send('err', String(m));
      try {
        const fn = new Function(${safeCode});
        const out = fn();
        if (out !== undefined) send('log', String(out));
      } catch (e) {
        send('err', e && e.message ? e.message : String(e));
      }
      send('done', '');
    <\/script></body></html>`;
    document.body.appendChild(iframe);
  });
}

function executeLocalSql(proj: StoredProject, rawSql: string, confirmDestructive = false): QueryResult {
  const start = performance.now();
  const stripped = rawSql
    .replace(/^\s*(--[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*/g, '')
    .replace(/;\s*$/, '')
    .trim();

  if (!stripped) {
    return { columns: [], rows: [], rowCount: 0, durationMs: 0 };
  }
  const upper = stripped.toUpperCase();

  if (!confirmDestructive && (upper.startsWith('DROP ') || upper.startsWith('TRUNCATE ') || (upper.startsWith('DELETE ') && !upper.includes('WHERE ')))) {
    return {
      columns: [],
      rows: [],
      rowCount: 0,
      durationMs: Math.round(performance.now() - start),
      warning: 'Destructive SQL statement detected (DROP/TRUNCATE/unfiltered DELETE). Confirm to proceed.',
    };
  }

  // SHOW TABLES / PRAGMA
  if (upper === 'SHOW TABLES' || upper.startsWith('PRAGMA')) {
    const rows = Object.entries(proj.db).map(([name, t]) => ({ table: name, rows: t.rows.length }));
    return { columns: ['table', 'rows'], rows, rowCount: rows.length, durationMs: Math.round(performance.now() - start) };
  }

  // DROP TABLE
  const dropMatch = stripped.match(/^DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?([a-zA-Z0-9_]+)/i);
  if (dropMatch) {
    delete proj.db[dropMatch[1]];
    return { columns: ['result'], rows: [{ result: `Dropped table ${dropMatch[1]}` }], rowCount: 1, changes: 1, durationMs: Math.round(performance.now() - start) };
  }

  // CREATE TABLE
  const createMatch = stripped.match(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_]+)\s*\(([\s\S]+)\)/i);
  if (createMatch) {
    const tbl = createMatch[1];
    const cols = createMatch[2]
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean)
      .map((def) => {
        const parts = def.split(/\s+/);
        return { name: parts[0].replace(/["`]/g, ''), type: (parts[1] || 'TEXT').toUpperCase(), pk: /PRIMARY\s+KEY/i.test(def) ? 1 : 0 };
      });
    if (!proj.db[tbl]) proj.db[tbl] = { columns: cols, rows: [] };
    return { columns: ['result'], rows: [{ result: `Table ${tbl} ready` }], rowCount: 1, changes: 0, durationMs: Math.round(performance.now() - start) };
  }

  // INSERT INTO table (cols) VALUES (vals)
  const insertMatch = stripped.match(/^INSERT\s+INTO\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)\s*VALUES\s*\(([\s\S]+)\)/i);
  if (insertMatch) {
    const tblName = insertMatch[1];
    const table = proj.db[tblName];
    if (!table) throw new Error(`Table "${tblName}" does not exist.`);
    const cols = insertMatch[2].split(',').map((c) => c.trim().replace(/["`]/g, ''));
    const vals = insertMatch[3].split(',').map((v) => {
      const t = v.trim();
      if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"'))) return t.slice(1, -1);
      if (t.toUpperCase() === 'NULL') return null;
      const n = Number(t);
      return Number.isNaN(n) ? t : n;
    });
    const row: Record<string, unknown> = {};
    if (table.columns.some((c) => c.name === 'id' && c.pk) && !cols.includes('id')) {
      const maxId = table.rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
      row.id = maxId + 1;
    }
    cols.forEach((c, i) => {
      row[c] = vals[i] ?? null;
    });
    table.rows.push(row);
    return { columns: ['changes'], rows: [{ changes: 1 }], rowCount: 1, changes: 1, durationMs: Math.round(performance.now() - start) };
  }

  // DELETE FROM table [WHERE col = val]
  const delMatch = stripped.match(/^DELETE\s+FROM\s+([a-zA-Z0-9_]+)(?:\s+WHERE\s+([a-zA-Z0-9_]+)\s*=\s*(.+))?/i);
  if (delMatch) {
    const table = proj.db[delMatch[1]];
    if (!table) throw new Error(`Table "${delMatch[1]}" does not exist.`);
    const before = table.rows.length;
    if (!delMatch[2]) {
      table.rows = [];
    } else {
      const rawVal = delMatch[3].trim().replace(/^['"]|['"]$/g, '');
      table.rows = table.rows.filter((r) => String(r[delMatch[2]]) !== rawVal);
    }
    const changes = before - table.rows.length;
    return { columns: ['changes'], rows: [{ changes }], rowCount: 1, changes, durationMs: Math.round(performance.now() - start) };
  }

  // SELECT ... FROM table [WHERE ...] [ORDER BY ...] [LIMIT n]
  const selMatch = stripped.match(/^SELECT\s+([\s\S]+?)\s+FROM\s+([a-zA-Z0-9_]+)([\s\S]*)$/i);
  if (selMatch) {
    const selectPart = selMatch[1].trim();
    const tblName = selMatch[2];
    const rest = selMatch[3] || '';
    const table = proj.db[tblName];
    if (!table) throw new Error(`Table "${tblName}" does not exist.`);

    let rows = [...table.rows];
    const whereMatch = rest.match(/WHERE\s+([a-zA-Z0-9_]+)\s*(=|!=|>|<)\s*('[^']*'|"[^"]*"|[^\s]+)/i);
    if (whereMatch) {
      const [, col, op, valRaw] = whereMatch;
      const val = valRaw.replace(/^['"]|['"]$/g, '');
      rows = rows.filter((r) => {
        const rv = r[col];
        if (op === '=') return String(rv) === val;
        if (op === '!=') return String(rv) !== val;
        if (op === '>') return Number(rv) > Number(val);
        return Number(rv) < Number(val);
      });
    }

    const orderMatch = rest.match(/ORDER\s+BY\s+([a-zA-Z0-9_]+)(?:\s+(ASC|DESC))?/i);
    if (orderMatch) {
      const [, col, dir] = orderMatch;
      const mult = dir?.toUpperCase() === 'DESC' ? -1 : 1;
      rows.sort((x, y) => String(x[col] ?? '').localeCompare(String(y[col] ?? ''), undefined, { numeric: true }) * mult);
    }

    const limitMatch = rest.match(/LIMIT\s+(\d+)/i);
    if (limitMatch) rows = rows.slice(0, Number(limitMatch[1]));

    if (/^COUNT\s*\(\s*\*\s*\)$/i.test(selectPart)) {
      return {
        columns: ['count'],
        rows: [{ count: rows.length }],
        rowCount: 1,
        durationMs: Math.round(performance.now() - start),
      };
    }

    const cols =
      selectPart === '*'
        ? table.columns.map((c) => c.name)
        : selectPart.split(',').map((c) => c.trim().split(/\s+AS\s+/i)[0].trim());
    const projected = rows.map((r) => {
      const out: Record<string, unknown> = {};
      for (const c of cols) out[c] = r[c] ?? null;
      return out;
    });
    return {
      columns: cols,
      rows: projected,
      rowCount: projected.length,
      durationMs: Math.round(performance.now() - start),
    };
  }

  throw new Error('Browser SQL mode supports SELECT, INSERT, DELETE, CREATE TABLE, DROP TABLE, and SHOW TABLES.');
}

async function callBrowserAi(
  config: ByokAiConfig | undefined,
  systemPrompt: string,
  userMessage: string,
): Promise<{ text: string; model: string; provider: AiProviderId }> {
  const provider: AiProviderId = config?.provider || 'gemini';
  const apiKey = (config?.apiKey || '').trim();
  if (!apiKey) {
    throw new Error(
      `No API key set for ${provider.toUpperCase()}. Open Settings to add your own free API key (saved only in your browser).`,
    );
  }
  const model = (config?.model || '').trim() || (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini');

  if (provider === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ parts: [{ text: userMessage }] }],
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      error?: { message?: string };
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    if (!resp.ok) throw new Error(data.error?.message || `Gemini API error (${resp.status}).`);
    const text =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || 'No response returned by Gemini.';
    return { text, model, provider };
  }

  if (provider === 'anthropic') {
    throw new Error(
      'Anthropic blocks direct browser calls via CORS. On free static hosting, use Gemini, Groq, OpenRouter, or OpenAI — or run Glyder Desktop for Anthropic.',
    );
  }

  let endpoint = 'https://api.openai.com/v1/chat/completions';
  if (provider === 'groq') endpoint = 'https://api.groq.com/openai/v1/chat/completions';
  else if (provider === 'openrouter') endpoint = 'https://openrouter.ai/api/v1/chat/completions';
  else if (provider === 'custom') {
    if (!config?.baseUrl) throw new Error('Enter a Custom Base URL in Settings.');
    const safe = new URL(config.baseUrl.trim());
    if (safe.protocol !== 'https:' && safe.protocol !== 'http:') {
      throw new Error('Custom Base URL must start with http:// or https://.');
    }
    endpoint = safe.toString().replace(/\/+$/, '');
    if (!endpoint.endsWith('/chat/completions')) endpoint += '/chat/completions';
  }

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    error?: { message?: string };
    choices?: Array<{ message?: { content?: string } }>;
  };
  if (!resp.ok) throw new Error(data.error?.message || `${provider} API error (${resp.status}).`);
  const text = data.choices?.[0]?.message?.content?.trim() || 'No response returned.';
  return { text, model, provider };
}

export const localEngine = {
  listProjects: (): { projects: ProjectMeta[] } => {
    const store = readStore();
    return { projects: Object.values(store.projects).map((p) => p.meta) };
  },

  createProject: (payload: { name: string; template: string; description?: string }): { project: ProjectMeta } => {
    const store = readStore();
    const id = payload.name.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-').replace(/-+/g, '-') || `proj-${Date.now()}`;
    const finalId = store.projects[id] ? `${id}-${Date.now().toString().slice(-3)}` : id;
    const ts = nowIso();
    const files = createTemplateFiles(payload.template, payload.name);
    const meta: ProjectMeta = {
      id: finalId,
      name: payload.name.trim(),
      template: payload.template,
      description: payload.description || `${payload.template} workspace project`,
      createdAt: ts,
      updatedAt: ts,
      favorite: false,
      notes: '',
      tasks: [],
      runtimeHint: payload.template === 'python' ? 'python3' : payload.template === 'java' ? 'java' : payload.template === 'cpp' ? 'g++' : 'node',
    };
    store.projects[finalId] = {
      meta,
      files,
      git: { initialized: true, branch: 'main', branches: ['main'], staged: [], commits: [] },
      snapshots: [],
      db: defaultDb(),
    };
    writeStore(store);
    return { project: meta };
  },

  updateProjectMeta: (projectId: string, payload: Partial<ProjectMeta>): { project: ProjectMeta } => {
    const store = readStore();
    const proj = getProject(store, projectId);
    proj.meta = { ...proj.meta, ...payload, updatedAt: nowIso() };
    writeStore(store);
    return { project: proj.meta };
  },

  getFileTree: (projectId: string): { tree: FileNode[] } => {
    const store = readStore();
    return { tree: buildTree(getProject(store, projectId).files) };
  },

  readFile: (projectId: string, filePath: string): { content: string; size: number; path: string } => {
    const store = readStore();
    const proj = getProject(store, projectId);
    if (!Object.prototype.hasOwnProperty.call(proj.files, filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }
    const content = proj.files[filePath];
    return { content, size: content.length, path: filePath };
  },

  saveFile: (projectId: string, filePath: string, content: string): { ok: boolean } => {
    const store = readStore();
    const proj = getProject(store, projectId);
    proj.files[filePath] = content;
    proj.meta.updatedAt = nowIso();
    writeStore(store);
    return { ok: true };
  },

  createEntry: (projectId: string, relPath: string, type: 'file' | 'directory'): { ok: boolean } => {
    const store = readStore();
    const proj = getProject(store, projectId);
    const clean = relPath.replace(/^[/\\]+/, '');
    if (type === 'directory') {
      proj.files[`${clean}/.gitkeep`] = '';
    } else if (!Object.prototype.hasOwnProperty.call(proj.files, clean)) {
      proj.files[clean] = '';
    }
    writeStore(store);
    return { ok: true };
  },

  renameEntry: (projectId: string, oldPath: string, newPath: string): { ok: boolean } => {
    const store = readStore();
    const proj = getProject(store, projectId);
    if (Object.prototype.hasOwnProperty.call(proj.files, oldPath)) {
      proj.files[newPath] = proj.files[oldPath];
      delete proj.files[oldPath];
    }
    writeStore(store);
    return { ok: true };
  },

  deleteEntry: (projectId: string, relPath: string): { ok: boolean } => {
    const store = readStore();
    const proj = getProject(store, projectId);
    for (const k of Object.keys(proj.files)) {
      if (k === relPath || k.startsWith(`${relPath}/`)) delete proj.files[k];
    }
    writeStore(store);
    return { ok: true };
  },

  search: (projectId: string, q: string, regex = false, caseSensitive = false): { matches: SearchMatch[] } => {
    if (!q.trim()) return { matches: [] };
    const store = readStore();
    const proj = getProject(store, projectId);
    const matches: SearchMatch[] = [];
    const re = regex ? new RegExp(q, caseSensitive ? 'g' : 'gi') : null;
    for (const [filePath, content] of Object.entries(proj.files)) {
      const lines = content.split(/\r?\n/);
      lines.forEach((line, i) => {
        if (matches.length >= 120) return;
        const idx = re ? line.search(re) : (caseSensitive ? line : line.toLowerCase()).indexOf(caseSensitive ? q : q.toLowerCase());
        if (idx >= 0) matches.push({ path: filePath, line: i + 1, column: idx + 1, preview: line.trim().slice(0, 140) });
      });
    }
    return { matches };
  },

  getDependencies: (projectId: string): DependencyReport => {
    const store = readStore();
    const proj = getProject(store, projectId);
    if (proj.files['package.json']) {
      try {
        const pkg = JSON.parse(proj.files['package.json']) as {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        };
        const list = [
          ...Object.entries(pkg.dependencies || {}).map(([name, version]) => ({ name, version, section: 'dependencies', ecosystem: 'npm' })),
          ...Object.entries(pkg.devDependencies || {}).map(([name, version]) => ({ name, version, section: 'devDependencies', ecosystem: 'npm' })),
        ];
        return { ecosystem: 'Node.js / npm', manifestFile: 'package.json', dependencies: list, runtimeRequired: 'node' };
      } catch {
        // fall through
      }
    }
    if (proj.files['requirements.txt']) {
      const list = proj.files['requirements.txt']
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'))
        .map((line) => {
          const [name, version] = line.split(/[=<>~]+/);
          return { name: name.trim(), version: version ? version.trim() : 'latest', section: 'requirements', ecosystem: 'pip' };
        });
      return { ecosystem: 'Python / pip', manifestFile: 'requirements.txt', dependencies: list, runtimeRequired: 'python3' };
    }
    return { ecosystem: 'Browser Workspace', manifestFile: null, dependencies: [], runtimeRequired: 'browser' };
  },

  getRuntimes: (): { runtimes: RuntimeInfo[] } => ({
    runtimes: [
      { id: 'html', language: 'HTML / CSS', name: 'Live Browser Engine', command: 'iframe', installed: true, version: 'Built-in', path: 'browser', installHint: 'Ready automatically.' },
      { id: 'node', language: 'JavaScript', name: 'Browser JS Sandbox', command: 'sandbox', installed: true, version: 'ES2024', path: 'browser', installHint: 'Runs directly in browser.' },
      { id: 'sql', language: 'SQL', name: 'Browser SQL Engine', command: 'sql', installed: true, version: 'Built-in', path: 'localStorage', installHint: 'Persisted locally.' },
      { id: 'json', language: 'JSON', name: 'JSON Validator', command: 'JSON.parse', installed: true, version: 'Built-in', path: 'browser', installHint: 'Ready automatically.' },
      { id: 'python3', language: 'Python', name: 'Python 3', command: 'python3', installed: false, version: null, path: null, installHint: 'Download Glyder Desktop to execute Python locally.' },
      { id: 'gcc', language: 'C', name: 'GCC', command: 'gcc', installed: false, version: null, path: null, installHint: 'Download Glyder Desktop to compile C locally.' },
      { id: 'g++', language: 'C++', name: 'G++', command: 'g++', installed: false, version: null, path: null, installHint: 'Download Glyder Desktop to compile C++ locally.' },
      { id: 'java', language: 'Java', name: 'JDK', command: 'java', installed: false, version: null, path: null, installHint: 'Download Glyder Desktop to run Java locally.' },
      { id: 'go', language: 'Go', name: 'Go', command: 'go', installed: false, version: null, path: null, installHint: 'Download Glyder Desktop to run Go locally.' },
      { id: 'rustc', language: 'Rust', name: 'Rust', command: 'rustc', installed: false, version: null, path: null, installHint: 'Download Glyder Desktop to compile Rust locally.' },
    ],
  }),

  runFile: async (projectId: string, filePath: string) => {
    const store = readStore();
    const proj = getProject(store, projectId);
    const content = proj.files[filePath] ?? '';
    const ext = filePath.split('.').pop()?.toLowerCase() || '';
    const start = performance.now();

    if (ext === 'html' || ext === 'htm' || ext === 'css') {
      return {
        language: ext.toUpperCase(),
        command: `preview ${filePath}`,
        installed: true,
        stdout: `Opened ${filePath} in Live Browser Preview.`,
        stderr: '',
        exitCode: 0,
        durationMs: Math.round(performance.now() - start),
        parsedErrors: [],
        openPreview: true,
      };
    }

    if (ext === 'js' || ext === 'mjs' || ext === 'cjs') {
      const res = await runSandboxedJs(content);
      return {
        language: 'JavaScript (Browser Sandbox)',
        command: `sandbox run ${filePath}`,
        installed: true,
        stdout: res.stdout,
        stderr: res.stderr,
        exitCode: res.exitCode,
        durationMs: Math.round(performance.now() - start),
        parsedErrors: res.parsedErrors.map((e) => ({ ...e, file: filePath })),
      };
    }

    if (ext === 'json') {
      try {
        const parsed = JSON.parse(content);
        return {
          language: 'JSON',
          command: `JSON.parse ${filePath}`,
          installed: true,
          stdout: `Valid JSON (${Array.isArray(parsed) ? `${parsed.length} items` : `${Object.keys(parsed || {}).length} keys`}).`,
          stderr: '',
          exitCode: 0,
          durationMs: Math.round(performance.now() - start),
          parsedErrors: [],
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid JSON';
        return {
          language: 'JSON',
          command: `JSON.parse ${filePath}`,
          installed: true,
          stdout: '',
          stderr: msg,
          exitCode: 1,
          durationMs: Math.round(performance.now() - start),
          parsedErrors: [{ file: filePath, line: 1, column: 1, message: msg }],
        };
      }
    }

    if (ext === 'sql') {
      try {
        const res = executeLocalSql(proj, content, false);
        writeStore(store);
        return {
          language: 'SQL (Browser Store)',
          command: `sql ${filePath}`,
          installed: true,
          stdout: res.warning || JSON.stringify(res.rows, null, 2),
          stderr: '',
          exitCode: 0,
          durationMs: res.durationMs,
          parsedErrors: [],
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'SQL error';
        return {
          language: 'SQL',
          command: `sql ${filePath}`,
          installed: true,
          stdout: '',
          stderr: msg,
          exitCode: 1,
          durationMs: Math.round(performance.now() - start),
          parsedErrors: [{ file: filePath, line: 1, column: 1, message: msg }],
        };
      }
    }

    return {
      language: ext.toUpperCase() || 'Native',
      command: `local-runtime ${filePath}`,
      installed: false,
      stdout: '',
      stderr: `Static browser hosting runs HTML/CSS, JavaScript, JSON, and SQL natively. To compile/run .${ext} files on your machine, download Glyder Desktop from the Home Page.`,
      exitCode: 1,
      durationMs: Math.round(performance.now() - start),
      parsedErrors: [],
    };
  },

  runCommand: async (projectId: string, rawCmd: string) => {
    const start = performance.now();
    const cmd = rawCmd.trim();
    const store = readStore();
    const proj = getProject(store, projectId);

    const stripQuotes = (s: string) => s.replace(/^['"]|['"]$/g, '');
    const parts: string[] = [];
    const tokenRe = /"([^"]*)"|'([^']*)'|(\S+)/g;
    let tm: RegExpExecArray | null;
    while ((tm = tokenRe.exec(cmd))) {
      parts.push(tm[1] ?? tm[2] ?? tm[3]);
    }
    const bin = parts[0]?.toLowerCase() || '';

    const ok = (stdout: string) => ({
      command: cmd,
      stdout,
      stderr: '',
      exitCode: 0,
      durationMs: Math.round(performance.now() - start),
      parsedErrors: [],
    });

    const fail = (stderr: string) => ({
      command: cmd,
      stdout: '',
      stderr,
      exitCode: 1,
      durationMs: Math.round(performance.now() - start),
      parsedErrors: [],
    });

    const scaffoldReactFiles = (prefix = '') => {
      const p = prefix ? `${prefix.replace(/\/+$/, '')}/` : '';
      const created: string[] = [];
      const files: Record<string, string> = {
        [`${p}index.html`]: `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Glyder React App</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.jsx"></script>\n  </body>\n</html>\n`,
        [`${p}src/main.jsx`]: `import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App.jsx';\nimport './index.css';\n\ncreateRoot(document.getElementById('root')).render(\n  <React.StrictMode>\n    <App />\n  </React.StrictMode>\n);\n`,
        [`${p}src/App.jsx`]: `import { useState } from 'react';\n\nexport default function App() {\n  const [count, setCount] = useState(0);\n\n  return (\n    <main className="app">\n      <h1>Hello from Glyder + React</h1>\n      <p>Edit <code>src/App.jsx</code> and save to update your app.</p>\n      <button onClick={() => setCount((c) => c + 1)}>Count: {count}</button>\n    </main>\n  );\n}\n`,
        [`${p}src/index.css`]: `body {\n  font-family: system-ui, -apple-system, sans-serif;\n  margin: 0;\n  background: #f7faf8;\n  color: #0f1f1b;\n}\n.app {\n  max-width: 640px;\n  margin: 4rem auto;\n  padding: 2rem;\n  background: #ffffff;\n  border: 1px solid #d5e1dc;\n  border-radius: 12px;\n}\nbutton {\n  background: #0f766e;\n  color: #fff;\n  border: none;\n  border-radius: 8px;\n  padding: 0.6rem 1rem;\n  font-weight: 600;\n  cursor: pointer;\n}\n`,
        [`${p}vite.config.js`]: `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({\n  plugins: [react()],\n});\n`,
      };
      for (const [k, v] of Object.entries(files)) {
        proj.files[k] = v;
        created.push(k);
      }
      const pkgKey = `${p}package.json`;
      const existing = proj.files[pkgKey]
        ? (JSON.parse(proj.files[pkgKey]) as Record<string, unknown>)
        : {};
      const deps = { ...((existing.dependencies as Record<string, string>) || {}), react: '^19.0.0', 'react-dom': '^19.0.0' };
      const devDeps = {
        ...((existing.devDependencies as Record<string, string>) || {}),
        '@vitejs/plugin-react': '^4.3.0',
        vite: '^6.0.0',
      };
      proj.files[pkgKey] = JSON.stringify(
        {
          name: (existing.name as string) || proj.meta.id,
          private: true,
          version: (existing.version as string) || '1.0.0',
          type: 'module',
          scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
          dependencies: deps,
          devDependencies: devDeps,
        },
        null,
        2,
      );
      created.push(pkgKey);
      writeStore(store);
      return created;
    };

    if (bin === 'help') {
      return ok([
        'Glyder Integrated Terminal (Browser Engine + full OS shell on Desktop)',
        '',
        'Files:      ls, dir, pwd, cat <file>, touch <file>, mkdir <dir>, cp <src> <dst>, mv <src> <dst>, rm <file>, grep <text>, find',
        'Node / npm: node -v, node <file>, node -e "<code>", npm init -y, npm install <pkg>, npm uninstall <pkg>, npm list, npm run <script>',
        'React:      npx create-react-app [dir]  |  npm create vite [dir]  |  npm install react',
        'Python/pip: python3 --version, pip list, pip freeze, pip install <pkg>, pip install node, pip uninstall <pkg>',
        'Git:        git init, git status, git add .|<file>, git commit -m "msg", git branch [name], git checkout <branch>, git log, git diff [file]',
        'System:     echo, date, whoami, uname, env, clear, cls, help',
      ].join('\n'));
    }
    if (bin === 'clear' || bin === 'cls') return ok('__CLEAR_TERMINAL__');
    if (bin === 'pwd') return ok(`/workspace/${proj.meta.id}`);
    if (bin === 'whoami') return ok('glyder-developer');
    if (bin === 'uname') return ok('Glyder-Browser-Shell ES2024');
    if (bin === 'env') return ok(`PROJECT=${proj.meta.id}\nNODE_ENV=development\nSHELL=glyder-terminal`);
    if (bin === 'date') return ok(new Date().toString());
    if (bin === 'echo') return ok(parts.slice(1).join(' '));
    if (bin === 'ls' || bin === 'dir') {
      const files = Object.keys(proj.files).sort();
      return ok(files.join('\n') || '(empty)');
    }
    if (bin === 'find') {
      const filter = parts[1] ? stripQuotes(parts[1]).toLowerCase() : '';
      const files = Object.keys(proj.files)
        .filter((f) => !filter || f.toLowerCase().includes(filter))
        .sort();
      return ok(files.join('\n') || '(no matches)');
    }
    if (bin === 'grep') {
      const pattern = parts[1] || '';
      if (!pattern) return fail('Usage: grep <pattern> [file]');
      const target = parts[2];
      const results: string[] = [];
      for (const [f, content] of Object.entries(proj.files)) {
        if (target && f !== target) continue;
        content.split(/\r?\n/).forEach((line, idx) => {
          if (line.toLowerCase().includes(pattern.toLowerCase())) {
            results.push(`${f}:${idx + 1}: ${line.trim()}`);
          }
        });
      }
      return ok(results.slice(0, 80).join('\n') || `(no matches for "${pattern}")`);
    }
    if (bin === 'cat' || bin === 'type') {
      const f = parts[1];
      if (!f || !Object.prototype.hasOwnProperty.call(proj.files, f)) {
        return fail(`${bin}: ${f || ''}: No such file`);
      }
      return ok(proj.files[f]);
    }
    if (bin === 'mkdir' && parts[1]) {
      const clean = parts[1].replace(/^[/\\]+|[/\\]+$/g, '');
      proj.files[`${clean}/.gitkeep`] = '';
      writeStore(store);
      return ok(`Created directory ${clean}/`);
    }
    if (bin === 'touch' && parts[1]) {
      proj.files[parts[1]] = proj.files[parts[1]] ?? '';
      writeStore(store);
      return ok(`Created ${parts[1]}`);
    }
    if (bin === 'cp' && parts[1] && parts[2]) {
      if (!Object.prototype.hasOwnProperty.call(proj.files, parts[1])) return fail(`cp: ${parts[1]}: No such file`);
      proj.files[parts[2]] = proj.files[parts[1]];
      writeStore(store);
      return ok(`Copied ${parts[1]} -> ${parts[2]}`);
    }
    if (bin === 'mv' && parts[1] && parts[2]) {
      if (!Object.prototype.hasOwnProperty.call(proj.files, parts[1])) return fail(`mv: ${parts[1]}: No such file`);
      proj.files[parts[2]] = proj.files[parts[1]];
      delete proj.files[parts[1]];
      writeStore(store);
      return ok(`Moved ${parts[1]} -> ${parts[2]}`);
    }
    if (bin === 'rm' && parts[1]) {
      const target = parts.find((p, i) => i > 0 && !p.startsWith('-'));
      if (!target) return fail('Usage: rm <file>');
      let removed = 0;
      for (const k of Object.keys(proj.files)) {
        if (k === target || k.startsWith(`${target}/`)) {
          delete proj.files[k];
          removed++;
        }
      }
      if (removed === 0) return fail(`rm: ${target}: No such file`);
      writeStore(store);
      return ok(`Removed ${removed} item(s).`);
    }
    if (bin === 'node') {
      const arg = parts[1];
      if (!arg || arg === '-v' || arg === '--version') return ok('v22.24.0 (Glyder ES2024 Sandbox)');
      if (arg === '-e' || arg === '--eval') {
        const snippet = cmd.replace(/^node\s+(-e|--eval)\s+/, '');
        const r = await runSandboxedJs(stripQuotes(snippet));
        return { command: cmd, ...r, durationMs: Math.round(performance.now() - start) };
      }
      if (proj.files[arg]) {
        const r = await runSandboxedJs(proj.files[arg]);
        return { command: cmd, ...r, durationMs: Math.round(performance.now() - start) };
      }
      return fail(`node: cannot find module '${arg}'`);
    }
    if (bin === 'python' || bin === 'python3') {
      if (parts[1] === '--version' || parts[1] === '-V') return ok('Python 3.12.x (Manifest mode in browser; full runtime in Glyder Desktop)');
      return fail('Run Python scripts directly inside Glyder Desktop (or add packages via "pip install <pkg>" here).');
    }
    if (bin === 'pip' || bin === 'pip3') {
      const sub = (parts[1] || '').toLowerCase();
      if (sub === '--version' || sub === '-V') return ok('pip 24.3 (Glyder Package Manager)');
      if (sub === 'list' || sub === 'freeze') {
        return ok(proj.files['requirements.txt']?.trim() || '(no Python packages listed in requirements.txt)');
      }
      if (sub === 'install') {
        const pkgs = parts.slice(2).filter((p) => !p.startsWith('-'));
        if (pkgs.length === 0) return fail('Usage: pip install <package> [package2 ...]');
        const notes: string[] = [];
        for (const pkgName of pkgs) {
          if (pkgName.toLowerCase() === 'node' || pkgName.toLowerCase() === 'nodejs') {
            await localEngine.installPackage(projectId, 'pip', 'nodeenv', false);
            if (!proj.files['package.json']) {
              proj.files['package.json'] = JSON.stringify(
                { name: proj.meta.id, version: '1.0.0', type: 'module', scripts: { start: 'node index.js' }, dependencies: {} },
                null,
                2,
              );
              writeStore(store);
            }
            notes.push('Added "nodeenv" to requirements.txt and initialized package.json for Node.js.');
            notes.push('Node.js v22.24.0 sandbox is already active in Glyder! Try: node -v  or  npm install react');
          } else {
            await localEngine.installPackage(projectId, 'pip', pkgName, false);
            notes.push(`Successfully added "${pkgName}" to requirements.txt.`);
          }
        }
        return ok(notes.join('\n'));
      }
      if (sub === 'uninstall') {
        const pkgName = parts.slice(2).find((p) => !p.startsWith('-'));
        if (!pkgName) return fail('Usage: pip uninstall <package>');
        const r = await localEngine.uninstallPackage(projectId, 'pip', pkgName);
        return ok(r.stdout);
      }
      return fail(`Unknown pip command "${sub}". Try: pip install <pkg>, pip list, pip uninstall <pkg>`);
    }
    if (bin === 'npm') {
      const sub = (parts[1] || '').toLowerCase();
      if (sub === '-v' || sub === '--version') return ok('10.9.9 (Glyder npm manager)');
      if (sub === 'init') {
        if (!proj.files['package.json']) {
          proj.files['package.json'] = JSON.stringify(
            { name: proj.meta.id, version: '1.0.0', type: 'module', scripts: { start: 'node index.js' }, dependencies: {} },
            null,
            2,
          );
          writeStore(store);
        }
        return ok('Wrote package.json.');
      }
      if (sub === 'create' && (parts[2]?.startsWith('vite') || parts[2]?.startsWith('react'))) {
        const dir = parts[3] && parts[3] !== '.' ? parts[3] : '';
        const created = scaffoldReactFiles(dir);
        return ok(`Scaffolded React + Vite project (${created.length} files):\n${created.map((c) => `  + ${c}`).join('\n')}`);
      }
      if (sub === 'install' || sub === 'i' || sub === 'add') {
        const isDev = parts.includes('-D') || parts.includes('--save-dev');
        const pkgs = parts.slice(2).filter((p) => !p.startsWith('-'));
        if (pkgs.length === 0) return ok('Dependencies in package.json are up to date.');
        const notes: string[] = [];
        let addedReact = false;
        for (const p of pkgs) {
          const r = await localEngine.installPackage(projectId, 'npm', p, isDev);
          notes.push(`+ ${p} (${isDev ? 'devDependencies' : 'dependencies'})`);
          if (p === 'react' || p === 'react-dom') addedReact = true;
          if (!r.stdout) notes.push(`Added ${p}.`);
        }
        if (addedReact && !proj.files['src/App.jsx']) {
          const created = scaffoldReactFiles('');
          notes.push(`\nAuto-added React starter files:\n${created.map((c) => `  + ${c}`).join('\n')}`);
        }
        return ok(notes.join('\n'));
      }
      if (sub === 'uninstall' || sub === 'remove' || sub === 'rm') {
        const pkgName = parts.slice(2).find((p) => !p.startsWith('-'));
        if (!pkgName) return fail('Usage: npm uninstall <package>');
        const r = await localEngine.uninstallPackage(projectId, 'npm', pkgName);
        return ok(r.stdout);
      }
      if (sub === 'list' || sub === 'ls') {
        const report = localEngine.getDependencies(projectId);
        if (report.dependencies.length === 0) return ok('(no packages in package.json)');
        return ok(report.dependencies.map((d) => `├── ${d.name}@${d.version} (${d.section})`).join('\n'));
      }
      if (sub === 'run') {
        const script = parts[2];
        if (!script) return fail('Usage: npm run <script>');
        if (proj.files['package.json']) {
          try {
            const parsed = JSON.parse(proj.files['package.json']) as { scripts?: Record<string, string> };
            const cmdLine = parsed.scripts?.[script];
            if (cmdLine) return ok(`> ${script}\n> ${cmdLine}\n(Tip: run index.html in Live Preview or open Glyder Desktop for a live Vite dev server.)`);
          } catch {
            // ignore
          }
        }
        return fail(`Missing script: "${script}"`);
      }
      return fail(`Unknown npm command "${sub}". Try: npm init -y, npm install react, npm list, npm create vite`);
    }
    if (bin === 'npx') {
      const tool = (parts[1] || '').toLowerCase();
      if (tool.includes('create-react-app') || tool.includes('create-vite')) {
        const dir = parts[2] && parts[2] !== '.' ? parts[2] : '';
        const created = scaffoldReactFiles(dir);
        return ok(`Created React project (${created.length} files):\n${created.map((c) => `  + ${c}`).join('\n')}`);
      }
      return fail(`npx ${tool || '<tool>'}: Download Glyder Desktop for full host npx execution, or try "npx create-react-app".`);
    }
    if (bin === 'git') {
      const sub = parts[1];
      if (sub === 'init') {
        localEngine.gitInit(projectId);
        return ok('Initialized Git repository in browser workspace.');
      }
      if (sub === 'status') {
        const ov = localEngine.gitStatus(projectId);
        const lines = ov.changes.map((c) => `  ${c.status}  ${c.path}`);
        return ok(`On branch ${ov.branch}\n${lines.length ? lines.join('\n') : 'nothing to commit, working tree clean'}`);
      }
      if (sub === 'add') {
        const target = parts[2];
        localEngine.gitStage(projectId, !target || target === '.' ? undefined : target);
        return ok(target === '.' || !target ? 'Staged all changes.' : `Staged ${target}.`);
      }
      if (sub === 'commit') {
        const mIdx = parts.indexOf('-m');
        const msg = mIdx >= 0 ? parts[mIdx + 1] : '';
        if (!msg) return fail('Usage: git commit -m "message"');
        localEngine.gitCommit(projectId, msg);
        return ok(`Committed: "${msg}"`);
      }
      if (sub === 'branch') {
        if (parts[2]) {
          localEngine.gitBranch(projectId, parts[2], 'create');
          return ok(`Created and switched to branch ${parts[2]}.`);
        }
        const ov = localEngine.gitStatus(projectId);
        return ok(ov.branches.map((b) => (b === ov.branch ? `* ${b}` : `  ${b}`)).join('\n'));
      }
      if (sub === 'checkout' && parts[2]) {
        const bName = parts[2] === '-b' ? parts[3] : parts[2];
        if (!bName) return fail('Usage: git checkout <branch>');
        localEngine.gitBranch(projectId, bName, parts[2] === '-b' ? 'create' : 'checkout');
        return ok(`Switched to branch ${bName}.`);
      }
      if (sub === 'diff') {
        const target = parts[2] || Object.keys(proj.files)[0] || '';
        return ok(localEngine.gitDiff(projectId, target).diff);
      }
      if (sub === 'log') {
        const ov = localEngine.gitStatus(projectId);
        return ok(ov.commits.map((c) => `${c.hash} (${c.date}) ${c.message}`).join('\n') || 'No commits yet.');
      }
    }
    return fail(`"${bin}" requires a local OS shell. Type "help" for built-in commands (including npm, pip, node, react, git), or download Glyder Desktop for a full bash/PowerShell terminal.`);
  },

  checkErrors: async (projectId: string, filePath: string) => {
    const store = readStore();
    const content = getProject(store, projectId).files[filePath] ?? '';
    const ext = filePath.split('.').pop()?.toLowerCase() || '';
    const diagnostics: Array<{ file: string; line: number; column: number; severity: 'error' | 'warning'; message: string }> = [];

    if (ext === 'json') {
      try {
        JSON.parse(content);
      } catch (err) {
        diagnostics.push({ file: filePath, line: 1, column: 1, severity: 'error', message: err instanceof Error ? err.message : 'Invalid JSON' });
      }
    } else if (ext === 'js' || ext === 'mjs' || ext === 'cjs') {
      try {
        // Syntax check only — never executes the user code
        new Function(content);
      } catch (err) {
        diagnostics.push({ file: filePath, line: 1, column: 1, severity: 'error', message: err instanceof Error ? err.message : 'Syntax error' });
      }
    } else if (ext === 'html' || ext === 'htm') {
      const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
      const stack: Array<{ tag: string; line: number }> = [];
      content.split(/\r?\n/).forEach((lineText, idx) => {
        const cleaned = lineText.replace(/<!--[\s\S]*?-->/g, '');
        const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^>]*)?\/?>/g;
        let m: RegExpExecArray | null;
        while ((m = tagRe.exec(cleaned))) {
          const full = m[0];
          const tag = m[1].toLowerCase();
          if (voidTags.has(tag) || full.endsWith('/>') || tag === 'script' || tag === 'style') continue;
          if (full.startsWith('</')) {
            const last = stack.pop();
            if (!last || last.tag !== tag) {
              diagnostics.push({
                file: filePath,
                line: idx + 1,
                column: m.index + 1,
                severity: 'error',
                message: last ? `Mismatched </${tag}> (expected </${last.tag}>)` : `Unexpected </${tag}>`,
              });
            }
          } else {
            stack.push({ tag, line: idx + 1 });
          }
        }
      });
      if (stack.length > 0) {
        const u = stack[stack.length - 1];
        diagnostics.push({ file: filePath, line: u.line, column: 1, severity: 'error', message: `Unclosed <${u.tag}> tag.` });
      }
    }
    return { diagnostics };
  },

  gitStatus: (projectId: string): GitOverview => {
    const store = readStore();
    const proj = getProject(store, projectId);
    const headFiles = proj.git.commits[0]?.files || {};
    const allPaths = Array.from(new Set([...Object.keys(headFiles), ...Object.keys(proj.files)])).sort();
    const changes: GitOverview['changes'] = [];
    for (const p of allPaths) {
      const inHead = Object.prototype.hasOwnProperty.call(headFiles, p);
      const inWork = Object.prototype.hasOwnProperty.call(proj.files, p);
      if (inWork && !inHead) changes.push({ status: 'A', staged: proj.git.staged.includes(p), path: p });
      else if (!inWork && inHead) changes.push({ status: 'D', staged: proj.git.staged.includes(p), path: p });
      else if (headFiles[p] !== proj.files[p]) changes.push({ status: 'M', staged: proj.git.staged.includes(p), path: p });
    }
    return {
      initialized: proj.git.initialized,
      branch: proj.git.branch,
      branches: proj.git.branches,
      changes,
      commits: proj.git.commits.map(({ hash, author, date, message }) => ({ hash, author, date, message })),
    };
  },

  gitInit: (projectId: string): GitOverview => {
    const store = readStore();
    getProject(store, projectId).git.initialized = true;
    writeStore(store);
    return localEngine.gitStatus(projectId);
  },

  gitStage: (projectId: string, filePath?: string): GitOverview => {
    const store = readStore();
    const proj = getProject(store, projectId);
    if (!filePath) {
      proj.git.staged = localEngine.gitStatus(projectId).changes.map((c) => c.path);
    } else if (!proj.git.staged.includes(filePath)) {
      proj.git.staged.push(filePath);
    }
    writeStore(store);
    return localEngine.gitStatus(projectId);
  },

  gitUnstage: (projectId: string, filePath: string): GitOverview => {
    const store = readStore();
    const proj = getProject(store, projectId);
    proj.git.staged = proj.git.staged.filter((p) => p !== filePath);
    writeStore(store);
    return localEngine.gitStatus(projectId);
  },

  gitCommit: (projectId: string, message: string): GitOverview => {
    if (!message.trim()) throw new Error('Commit message is required.');
    const store = readStore();
    const proj = getProject(store, projectId);
    proj.git.commits.unshift({
      hash: Math.random().toString(16).slice(2, 9),
      author: 'Glyder Developer',
      date: nowIso().slice(0, 10),
      message: message.trim(),
      branch: proj.git.branch,
      files: { ...proj.files },
    });
    proj.git.staged = [];
    writeStore(store);
    return localEngine.gitStatus(projectId);
  },

  gitBranch: (projectId: string, name: string, action: 'create' | 'checkout'): GitOverview => {
    const clean = name.trim();
    if (!clean) throw new Error('Branch name is required.');
    const store = readStore();
    const proj = getProject(store, projectId);
    if (action === 'create' && !proj.git.branches.includes(clean)) proj.git.branches.push(clean);
    proj.git.branch = clean;
    writeStore(store);
    return localEngine.gitStatus(projectId);
  },

  gitDiff: (projectId: string, filePath: string): { diff: string } => {
    const store = readStore();
    const proj = getProject(store, projectId);
    const oldContent = proj.git.commits[0]?.files[filePath] || '';
    const newContent = proj.files[filePath] || '';
    return { diff: lineDiff(oldContent, newContent).diff || '(no changes)' };
  },

  listSnapshots: (projectId: string): { snapshots: SnapshotSummary[] } => {
    const store = readStore();
    const proj = getProject(store, projectId);
    return {
      snapshots: proj.snapshots.map(({ id, label, trigger, createdAt, fileCount, files }) => ({
        id, label, trigger, createdAt, fileCount, files,
      })),
    };
  },

  createSnapshot: (projectId: string, label?: string, trigger: SnapshotTrigger = 'manual'): { snapshot: SnapshotSummary } => {
    const store = readStore();
    const proj = getProject(store, projectId);
    const files = Object.keys(proj.files).sort();
    const snap: StoredSnapshot = {
      id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: (label || '').trim() || `Snapshot (${trigger})`,
      trigger,
      createdAt: nowIso(),
      fileCount: files.length,
      files,
      contents: { ...proj.files },
    };
    proj.snapshots.unshift(snap);
    if (proj.snapshots.length > 35) proj.snapshots = proj.snapshots.slice(0, 35);
    writeStore(store);
    return {
      snapshot: { id: snap.id, label: snap.label, trigger: snap.trigger, createdAt: snap.createdAt, fileCount: snap.fileCount, files: snap.files },
    };
  },

  getSnapshot: (projectId: string, snapshotId: string): SnapshotDetail => {
    const store = readStore();
    const proj = getProject(store, projectId);
    const snap = proj.snapshots.find((s) => s.id === snapshotId);
    if (!snap) throw new Error('Snapshot not found.');
    const paths = Array.from(new Set([...Object.keys(snap.contents), ...Object.keys(proj.files)])).sort();
    const diffs: SnapshotFileDiff[] = paths.map((p) => {
      const a = snap.contents[p];
      const b = proj.files[p];
      if (a !== undefined && b === undefined) {
        return { path: p, status: 'removed', added: 0, removed: a.split(/\r?\n/).length, diff: a.split(/\r?\n/).map((l) => `- ${l}`).join('\n') };
      }
      if (a === undefined && b !== undefined) {
        return { path: p, status: 'added', added: b.split(/\r?\n/).length, removed: 0, diff: b.split(/\r?\n/).map((l) => `+ ${l}`).join('\n') };
      }
      if (a === b) return { path: p, status: 'unchanged', added: 0, removed: 0, diff: '' };
      const d = lineDiff(a || '', b || '');
      return { path: p, status: 'modified', added: d.added, removed: d.removed, diff: d.diff };
    });
    return { id: snap.id, label: snap.label, trigger: snap.trigger, createdAt: snap.createdAt, fileCount: snap.fileCount, files: snap.files, diffs };
  },

  restoreSnapshot: (projectId: string, snapshotId: string, targetPath?: string): { restoredFiles: string[]; backupId: string } => {
    const backup = localEngine.createSnapshot(projectId, 'Pre-restore backup', 'restore-backup').snapshot;
    const store = readStore();
    const proj = getProject(store, projectId);
    const snap = proj.snapshots.find((s) => s.id === snapshotId);
    if (!snap) throw new Error('Snapshot not found.');
    const restoredFiles: string[] = [];
    if (targetPath && Object.prototype.hasOwnProperty.call(snap.contents, targetPath)) {
      proj.files[targetPath] = snap.contents[targetPath];
      restoredFiles.push(targetPath);
    } else {
      for (const [k, v] of Object.entries(snap.contents)) {
        proj.files[k] = v;
        restoredFiles.push(k);
      }
    }
    writeStore(store);
    return { restoredFiles, backupId: backup.id };
  },

  deleteSnapshot: (projectId: string, snapshotId: string): { ok: boolean } => {
    const store = readStore();
    const proj = getProject(store, projectId);
    proj.snapshots = proj.snapshots.filter((s) => s.id !== snapshotId);
    writeStore(store);
    return { ok: true };
  },

  searchPackages: async (ecosystem: PackageEcosystem, q: string): Promise<{ packages: RegistryPackage[] }> => {
    if (!q.trim()) return { packages: [] };
    if (ecosystem === 'npm') {
      const resp = await fetch(`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(q.trim())}&size=12`);
      if (!resp.ok) throw new Error(`npm registry returned ${resp.status}.`);
      const data = (await resp.json()) as {
        objects?: Array<{ package: { name: string; version: string; description?: string; links?: { npm?: string } } }>;
      };
      return {
        packages: (data.objects || []).map((o) => ({
          name: o.package.name,
          version: o.package.version,
          description: o.package.description || '',
          ecosystem: 'npm',
          links: o.package.links?.npm,
        })),
      };
    }
    const slug = q.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '-');
    const resp = await fetch(`https://pypi.org/pypi/${encodeURIComponent(slug)}/json`);
    if (resp.status === 404) return { packages: [] };
    if (!resp.ok) throw new Error(`PyPI returned ${resp.status}.`);
    const data = (await resp.json()) as { info?: { name?: string; version?: string; summary?: string } };
    if (!data.info?.name) return { packages: [] };
    return {
      packages: [{ name: data.info.name, version: data.info.version || 'latest', description: data.info.summary || '', ecosystem: 'pip' }],
    };
  },

  installPackage: async (projectId: string, ecosystem: PackageEcosystem, name: string, dev = false) => {
    const clean = name.trim();
    const store = readStore();
    const proj = getProject(store, projectId);
    if (ecosystem === 'npm') {
      const pkg = proj.files['package.json']
        ? (JSON.parse(proj.files['package.json']) as Record<string, Record<string, string>>)
        : { name: proj.meta.id, version: '1.0.0', dependencies: {} } as unknown as Record<string, Record<string, string>>;
      const section = dev ? 'devDependencies' : 'dependencies';
      if (!pkg[section]) pkg[section] = {};
      pkg[section][clean] = 'latest';
      proj.files['package.json'] = JSON.stringify(pkg, null, 2);
      writeStore(store);
      return {
        command: `npm install ${dev ? '--save-dev ' : ''}${clean}`,
        stdout: `Added "${clean}" to package.json (${section}). Run "npm install" locally or in Glyder Desktop to download node_modules.`,
        stderr: '',
        exitCode: 0,
      };
    }
    const lines = (proj.files['requirements.txt'] || '').split(/\r?\n/).filter(Boolean);
    if (!lines.some((l) => l.split(/[=<>~]/)[0].trim().toLowerCase() === clean.toLowerCase())) lines.push(clean);
    proj.files['requirements.txt'] = `${lines.join('\n')}\n`;
    writeStore(store);
    return {
      command: `pip install ${clean}`,
      stdout: `Added "${clean}" to requirements.txt. Run "pip install -r requirements.txt" locally to install.`,
      stderr: '',
      exitCode: 0,
    };
  },

  uninstallPackage: async (projectId: string, ecosystem: PackageEcosystem, name: string) => {
    const store = readStore();
    const proj = getProject(store, projectId);
    if (ecosystem === 'npm' && proj.files['package.json']) {
      const pkg = JSON.parse(proj.files['package.json']) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      delete pkg.dependencies?.[name];
      delete pkg.devDependencies?.[name];
      proj.files['package.json'] = JSON.stringify(pkg, null, 2);
      writeStore(store);
      return { command: `npm uninstall ${name}`, stdout: `Removed "${name}" from package.json.`, stderr: '', exitCode: 0 };
    }
    if (proj.files['requirements.txt']) {
      const lines = proj.files['requirements.txt']
        .split(/\r?\n/)
        .filter((l) => l.split(/[=<>~]/)[0].trim().toLowerCase() !== name.toLowerCase());
      proj.files['requirements.txt'] = `${lines.join('\n').trim()}\n`;
      writeStore(store);
    }
    return { command: `pip uninstall ${name}`, stdout: `Removed "${name}" from requirements.txt.`, stderr: '', exitCode: 0 };
  },

  dbSchema: (projectId: string): { tables: TableSchema[] } => {
    const store = readStore();
    const proj = getProject(store, projectId);
    const tables: TableSchema[] = Object.entries(proj.db).map(([name, t]) => ({
      name,
      rowCount: t.rows.length,
      columns: t.columns.map((c, idx) => ({
        cid: idx,
        name: c.name,
        type: c.type,
        notnull: c.notnull || 0,
        dflt_value: null,
        pk: c.pk || 0,
      })),
      foreignKeys: [],
      indexes: [],
    }));
    return { tables };
  },

  dbQuery: (projectId: string, sql: string, confirmDestructive = false): QueryResult => {
    const store = readStore();
    const proj = getProject(store, projectId);
    const res = executeLocalSql(proj, sql, confirmDestructive);
    writeStore(store);
    return res;
  },

  proxyRequest: async (payload: { url: string; method: string; headers?: Record<string, string>; body?: string }) => {
    const parsed = new URL(payload.url.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Only http:// and https:// URLs are supported.');
    }
    const start = performance.now();
    const resp = await fetch(parsed.toString(), {
      method: payload.method,
      headers: payload.headers,
      body: payload.method !== 'GET' && payload.method !== 'HEAD' ? payload.body : undefined,
    });
    const text = await resp.text();
    const headers: Record<string, string> = {};
    resp.headers.forEach((v, k) => {
      headers[k] = v;
    });
    return {
      status: resp.status,
      statusText: resp.statusText,
      durationMs: Math.round(performance.now() - start),
      sizeBytes: new Blob([text]).size,
      headers,
      body: text,
    };
  },

  aiStatus: (): { hasServerGeminiKey: boolean } => ({ hasServerGeminiKey: false }),

  aiTest: async (aiConfig: ByokAiConfig) => {
    const res = await callBrowserAi(aiConfig, 'Reply with one word: OK.', 'Ping connection test.');
    return { ok: true, provider: res.provider, model: res.model, message: `Connected to ${res.provider} (${res.model}).` };
  },

  aiAssist: async (payload: {
    prompt: string;
    action?: string;
    filePath?: string;
    fileContent?: string;
    language?: string;
    diagnosticsSummary?: string;
    aiConfig?: ByokAiConfig;
  }) => {
    const actions: Record<string, string> = {
      explain: 'Explain what this code does clearly and concisely.',
      refactor: 'Suggest a cleaner refactor with concrete code.',
      bugs: 'Find bugs, edge cases, or logic issues and show fixes.',
      tests: 'Write clean runnable unit tests for this code.',
      docs: 'Write concise technical documentation for this code.',
      sql: 'Write clean SQL for this request.',
    };
    const msg = [
      payload.action ? actions[payload.action] || '' : '',
      payload.prompt.trim(),
      payload.diagnosticsSummary ? `Reported errors:\n${payload.diagnosticsSummary}` : '',
      payload.fileContent && payload.filePath
        ? `Active file (${payload.filePath}):\n\`\`\`${payload.language || ''}\n${payload.fileContent.slice(0, 14000)}\n\`\`\``
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    return callBrowserAi(
      payload.aiConfig,
      'You are the integrated engineering assistant inside Glyder IDE. Give crisp, practical coding answers in Markdown.',
      msg,
    );
  },

  aiAutoFix: async (payload: {
    filePath: string;
    fileContent: string;
    language?: string;
    errorMessage: string;
    errorLine?: number;
    aiConfig?: ByokAiConfig;
  }) => {
    const res = await callBrowserAi(
      payload.aiConfig,
      'Return ONLY valid JSON with keys "summary" (short sentence) and "patchedCode" (complete fixed file content).',
      `Fix this error in ${payload.filePath}${payload.errorLine ? ` (line ${payload.errorLine})` : ''}:\n${payload.errorMessage}\n\nFile:\n\`\`\`${payload.language || ''}\n${payload.fileContent.slice(0, 16000)}\n\`\`\``,
    );
    const raw = res.text.trim();
    const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = (fence ? fence[1] : raw).trim();
    try {
      const parsed = JSON.parse(candidate) as { summary?: string; patchedCode?: string };
      if (parsed.patchedCode) {
        return {
          summary: parsed.summary || 'Proposed error fix.',
          patchedCode: parsed.patchedCode,
          model: res.model,
          provider: res.provider,
        };
      }
    } catch {
      // try code fence fallback
    }
    const code = raw.match(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/);
    if (code?.[1]) {
      return {
        summary: 'Proposed fix based on the reported error.',
        patchedCode: code[1].replace(/\n$/, ''),
        model: res.model,
        provider: res.provider,
      };
    }
    throw new Error('The AI provider did not return a valid patch. Try again or switch model.');
  },
};

function getStaticIdeUrl(): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://glyder.app';
  const base = import.meta.env.BASE_URL || '/';
  return `${origin}${base}?mode=ide`;
}

export function triggerStaticLauncherDownload(os: 'windows' | 'macos' | 'linux'): string {
  const ideUrl = getStaticIdeUrl();
  let filename = 'Glyder-IDE.bat';
  let content = `@echo off\r\ntitle Glyder IDE\r\nwhere msedge >nul 2>nul && (start "" msedge --app="${ideUrl}" & exit /b 0)\r\nwhere chrome >nul 2>nul && (start "" chrome --app="${ideUrl}" & exit /b 0)\r\nstart "" "${ideUrl}"\r\n`;
  let mime = 'application/octet-stream';

  if (os === 'macos') {
    filename = 'Glyder-IDE.command';
    content = `#!/usr/bin/env bash\nif [ -d "/Applications/Google Chrome.app" ]; then\n  open -na "Google Chrome" --args --app="${ideUrl}"\nelse\n  open "${ideUrl}"\nfi\n`;
    mime = 'text/plain';
  } else if (os === 'linux') {
    filename = 'glyder-ide.desktop';
    content = `[Desktop Entry]\nName=Glyder IDE\nExec=xdg-open "${ideUrl}"\nType=Application\nCategories=Development;IDE;\nTerminal=false\n`;
    mime = 'application/x-desktop';
  }

  triggerBlobDownload(new Blob([content], { type: mime }), filename);
  return filename;
}

export function triggerStaticDesktopBundleDownload(os: 'windows' | 'macos' | 'linux'): string {
  const ideUrl = getStaticIdeUrl();
  const filename = `glyder-ide-${os}.zip`;

  const pkg = {
    name: 'glyder-ide',
    productName: 'Glyder IDE',
    version: '1.0.0',
    description: 'Glyder IDE — Standalone Desktop Code Editor',
    main: 'electron-main.cjs',
    scripts: {
      start: 'electron .',
      'build:win': 'electron-builder --win nsis portable',
      'build:mac': 'electron-builder --mac dmg',
      'build:linux': 'electron-builder --linux AppImage deb',
    },
    devDependencies: {
      electron: '^33.0.0',
      'electron-builder': '^25.0.0',
    },
    build: {
      appId: 'dev.chord.glyder',
      productName: 'Glyder IDE',
      directories: { output: 'dist-desktop' },
      files: ['electron-main.cjs', 'package.json'],
      win: {
        target: [
          { target: 'nsis', arch: ['x64'] },
          { target: 'portable', arch: ['x64'] },
        ],
        artifactName: 'Glyder-${version}-${target}.${ext}',
      },
      mac: {
        target: [{ target: 'dmg' }],
        category: 'public.app-category.developer-tools',
        artifactName: 'Glyder-${version}.${ext}',
      },
      linux: {
        target: [{ target: 'AppImage' }, { target: 'deb' }],
        category: 'Development',
        artifactName: 'Glyder-${version}.${ext}',
      },
    },
  };

  const electronMain = `const { app, BrowserWindow, Menu, shell } = require('electron');
const IDE_URL = process.env.GLYDER_URL || ${JSON.stringify(ideUrl)};
function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 620,
    title: 'Glyder IDE', backgroundColor: '#0b1412',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadURL(IDE_URL);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Glyder', submenu: [{ role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
  ]));
}
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
`;

  const winBat = `@echo off\r\ntitle Glyder IDE\r\ncd /d "%~dp0"\r\nif exist "dist-desktop\\Glyder-1.0.0-portable.exe" (start "" "dist-desktop\\Glyder-1.0.0-portable.exe" & exit /b 0)\r\nif exist "node_modules\\.bin\\electron.cmd" (start "" "node_modules\\.bin\\electron.cmd" . & exit /b 0)\r\nwhere msedge >nul 2>nul && (start "" msedge --app="${ideUrl}" & exit /b 0)\r\nwhere chrome >nul 2>nul && (start "" chrome --app="${ideUrl}" & exit /b 0)\r\nstart "" "${ideUrl}"\r\n`;
  const winVbs = `Set WshShell = CreateObject("WScript.Shell")\r\nstrPath = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)\r\nWshShell.Run """" & strPath & "\\Glyder.bat""", 0, False\r\n`;
  const buildExeBat = `@echo off\r\ntitle Build Glyder Windows EXE\r\ncd /d "%~dp0"\r\ncall npm install\r\ncall npm run build:win\r\nif exist "dist-desktop" start "" "dist-desktop"\r\npause\r\n`;

  const macLaunch = `#!/usr/bin/env bash\ncd "$(dirname "$0")"\nif [ -x "./node_modules/.bin/electron" ]; then\n  ./node_modules/.bin/electron .\n  exit 0\nfi\nif [ -d "/Applications/Google Chrome.app" ]; then\n  open -na "Google Chrome" --args --app="${ideUrl}"\nelse\n  open "${ideUrl}"\nfi\n`;
  const macBuild = `#!/usr/bin/env bash\nset -e\ncd "$(dirname "$0")"\nnpm install\nnpm run build:mac\nopen dist-desktop\n`;

  const linuxLaunch = `#!/usr/bin/env bash\ncd "$(dirname "$0")"\nif [ -x "./node_modules/.bin/electron" ]; then\n  ./node_modules/.bin/electron .\n  exit 0\nfi\nif command -v google-chrome >/dev/null 2>&1; then\n  google-chrome --app="${ideUrl}" &\nelif command -v chromium >/dev/null 2>&1; then\n  chromium --app="${ideUrl}" &\nelse\n  xdg-open "${ideUrl}"\nfi\n`;
  const linuxBuild = `#!/usr/bin/env bash\nset -e\ncd "$(dirname "$0")"\nnpm install\nnpm run build:linux\nls -lh dist-desktop\n`;

  const readme = `Glyder IDE Desktop (${os})\r\n\r\nWindows:\r\n  1. Double-click Glyder.vbs (or Glyder.bat) to launch Glyder IDE directly in its own app window.\r\n  2. Run build-windows-exe.bat to build native Glyder-Setup.exe & Glyder-Portable.exe (requires Node.js 18+).\r\n\r\nmacOS:\r\n  1. Run ./launch-macos.command to open Glyder IDE as a standalone app window.\r\n  2. Run ./build-macos-dmg.command to build a native .dmg installer (requires Node.js 18+).\r\n\r\nLinux:\r\n  1. Run ./launch-linux.sh to open Glyder IDE as a standalone app window.\r\n  2. Run ./build-linux-appimage.sh to build .AppImage and .deb packages (requires Node.js 18+).\r\n`;

  const blob = buildZipBlob([
    { name: 'glyder-ide/package.json', data: JSON.stringify(pkg, null, 2) },
    { name: 'glyder-ide/electron-main.cjs', data: electronMain },
    { name: 'glyder-ide/Glyder.bat', data: winBat },
    { name: 'glyder-ide/Glyder.vbs', data: winVbs },
    { name: 'glyder-ide/build-windows-exe.bat', data: buildExeBat },
    { name: 'glyder-ide/launch-macos.command', data: macLaunch, executable: true },
    { name: 'glyder-ide/build-macos-dmg.command', data: macBuild, executable: true },
    { name: 'glyder-ide/launch-linux.sh', data: linuxLaunch, executable: true },
    { name: 'glyder-ide/build-linux-appimage.sh', data: linuxBuild, executable: true },
    { name: 'glyder-ide/README.txt', data: readme },
  ]);
  triggerBlobDownload(blob, filename);
  return filename;
}
