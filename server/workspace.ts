import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const PROJECTS_ROOT = path.resolve(process.cwd(), '.chordcode-projects');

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

export function ensureProjectsRoot(): void {
  if (!fs.existsSync(PROJECTS_ROOT)) {
    fs.mkdirSync(PROJECTS_ROOT, { recursive: true });
  }
  const existing = fs.readdirSync(PROJECTS_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory());
  if (existing.length === 0) {
    seedDefaultProjects();
  }
}

export function sanitizeProjectId(rawId: string): string {
  const cleaned = rawId.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (!cleaned) {
    throw new Error('Invalid project identifier.');
  }
  return cleaned;
}

export function resolveProjectDir(projectId: string): string {
  const safeId = sanitizeProjectId(projectId);
  const resolved = path.resolve(PROJECTS_ROOT, safeId);
  if (!resolved.startsWith(PROJECTS_ROOT + path.sep)) {
    throw new Error('Access denied: invalid project path.');
  }
  return resolved;
}

export function resolveProjectPath(projectId: string, relPath: string): string {
  const projectDir = resolveProjectDir(projectId);
  const normalizedRel = relPath.replace(/^[/\\]+/, '');
  const resolved = path.resolve(projectDir, normalizedRel);
  if (resolved !== projectDir && !resolved.startsWith(projectDir + path.sep)) {
    throw new Error('Access denied: path escapes project workspace.');
  }
  return resolved;
}

function readMeta(projectDir: string, id: string): ProjectMeta {
  const metaPath = path.join(projectDir, '.chordcode', 'project.json');
  if (fs.existsSync(metaPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
      return {
        id,
        name: parsed.name || id,
        template: parsed.template || 'custom',
        description: parsed.description || '',
        createdAt: parsed.createdAt || new Date().toISOString(),
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        favorite: Boolean(parsed.favorite),
        notes: parsed.notes || '',
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        runtimeHint: parsed.runtimeHint || 'node',
      };
    } catch {
      // Fallback if metadata is malformed
    }
  }
  return {
    id,
    name: id,
    template: 'custom',
    description: 'Workspace project',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    favorite: false,
    notes: '',
    tasks: [],
    runtimeHint: 'node',
  };
}

export function writeMeta(projectId: string, meta: Partial<ProjectMeta>): ProjectMeta {
  const projectDir = resolveProjectDir(projectId);
  const ccDir = path.join(projectDir, '.chordcode');
  fs.mkdirSync(ccDir, { recursive: true });
  const current = readMeta(projectDir, sanitizeProjectId(projectId));
  const next: ProjectMeta = {
    ...current,
    ...meta,
    id: sanitizeProjectId(projectId),
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(ccDir, 'project.json'), JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

export function listProjects(): ProjectMeta[] {
  ensureProjectsRoot();
  const entries = fs.readdirSync(PROJECTS_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory());
  return entries
    .map((entry) => readMeta(path.join(PROJECTS_ROOT, entry.name), entry.name))
    .sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) || b.updatedAt.localeCompare(a.updatedAt));
}

const IGNORED_NAMES = new Set(['node_modules', '.git', 'dist', '__pycache__', '.DS_Store']);

export function getFileTree(projectId: string, relDir = ''): FileNode[] {
  const targetDir = relDir ? resolveProjectPath(projectId, relDir) : resolveProjectDir(projectId);
  if (!fs.existsSync(targetDir)) return [];
  const entries = fs.readdirSync(targetDir, { withFileTypes: true });
  const nodes: FileNode[] = [];

  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name)) continue;
    const entryRel = relDir ? `${relDir}/${entry.name}` : entry.name;
    const fullPath = path.join(targetDir, entry.name);
    if (entry.isDirectory()) {
      nodes.push({
        name: entry.name,
        path: entryRel,
        type: 'directory',
        children: getFileTree(projectId, entryRel),
      });
    } else if (entry.isFile()) {
      const stat = fs.statSync(fullPath);
      nodes.push({
        name: entry.name,
        path: entryRel,
        type: 'file',
        size: stat.size,
      });
    }
  }

  return nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
    if (a.name.startsWith('.') !== b.name.startsWith('.')) return a.name.startsWith('.') ? 1 : -1;
    return a.name.localeCompare(b.name);
  });
}

