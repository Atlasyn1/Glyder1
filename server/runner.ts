import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runProjectCommand } from './terminal.ts';
import { executeSql } from './database.ts';
import { readFileContent } from './workspace.ts';

const execFileAsync = promisify(execFile);

export interface RunFileResult {
  language: string;
  command: string;
  installed: boolean;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  installHint?: {
    windows: string;
    macos: string;
    linux: string;
  };
  parsedErrors: Array<{ file: string; line: number; column: number; message: string }>;
  openPreview?: boolean;
}

const INSTALL_HINTS: Record<string, { windows: string; macos: string; linux: string }> = {
  node: { windows: 'winget install OpenJS.NodeJS.LTS', macos: 'brew install node', linux: 'sudo apt install -y nodejs npm' },
  python3: { windows: 'winget install Python.Python.3.12', macos: 'brew install python', linux: 'sudo apt install -y python3 python3-pip' },
  gcc: { windows: 'winget install MSYS2.MSYS2', macos: 'xcode-select --install', linux: 'sudo apt install -y build-essential' },
  'g++': { windows: 'winget install MSYS2.MSYS2', macos: 'xcode-select --install', linux: 'sudo apt install -y build-essential' },
  java: { windows: 'winget install EclipseAdoptium.Temurin.21.JDK', macos: 'brew install --cask temurin', linux: 'sudo apt install -y openjdk-21-jdk' },
  go: { windows: 'winget install GoLang.Go', macos: 'brew install go', linux: 'sudo apt install -y golang-go' },
  rustc: { windows: 'winget install Rustlang.Rustup', macos: 'curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh', linux: 'curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh' },
  php: { windows: 'winget install PHP.PHP.8.3', macos: 'brew install php', linux: 'sudo apt install -y php-cli' },
  ruby: { windows: 'winget install RubyInstallerTeam.RubyWithDevKit', macos: 'brew install ruby', linux: 'sudo apt install -y ruby-full' },
  dotnet: { windows: 'winget install Microsoft.DotNet.SDK.8', macos: 'brew install --cask dotnet-sdk', linux: 'sudo apt install -y dotnet-sdk-8.0' },
};

