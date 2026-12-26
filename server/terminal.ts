import { spawn } from 'node:child_process';
import { resolveProjectDir } from './workspace.ts';

export interface CommandResult {
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  parsedErrors: Array<{ file: string; line: number; column: number; message: string }>;
}

const BLOCKED_PATTERNS = [
  /\brm\s+-rf\s+\/(\s|$)/i,
  /\bsudo\b/i,
  /\bmkfs\b/i,
  /\bdd\s+if=/i,
  /\bshutdown\b|\breboot\b/i,
  /:\(\)\s*\{/,
];

function extractErrorsFromOutput(text: string): Array<{ file: string; line: number; column: number; message: string }> {
  const errors: Array<{ file: string; line: number; column: number; message: string }> = [];
  const lines = text.split(/\r?\n/);

  for (const line of lines) {
    // JS/Node style: file.js:12:4 or /path/file.js:12
    const jsMatch = /([a-zA-Z0-9_./-]+\.(?:js|ts|jsx|tsx|mjs|py|cpp|c|java|go|rs)):(\d+)(?::(\d+))?/.exec(line);
    if (jsMatch && /error|fail|exception|traceback|undefined|expected|cannot/i.test(line)) {
      errors.push({
        file: jsMatch[1].replace(/^.*?\.chordcode-projects\/[^/]+\//, ''),
        line: Number(jsMatch[2]),
        column: Number(jsMatch[3] || 1),
        message: line.trim().slice(0, 220),
      });
      continue;
    }

    // Python style: File "main.py", line 12
    const pyMatch = /File "([^"]+)", line (\d+)/.exec(line);
    if (pyMatch) {
      errors.push({
        file: pyMatch[1].replace(/^.*?\.chordcode-projects\/[^/]+\//, ''),
        line: Number(pyMatch[2]),
        column: 1,
        message: line.trim().slice(0, 220),
      });
    }
  }

  return errors.slice(0, 40);
}

export async function runProjectCommand(projectId: string, command: string): Promise<CommandResult> {
  const trimmed = command.trim();
  if (!trimmed) {
    throw new Error('Command cannot be empty.');
  }
  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(trimmed)) {
      throw new Error('This command is blocked for workspace safety.');
    }
  }

  const cwd = resolveProjectDir(projectId);
  const start = Date.now();

  return await new Promise<CommandResult>((resolve) => {
    const child = spawn('/bin/bash', ['-lc', trimmed], {
      cwd,
      env: {
        ...process.env,
        GEMINI_API_KEY: '', // Never leak server secrets to project shell commands
        TERM: 'xterm-256color',
        FORCE_COLOR: '0',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    const MAX_BYTES = 200_000;

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_BYTES) stdout += chunk.toString('utf-8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_BYTES) stderr += chunk.toString('utf-8');
    });

    const timeout = setTimeout(() => {
      child.kill('SIGTERM');
      stderr += '\n[ChordCode] Command terminated after 20s timeout.\n';
    }, 20_000);

    child.on('close', (exitCode) => {
      clearTimeout(timeout);
      const durationMs = Date.now() - start;
      resolve({
        command: trimmed,
        stdout,
        stderr,
        exitCode,
        durationMs,
        parsedErrors: extractErrorsFromOutput(`${stderr}\n${stdout}`),
      });
    });

    child.on('error', (err) => {
      clearTimeout(timeout);
      resolve({
        command: trimmed,
        stdout,
        stderr: stderr || err.message,
        exitCode: 1,
        durationMs: Date.now() - start,
        parsedErrors: [],
      });
    });
  });
}