export function readFileContent(projectId: string, relPath: string): { content: string; size: number; path: string } {
  const fullPath = resolveProjectPath(projectId, relPath);
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
    throw new Error('File not found.');
  }
  const content = fs.readFileSync(fullPath, 'utf-8');
  return { content, size: Buffer.byteLength(content, 'utf-8'), path: relPath };
}

export function writeFileContent(projectId: string, relPath: string, content: string): void {
  const fullPath = resolveProjectPath(projectId, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf-8');
}

export function createEntry(projectId: string, relPath: string, type: 'file' | 'directory'): void {
  const fullPath = resolveProjectPath(projectId, relPath);
  if (fs.existsSync(fullPath)) {
    throw new Error('An entry already exists at that path.');
  }
  if (type === 'directory') {
    fs.mkdirSync(fullPath, { recursive: true });
  } else {
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, '', 'utf-8');
  }
}

export function renameEntry(projectId: string, oldRelPath: string, newRelPath: string): void {
  const oldFull = resolveProjectPath(projectId, oldRelPath);
  const newFull = resolveProjectPath(projectId, newRelPath);
  if (!fs.existsSync(oldFull)) {
    throw new Error('Source path not found.');
  }
  if (fs.existsSync(newFull)) {
    throw new Error('Destination path already exists.');
  }
  fs.mkdirSync(path.dirname(newFull), { recursive: true });
  fs.renameSync(oldFull, newFull);
}

export function deleteEntry(projectId: string, relPath: string): void {
  const projectDir = resolveProjectDir(projectId);
  const fullPath = resolveProjectPath(projectId, relPath);
  if (fullPath === projectDir) {
    throw new Error('Cannot delete the project root directory.');
  }
  if (!fs.existsSync(fullPath)) {
    throw new Error('Path not found.');
  }
  fs.rmSync(fullPath, { recursive: true, force: true });
}

export interface SearchMatch {
  path: string;
  line: number;
  column: number;
  preview: string;
}

export function searchInProject(projectId: string, query: string, useRegex = false, caseSensitive = false): SearchMatch[] {
  if (!query.trim()) return [];
  const projectDir = resolveProjectDir(projectId);
  const results: SearchMatch[] = [];
  let matcher: RegExp;

  try {
    const flags = caseSensitive ? 'g' : 'gi';
    matcher = useRegex ? new RegExp(query, flags) : new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
  } catch {
    throw new Error('Invalid search regular expression.');
  }

  function walk(dir: string, relPrefix: string): void {
    if (results.length >= 250) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (results.length >= 250) return;
      if (IGNORED_NAMES.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(fullPath, rel);
      } else if (entry.isFile()) {
        const stat = fs.statSync(fullPath);
        if (stat.size > 512 * 1024) continue;
        if (/\.(db|sqlite|png|jpg|jpeg|gif|ico|woff|woff2|pdf|zip)$/i.test(entry.name)) continue;
        try {
          const text = fs.readFileSync(fullPath, 'utf-8');
          const lines = text.split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            matcher.lastIndex = 0;
            const match = matcher.exec(lines[i]);
            if (match) {
              results.push({
                path: rel,
                line: i + 1,
                column: match.index + 1,
                preview: lines[i].trim().slice(0, 180),
              });
              if (results.length >= 250) return;
            }
          }
        } catch {
          // Skip unreadable binary files
        }
      }
    }
  }

  walk(projectDir, '');
  return results;
}

export interface DependencyItem {
  name: string;
  version: string;
  section: string;
  ecosystem: string;
  children?: string[];
}

export interface DependencyReport {
  ecosystem: string;
  manifestFile: string | null;
  dependencies: DependencyItem[];
  runtimeRequired: string;
}