async function hasBinary(bin: string): Promise<boolean> {
  try {
    await execFileAsync('which', [bin], { timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}

function shellQuote(filePath: string): string {
  return `'${filePath.replace(/'/g, "'\\''")}'`;
}

export async function runProjectFile(projectId: string, filePath: string): Promise<RunFileResult> {
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  const qFile = shellQuote(filePath);

  if (ext === 'html' || ext === 'htm') {
    return {
      language: 'html',
      command: `preview ${filePath}`,
      installed: true,
      stdout: `Opened ${filePath} in the Glyder Live Browser Preview panel.`,
      stderr: '',
      exitCode: 0,
      durationMs: 1,
      openPreview: true,
      parsedErrors: [],
    };
  }

  if (ext === 'json') {
    const start = Date.now();
    try {
      const { content } = readFileContent(projectId, filePath);
      const parsed = JSON.parse(content);
      const keys = typeof parsed === 'object' && parsed !== null ? Object.keys(parsed).length : 0;
      return {
        language: 'json',
        command: `validate-json ${filePath}`,
        installed: true,
        stdout: `Valid JSON (${keys} top-level ${Array.isArray(parsed) ? 'items' : 'keys'}).`,
        stderr: '',
        exitCode: 0,
        durationMs: Date.now() - start,
        parsedErrors: [],
      };
    } catch (err) {
      return {
        language: 'json',
        command: `validate-json ${filePath}`,
        installed: true,
        stdout: '',
        stderr: err instanceof Error ? err.message : 'Invalid JSON syntax.',
        exitCode: 1,
        durationMs: Date.now() - start,
        parsedErrors: [
          { file: filePath, line: 1, column: 1, message: err instanceof Error ? err.message : 'Invalid JSON' },
        ],
      };
    }
  }

  if (ext === 'sql') {
    const start = Date.now();
    try {
      const { content } = readFileContent(projectId, filePath);
      const res = executeSql(projectId, content, false);
      if (res.warning) {
        return {
          language: 'sql',
          command: `sqlite ${filePath}`,
          installed: true,
          stdout: '',
          stderr: res.warning,
          exitCode: 1,
          durationMs: Date.now() - start,
          parsedErrors: [],
        };
      }
      return {
        language: 'sql',
        command: `sqlite ${filePath}`,
        installed: true,
        stdout: JSON.stringify(res.rows, null, 2),
        stderr: '',
        exitCode: 0,
        durationMs: res.durationMs,
        parsedErrors: [],
      };
    } catch (err) {
      return {
        language: 'sql',
        command: `sqlite ${filePath}`,
        installed: true,
        stdout: '',
        stderr: err instanceof Error ? err.message : 'SQL execution failed.',
        exitCode: 1,
        durationMs: Date.now() - start,
        parsedErrors: [{ file: filePath, line: 1, column: 1, message: err instanceof Error ? err.message : 'SQL error' }],
      };
    }
  }

  const runners: Record<string, { lang: string; bin: string; cmd: string }> = {
    js: { lang: 'JavaScript', bin: 'node', cmd: filePath.endsWith('.test.js') ? `node --test ${qFile}` : `node ${qFile}` },
    mjs: { lang: 'JavaScript', bin: 'node', cmd: `node ${qFile}` },
    cjs: { lang: 'JavaScript', bin: 'node', cmd: `node ${qFile}` },
    ts: { lang: 'TypeScript', bin: 'node', cmd: `node --experimental-strip-types ${qFile}` },
    py: { lang: 'Python', bin: 'python3', cmd: filePath.includes('test_') ? `python3 -m unittest ${qFile}` : `python3 ${qFile}` },
    c: { lang: 'C', bin: 'gcc', cmd: `mkdir -p .chordcode && gcc ${qFile} -o .chordcode/c_out && ./.chordcode/c_out` },
    cpp: { lang: 'C++', bin: 'g++', cmd: `mkdir -p .chordcode && g++ -std=c++17 ${qFile} -o .chordcode/cpp_out && ./.chordcode/cpp_out` },
    cc: { lang: 'C++', bin: 'g++', cmd: `mkdir -p .chordcode && g++ -std=c++17 ${qFile} -o .chordcode/cpp_out && ./.chordcode/cpp_out` },
    java: { lang: 'Java', bin: 'java', cmd: `java ${qFile}` },
    go: { lang: 'Go', bin: 'go', cmd: `go run ${qFile}` },
    rs: { lang: 'Rust', bin: 'rustc', cmd: `mkdir -p .chordcode && rustc ${qFile} -o .chordcode/rs_out && ./.chordcode/rs_out` },
    php: { lang: 'PHP', bin: 'php', cmd: `php ${qFile}` },
    rb: { lang: 'Ruby', bin: 'ruby', cmd: `ruby ${qFile}` },
    cs: { lang: 'C#', bin: 'dotnet', cmd: `dotnet script ${qFile}` },
    sh: { lang: 'Bash', bin: 'bash', cmd: `bash ${qFile}` },
  };

  const spec = runners[ext];
  if (!spec) {
    return {
      language: ext || 'text',
      command: `run ${filePath}`,
      installed: false,
      stdout: '',
      stderr: `Direct execution is not configured for .${ext || 'unknown'} files yet. Open Terminal below to run a custom command.`,
      exitCode: 1,
      durationMs: 0,
      parsedErrors: [],
    };
  }

  const available = await hasBinary(spec.bin);
  if (!available) {
    const hints = INSTALL_HINTS[spec.bin] || INSTALL_HINTS.node;
    return {
      language: spec.lang,
      command: spec.cmd,
      installed: false,
      stdout: '',
      stderr: `${spec.lang} runtime (${spec.bin}) is not installed on this host.\n\nInstall commands:\n  Windows: ${hints.windows}\n  macOS:   ${hints.macos}\n  Linux:   ${hints.linux}`,
      exitCode: 127,
      durationMs: 0,
      installHint: hints,
      parsedErrors: [],
    };
  }

  const result = await runProjectCommand(projectId, spec.cmd);
  return {
    language: spec.lang,
    command: result.command,
    installed: true,
    stdout: result.stdout,
    stderr: result.stderr,
    exitCode: result.exitCode,
    durationMs: result.durationMs,
    parsedErrors: result.parsedErrors,
  };
}
