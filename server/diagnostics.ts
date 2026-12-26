import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { resolveProjectDir, resolveProjectPath } from './workspace.ts';

const execFileAsync = promisify(execFile);

export interface StaticDiagnostic {
  file: string;
  line: number;
  column: number;
  severity: 'error' | 'warning';
  message: string;
}

function lineColFromOffset(text: string, offset: number): { line: number; column: number } {
  const slice = text.slice(0, Math.max(0, offset));
  const lines = slice.split(/\r?\n/);
  return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

function checkJson(relPath: string, content: string): StaticDiagnostic[] {
  try {
    JSON.parse(content);
    return [];
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON syntax';
    const posMatch = msg.match(/position\s+(\d+)/i);
    const lc = posMatch ? lineColFromOffset(content, Number(posMatch[1])) : { line: 1, column: 1 };
    return [{ file: relPath, line: lc.line, column: lc.column, severity: 'error', message: msg }];
  }
}

function checkHtml(relPath: string, content: string): StaticDiagnostic[] {
  const issues: StaticDiagnostic[] = [];
  const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  const stack: Array<{ tag: string; line: number }> = [];
  const ids = new Map<string, number>();

  const lines = content.split(/\r?\n/);
  lines.forEach((lineText, idx) => {
    const lineNo = idx + 1;
    // Duplicate id check
    const idRe = /\bid=["']([^"']+)["']/gi;
    let idm: RegExpExecArray | null;
    while ((idm = idRe.exec(lineText))) {
      const id = idm[1];
      if (ids.has(id)) {
        issues.push({
          file: relPath,
          line: lineNo,
          column: idm.index + 1,
          severity: 'warning',
          message: `Duplicate HTML id="${id}" (already declared on line ${ids.get(id)}).`,
        });
      } else {
        ids.set(id, lineNo);
      }
    }

    // Track basic open/close tags
    const cleaned = lineText.replace(/<!--[\s\S]*?-->/g, '');
    const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^>]*)?\/?>/g;
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(cleaned))) {
      const full = m[0];
      const tag = m[1].toLowerCase();
      if (voidTags.has(tag) || full.endsWith('/>') || tag === 'script' || tag === 'style') continue;
      if (full.startsWith('</')) {
        const last = stack.pop();
        if (!last) {
          issues.push({
            file: relPath,
            line: lineNo,
            column: m.index + 1,
            severity: 'error',
            message: `Unexpected closing tag </${tag}>.`,
          });
        } else if (last.tag !== tag) {
          issues.push({
            file: relPath,
            line: lineNo,
            column: m.index + 1,
            severity: 'error',
            message: `Mismatched closing tag </${tag}> (expected </${last.tag}> opened on line ${last.line}).`,
          });
        }
      } else {
        stack.push({ tag, line: lineNo });
      }
    }
  });

  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    issues.push({
      file: relPath,
      line: unclosed.line,
      column: 1,
      severity: 'error',
      message: `Unclosed <${unclosed.tag}> tag.`,
    });
  }
  return issues;
}

export async function checkFileDiagnostics(projectId: string, relPath: string): Promise<StaticDiagnostic[]> {
  const projectDir = resolveProjectDir(projectId);
  const absPath = resolveProjectPath(projectId, relPath);
  if (!fs.existsSync(absPath) || fs.statSync(absPath).isDirectory()) {
    throw new Error(`File not found: ${relPath}`);
  }

  const ext = path.extname(relPath).toLowerCase();
  const content = fs.readFileSync(absPath, 'utf-8');

  if (ext === '.json') return checkJson(relPath, content);
  if (ext === '.html' || ext === '.htm') return checkHtml(relPath, content);

  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') {
    try {
      await execFileAsync('node', ['--check', absPath], { cwd: projectDir, timeout: 10000 });
      return [];
    } catch (err) {
      const stderr = String((err as { stderr?: string }).stderr || '');
      const lineMatch = stderr.match(/:(\d+)\b/);
      const msgLines = stderr
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('at ') && !l.startsWith('Node.js'));
      const errorMsg = msgLines.find((l) => /Error:|Unexpected|Invalid/.test(l)) || msgLines[0] || 'JavaScript syntax error';
      return [
        {
          file: relPath,
          line: lineMatch ? Number(lineMatch[1]) : 1,
          column: 1,
          severity: 'error',
          message: errorMsg,
        },
      ];
    }
  }

  if (ext === '.py') {
    try {
      await execFileAsync('python3', ['-m', 'py_compile', absPath], { cwd: projectDir, timeout: 10000 });
      return [];
    } catch (err) {
      const stderr = String((err as { stderr?: string }).stderr || '');
      const lineMatch = stderr.match(/line\s+(\d+)/i);
      const msgLines = stderr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const errorMsg = msgLines[msgLines.length - 1] || 'Python syntax error';
      return [
        {
          file: relPath,
          line: lineMatch ? Number(lineMatch[1]) : 1,
          column: 1,
          severity: 'error',
          message: errorMsg,
        },
      ];
    }
  }

  if (ext === '.c' || ext === '.cpp' || ext === '.cc') {
    const compiler = ext === '.c' ? 'gcc' : 'g++';
    try {
      await execFileAsync(compiler, ['-fsyntax-only', absPath], { cwd: projectDir, timeout: 12000 });
      return [];
    } catch (err) {
      const stderr = String((err as { stderr?: string }).stderr || '');
      const issues: StaticDiagnostic[] = [];
      for (const rawLine of stderr.split(/\r?\n/)) {
        const m = rawLine.match(/:(\d+):(\d+):\s*(error|warning):\s*(.+)$/);
        if (m) {
          issues.push({
            file: relPath,
            line: Number(m[1]),
            column: Number(m[2]),
            severity: m[3] === 'warning' ? 'warning' : 'error',
            message: m[4].trim(),
          });
        }
      }
      return issues;
    }
  }

  return [];
}