export function inspectDependencies(projectId: string): DependencyReport {
  const projectDir = resolveProjectDir(projectId);
  const pkgPath = path.join(projectDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
      const deps: DependencyItem[] = [];
      for (const [name, version] of Object.entries(pkg.dependencies || {})) {
        deps.push({ name, version: String(version), section: 'dependencies', ecosystem: 'npm' });
      }
      for (const [name, version] of Object.entries(pkg.devDependencies || {})) {
        deps.push({ name, version: String(version), section: 'devDependencies', ecosystem: 'npm' });
      }
      return { ecosystem: 'JavaScript / Node.js', manifestFile: 'package.json', dependencies: deps, runtimeRequired: 'node' };
    } catch {
      // fall through
    }
  }

  const reqPath = path.join(projectDir, 'requirements.txt');
  if (fs.existsSync(reqPath)) {
    const lines = fs.readFileSync(reqPath, 'utf-8').split(/\r?\n/);
    const deps: DependencyItem[] = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split(/(==|>=|<=|~=|!=|>|<)/);
      const name = parts[0].trim();
      const version = parts.slice(1).join('').trim() || '*';
      deps.push({ name, version, section: 'requirements', ecosystem: 'pip' });
    }
    return { ecosystem: 'Python', manifestFile: 'requirements.txt', dependencies: deps, runtimeRequired: 'python3' };
  }

  const pomPath = path.join(projectDir, 'pom.xml');
  if (fs.existsSync(pomPath)) {
    const xml = fs.readFileSync(pomPath, 'utf-8');
    const deps: DependencyItem[] = [];
    const blockRegex = /<dependency>([\s\S]*?)<\/dependency>/g;
    let m: RegExpExecArray | null;
    while ((m = blockRegex.exec(xml)) !== null) {
      const block = m[1];
      const groupId = /<groupId>(.*?)<\/groupId>/.exec(block)?.[1]?.trim() || '';
      const artifactId = /<artifactId>(.*?)<\/artifactId>/.exec(block)?.[1]?.trim() || '';
      const version = /<version>(.*?)<\/version>/.exec(block)?.[1]?.trim() || 'managed';
      if (artifactId) {
        deps.push({ name: groupId ? `${groupId}:${artifactId}` : artifactId, version, section: 'maven', ecosystem: 'maven' });
      }
    }
    return { ecosystem: 'Java (Maven)', manifestFile: 'pom.xml', dependencies: deps, runtimeRequired: 'java' };
  }

  const cargoPath = path.join(projectDir, 'Cargo.toml');
  if (fs.existsSync(cargoPath)) {
    const toml = fs.readFileSync(cargoPath, 'utf-8');
    const deps: DependencyItem[] = [];
    let inDeps = false;
    for (const raw of toml.split(/\r?\n/)) {
      const line = raw.trim();
      if (line === '[dependencies]') {
        inDeps = true;
        continue;
      }
      if (line.startsWith('[')) {
        inDeps = false;
        continue;
      }
      if (inDeps && line.includes('=')) {
        const [k, v] = line.split('=');
        deps.push({ name: k.trim(), version: v.trim().replace(/['"]/g, ''), section: 'dependencies', ecosystem: 'cargo' });
      }
    }
    return { ecosystem: 'Rust (Cargo)', manifestFile: 'Cargo.toml', dependencies: deps, runtimeRequired: 'rustc' };
  }

  return { ecosystem: 'Standalone', manifestFile: null, dependencies: [], runtimeRequired: 'node' };
}

function initGitRepo(projectDir: string, message: string): void {
  try {
    execFileSync('git', ['init'], { cwd: projectDir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'dev@chordcode.local'], { cwd: projectDir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', 'ChordCode Developer'], { cwd: projectDir, stdio: 'ignore' });
    execFileSync('git', ['add', '-A'], { cwd: projectDir, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', message], { cwd: projectDir, stdio: 'ignore' });
  } catch {
    // Git initialization is optional if git is unavailable
  }
}

export function createProjectFromTemplate(input: {
  name: string;
  template: string;
  description?: string;
}): ProjectMeta {
  ensureProjectsRoot();
  const id = sanitizeProjectId(input.name);
  const projectDir = resolveProjectDir(id);
  if (fs.existsSync(projectDir)) {
    throw new Error(`Project "${id}" already exists.`);
  }
  fs.mkdirSync(projectDir, { recursive: true });

  let runtimeHint = 'node';
  const files: Record<string, string> = {};

  switch (input.template) {
    case 'python':
      runtimeHint = 'python3';
      files['main.py'] = `from processor import summarize_metrics\n\nif __name__ == "__main__":\n    samples = [12.4, 18.9, 15.2, 22.1, 19.6]\n    report = summarize_metrics(samples)\n    print("ChordCode Python Report:", report)\n`;
      files['processor.py'] = `def summarize_metrics(values):\n    if not values:\n        return {"count": 0, "mean": 0, "min": 0, "max": 0}\n    return {\n        "count": len(values),\n        "mean": round(sum(values) / len(values), 2),\n        "min": min(values),\n        "max": max(values),\n    }\n`;
      files['test_processor.py'] = `import unittest\nfrom processor import summarize_metrics\n\nclass TestProcessor(unittest.TestCase):\n    def test_summary(self):\n        res = summarize_metrics([10, 20, 30])\n        self.assertEqual(res["mean"], 20.0)\n        self.assertEqual(res["count"], 3)\n\n    def test_empty(self):\n        res = summarize_metrics([])\n        self.assertEqual(res["count"], 0)\n\nif __name__ == "__main__":\n    unittest.main()\n`;
      files['requirements.txt'] = `# Add Python packages below\nrequests>=2.31.0\npytest>=8.0.0\n`;
      files['README.md'] = `# ${input.name}\n\nPython starter project created inside ChordCode.\n\n## Run\n\`\`\`bash\npython3 main.py\n\`\`\`\n\n## Test\n\`\`\`bash\npython3 -m unittest test_processor.py\n\`\`\`\n`;
      break;

    case 'cpp':
      runtimeHint = 'g++';
      files['main.cpp'] = `#include <iostream>\n#include <vector>\n#include <numeric>\n\nint main() {\n    std::vector<int> values = {14, 28, 35, 42, 56};\n    double sum = std::accumulate(values.begin(), values.end(), 0.0);\n    std::cout << "ChordCode C++ Workspace" << std::endl;\n    std::cout << "Count: " << values.size() << " | Mean: " << (sum / values.size()) << std::endl;\n    return 0;\n}\n`;
      files['README.md'] = `# ${input.name}\n\nC++ project created inside ChordCode.\n\n## Build & Run\n\`\`\`bash\ng++ main.cpp -o app && ./app\n\`\`\`\n`;
      break;

    case 'java':
      runtimeHint = 'java';
      files['src/Main.java'] = `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from ChordCode Java Workspace!");\n    }\n}\n`;
      files['pom.xml'] = `<project xmlns="http://maven.apache.org/POM/4.0.0">\n  <modelVersion>4.0.0</modelVersion>\n  <groupId>dev.chordcode</groupId>\n  <artifactId>${id}</artifactId>\n  <version>1.0.0</version>\n  <dependencies>\n    <dependency>\n      <groupId>org.junit.jupiter</groupId>\n      <artifactId>junit-jupiter</artifactId>\n      <version>5.10.2</version>\n    </dependency>\n  </dependencies>\n</project>\n`;
      files['README.md'] = `# ${input.name}\n\nJava Maven starter project created inside ChordCode.\n`;
      break;

    case 'node':
      runtimeHint = 'node';
      files['package.json'] = JSON.stringify(
        {
          name: id,
          version: '1.0.0',
          type: 'module',
          scripts: {
            start: 'node index.js',
            test: 'node --test',
          },
          dependencies: {
            express: '^4.21.2',
          },
          devDependencies: {},
        },
        null,
        2,
      );
      files['index.js'] = `export function formatGreeting(name) {\n  return \`Welcome to \${name} on ChordCode.\`;\n}\n\nconsole.log(formatGreeting(${JSON.stringify(input.name)}));\n`;
      files['index.test.js'] = `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { formatGreeting } from './index.js';\n\ntest('formats greeting properly', () => {\n  assert.match(formatGreeting('Chord'), /Welcome to Chord/);\n});\n`;
      files['README.md'] = `# ${input.name}\n\nNode.js workspace created inside ChordCode.\n\n## Run\n\`\`\`bash\nnode index.js\n\`\`\`\n\n## Test\n\`\`\`bash\nnode --test\n\`\`\`\n`;
      break;

    default:
      runtimeHint = 'node';
      files['package.json'] = JSON.stringify(
        {
          name: id,
          version: '1.0.0',
          type: 'module',
          scripts: {
            test: 'node --test tests/app.test.js',
          },
          dependencies: {
            'lucide-react': '^0.546.0',
          },
          devDependencies: {
            vite: '^8.3.0',
          },
        },
        null,
        2,
      );
      files['index.html'] = `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title>${input.name}</title>\n  <link rel="stylesheet" href="styles.css" />\n</head>\n<body>\n  <main class="card">\n    <h1>${input.name}</h1>\n    <p>Built inside ChordCode live workspace.</p>\n    <button id="btn">Increment Counter: <span id="count">0</span></button>\n  </main>\n  <script src="app.js"></script>\n</body>\n</html>\n`;
      files['styles.css'] = `body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  background: #0f172a;\n  color: #f8fafc;\n}\n.card {\n  padding: 2rem;\n  border-radius: 12px;\n  border: 1px solid #334155;\n  background: #1e293b;\n  text-align: center;\n}\nbutton {\n  margin-top: 1rem;\n  padding: 0.65rem 1.25rem;\n  border: none;\n  border-radius: 8px;\n  background: #3b82f6;\n  color: #fff;\n  font-weight: 600;\n  cursor: pointer;\n}\n`;
      files['app.js'] = `let count = 0;\nconst btn = document.getElementById('btn');\nconst span = document.getElementById('count');\nif (btn && span) {\n  btn.addEventListener('click', () => {\n    count += 1;\n    span.textContent = String(count);\n    console.log('Counter updated to', count);\n  });\n}\nconsole.info('${input.name} initialized successfully.');\n`;
      files['tests/app.test.js'] = `import assert from 'node:assert/strict';\nimport test from 'node:test';\n\ntest('basic sanity check', () => {\n  assert.equal(2 + 2, 4);\n});\n`;
      files['README.md'] = `# ${input.name}\n\nWeb application starter created in ChordCode.\n`;
      break;
  }

  for (const [rel, content] of Object.entries(files)) {
    writeFileContent(id, rel, content);
  }

  const meta = writeMeta(id, {
    name: input.name,
    template: input.template,
    description: input.description || `${input.template} project`,
    runtimeHint,
    createdAt: new Date().toISOString(),
    notes: `# ${input.name} Notes\n\nCapture architecture decisions, debugging discoveries, and snippets here.\n`,
    tasks: [
      { id: 't1', title: 'Review starter files and dependencies', done: true },
      { id: 't2', title: 'Run project tests in Testing Lab', done: false },
    ],
  });

  initGitRepo(projectDir, 'Initial commit from ChordCode');
  return meta;
}

function seedDefaultProjects(): void {
  const webId = 'chord-web-starter';
  const webDir = resolveProjectDir(webId);
  fs.mkdirSync(webDir, { recursive: true });

  const webFiles: Record<string, string> = {
    'package.json': JSON.stringify(
      {
        name: 'chord-web-starter',
        version: '1.0.0',
        type: 'module',
        description: 'Interactive web dashboard & service starter for ChordCode',
        scripts: {
          test: 'node --test tests/utils.test.js',
          start: 'node src/utils.js',
        },
        dependencies: {
          express: '^4.21.2',
          dotenv: '^17.2.3',
        },
        devDependencies: {
          typescript: '^5.7.0',
          vite: '^8.3.0',
        },
      },
      null,
      2,
    ),
    'index.html': `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Chord Release Board</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div class="shell">
    <header class="topbar">
      <div>
        <h1>Chord Release Board</h1>
        <p class="subtitle">Live browser preview wired directly to ChordCode DevTools &amp; Console</p>
      </div>
      <button id="add-btn" class="primary">Add Release Note</button>
    </header>

    <section class="metrics">
      <div class="metric">
        <span class="label">Active Builds</span>
        <strong id="metric-builds">3</strong>
      </div>
      <div class="metric">
        <span class="label">Tests Passing</span>
        <strong id="metric-tests">98.4%</strong>
      </div>
      <div class="metric">
        <span class="label">Open Issues</span>
        <strong id="metric-issues">2</strong>
      </div>
    </section>

    <section class="board">
      <h2>Recent Activity</h2>
      <ul id="feed"></ul>
    </section>

    <footer class="actions">
      <button id="log-info" class="ghost">Log Info Event</button>
      <button id="trigger-err" class="danger">Test Source Error Jump</button>
    </footer>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
    'styles.css': `* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #0d1117;
  color: #e6edf3;
  padding: 28px;
}
.shell { max-width: 760px; margin: 0 auto; }
.topbar {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  padding-bottom: 20px;
  border-bottom: 1px solid #21262d;
}
h1 { margin: 0 0 6px; font-size: 22px; letter-spacing: -0.02em; }
.subtitle { margin: 0; color: #8b949e; font-size: 13px; }
h2 { font-size: 14px; font-weight: 600; color: #c9d1d9; margin: 24px 0 12px; }
.metrics {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin-top: 20px;
}
.metric {
  background: #161b22;
  border: 1px solid #21262d;
  border-radius: 8px;
  padding: 14px 16px;
}
.metric .label { display: block; font-size: 12px; color: #8b949e; margin-bottom: 6px; }
.metric strong { font-size: 22px; font-variant-numeric: tabular-nums; }
ul { list-style: none; padding: 0; margin: 0; border: 1px solid #21262d; border-radius: 8px; overflow: hidden; }
li {
  display: flex;
  justify-content: space-between;
  padding: 12px 16px;
  background: #161b22;
  border-bottom: 1px solid #21262d;
  font-size: 13px;
}
li:last-child { border-bottom: none; }
li span.time { color: #8b949e; font-variant-numeric: tabular-nums; }
.actions { display: flex; gap: 10px; margin-top: 20px; flex-wrap: wrap; }
button {
  border-radius: 6px;
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid transparent;
}
button.primary { background: #2563eb; color: #fff; }
button.primary:hover { background: #1d4ed8; }
button.ghost { background: #161b22; border-color: #30363d; color: #c9d1d9; }
button.danger { background: rgba(220, 38, 38, 0.14); border-color: rgba(220, 38, 38, 0.4); color: #fca5a5; }`,
    'app.js': `const entries = [
  { title: 'Compiled desktop workspace bundle', time: '2m ago' },
  { title: 'Verified SQLite migration schema', time: '14m ago' },
  { title: 'Published API collection v1.2', time: '1h ago' },
];

const feed = document.getElementById('feed');
const buildsEl = document.getElementById('metric-builds');

function renderFeed() {
  if (!feed) return;
  feed.innerHTML = '';
  for (const entry of entries) {
    const li = document.createElement('li');
    const title = document.createElement('span');
    title.textContent = entry.title;
    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = entry.time;
    li.append(title, time);
    feed.appendChild(li);
  }
}

document.getElementById('add-btn')?.addEventListener('click', () => {
  const num = entries.length + 1;
  entries.unshift({ title: \`Release checkpoint #\${num} staged\`, time: 'just now' });
  if (buildsEl) buildsEl.textContent = String(num);
  renderFeed();
  console.log('Added release checkpoint #' + num);
});

document.getElementById('log-info')?.addEventListener('click', () => {
  console.info('Health check OK: workspace preview synced.');
});

document.getElementById('trigger-err')?.addEventListener('click', () => {
  console.error('TypeError: Cannot read properties of null at app.js:38:5');
});

renderFeed();
console.info('Chord Release Board booted successfully.');`,
    'src/utils.js': `export function calculateVelocity(completedPoints, sprints = 1) {
  if (sprints <= 0) {
    throw new RangeError('Sprints must be greater than zero.');
  }
  return Number((completedPoints / sprints).toFixed(2));
}

export function formatReleaseTag(major, minor, patch) {
  return \`v\${major}.\${minor}.\${patch}\`;
}

if (import.meta.url === \`file://\${process.argv[1]}\`) {
  console.log('Sample velocity:', calculateVelocity(84, 4));
  console.log('Next release tag:', formatReleaseTag(1, 4, 2));
}`,
    'tests/utils.test.js': `import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateVelocity, formatReleaseTag } from '../src/utils.js';

test('calculates sprint velocity accurately', () => {
  assert.equal(calculateVelocity(60, 3), 20);
  assert.equal(calculateVelocity(50, 4), 12.5);
});

test('formats semantic release tag', () => {
  assert.equal(formatReleaseTag(2, 1, 0), 'v2.1.0');
});

test('throws on non-positive sprint count', () => {
  assert.throws(() => calculateVelocity(10, 0), RangeError);
});`,
    'schema.sql': `-- ChordCode SQLite Workspace Schema Reference
SELECT p.name, count(t.id) AS total_tasks
FROM projects p
LEFT JOIN tasks t ON t.project_id = p.id
GROUP BY p.id;`,
    'README.md': `# Chord Web Starter

Welcome to **ChordCode** — your entire development world in one workspace.

## What to try first
1. Open \`app.js\` or \`styles.css\` and watch the **Live Browser** on the right update automatically.
2. Click **Test Source Error Jump** in the preview, then click the logged error in **Browser Console** to jump straight to \`app.js:38\`.
3. Open **Terminal** below and run \`node --test tests/utils.test.js\` or click the **Run** button in the top bar.
4. Explore **Database Studio**, **API Studio**, **Source Control**, **Runtime Manager**, **Dependencies**, **Architecture Studio**, and **AI Assistant**.`,
    '.chordcode/architecture.json': JSON.stringify(
      {
        title: 'ChordCode Web System',
        nodes: [
          { id: 'n1', label: 'Browser Preview', kind: 'client', x: 60, y: 120 },
          { id: 'n2', label: 'API Gateway', kind: 'service', x: 300, y: 120 },
          { id: 'n3', label: 'SQLite Store', kind: 'database', x: 560, y: 60 },
          { id: 'n4', label: 'Gemini Assistant', kind: 'ai', x: 560, y: 200 },
        ],
        edges: [
          { id: 'e1', from: 'n1', to: 'n2', label: 'REST / JSON' },
          { id: 'e2', from: 'n2', to: 'n3', label: 'SQL Queries' },
          { id: 'e3', from: 'n2', to: 'n4', label: 'Server Prompt' },
        ],
      },
      null,
      2,
    ),
  };

  for (const [rel, content] of Object.entries(webFiles)) {
    writeFileContent(webId, rel, content);
  }

  writeMeta(webId, {
    name: 'Chord Web Starter',
    template: 'web',
    description: 'Live web dashboard with Node unit tests, SQLite schema, and architecture blueprint.',
    runtimeHint: 'node',
    favorite: true,
    notes: `# Engineering Notebook\n\n## Architecture Decisions\n- Keep all secrets and AI calls server-side behind Express endpoints.\n- Use \`node:sqlite\` for zero-config local database querying.\n\n## Useful Commands\n- \`node --test tests/utils.test.js\`\n- \`git status && git log -n 5 --oneline\`\n`,
    tasks: [
      { id: 't1', title: 'Customize Release Board layout in styles.css', done: false },
      { id: 't2', title: 'Verify all unit tests pass in Testing Lab', done: true },
      { id: 't3', title: 'Document API contracts in API Studio', done: false },
    ],
  });
  initGitRepo(webDir, 'Initial commit: Chord Web Starter');

  // Make one subtle unstaged edit so Git Diff & Source Control work right out of the box!
  const updatedReadme = webFiles['README.md'] + '\n\n> Tip: Open Source Control to inspect and commit this working tree change.\n';
  writeFileContent(webId, 'README.md', updatedReadme);

  // Seed second project: Python Data & Test Kit
  createProjectFromTemplate({
    name: 'Python API Kit',
    template: 'python',
    description: 'Python metrics processor with unittest suite and requirements manifest.',
  });
}
