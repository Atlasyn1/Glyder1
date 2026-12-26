import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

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

const RUNTIME_SPECS: Array<{
  id: string;
  language: string;
  name: string;
  command: string;
  args: string[];
  installHint: string;
}> = [
  { id: 'node', language: 'JavaScript', name: 'Node.js', command: 'node', args: ['-v'], installHint: 'Install Node.js LTS from nodejs.org or via nvm.' },
  { id: 'npm', language: 'JavaScript', name: 'npm', command: 'npm', args: ['-v'], installHint: 'Bundled with Node.js.' },
  { id: 'python3', language: 'Python', name: 'Python 3', command: 'python3', args: ['--version'], installHint: 'Install Python 3 from python.org or your system package manager.' },
  { id: 'pip3', language: 'Python', name: 'pip', command: 'pip3', args: ['--version'], installHint: 'Install with python3 -m ensurepip --upgrade.' },
  { id: 'git', language: 'VCS', name: 'Git', command: 'git', args: ['--version'], installHint: 'Install Git from git-scm.com.' },
  { id: 'gcc', language: 'C/C++', name: 'GCC', command: 'gcc', args: ['--version'], installHint: 'Install build-essential (Linux) or Xcode CLI tools (macOS).' },
  { id: 'g++', language: 'C/C++', name: 'G++', command: 'g++', args: ['--version'], installHint: 'Install build-essential / g++ compiler.' },
  { id: 'java', language: 'Java', name: 'Java Runtime / JDK', command: 'java', args: ['-version'], installHint: 'Install OpenJDK 21 LTS (Eclipse Temurin).' },
  { id: 'javac', language: 'Java', name: 'Java Compiler (javac)', command: 'javac', args: ['-version'], installHint: 'Included in the JDK (Temurin / Corretto).' },
  { id: 'go', language: 'Go', name: 'Go Toolchain', command: 'go', args: ['version'], installHint: 'Install Go from go.dev/dl.' },
  { id: 'rustc', language: 'Rust', name: 'Rust Compiler', command: 'rustc', args: ['--version'], installHint: 'Install via rustup.rs.' },
  { id: 'cargo', language: 'Rust', name: 'Cargo', command: 'cargo', args: ['--version'], installHint: 'Installed automatically with rustup.' },
  { id: 'php', language: 'PHP', name: 'PHP', command: 'php', args: ['-v'], installHint: 'Install PHP 8.x via your OS package manager.' },
  { id: 'ruby', language: 'Ruby', name: 'Ruby', command: 'ruby', args: ['-v'], installHint: 'Install Ruby via ruby-lang.org or rbenv.' },
  { id: 'docker', language: 'Containers', name: 'Docker CLI', command: 'docker', args: ['--version'], installHint: 'Install Docker Desktop or Docker Engine.' },
];

async function findBinaryPath(command: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('which', [command], { timeout: 2500 });
    return stdout.trim().split('\n')[0] || null;
  } catch {
    return null;
  }
}

export async function detectRuntimes(): Promise<RuntimeInfo[]> {
  const results = await Promise.all(
    RUNTIME_SPECS.map(async (spec): Promise<RuntimeInfo> => {
      const binPath = await findBinaryPath(spec.command);
      if (!binPath) {
        return {
          id: spec.id,
          language: spec.language,
          name: spec.name,
          command: spec.command,
          installed: false,
          version: null,
          path: null,
          installHint: spec.installHint,
        };
      }
      try {
        const { stdout, stderr } = await execFileAsync(spec.command, spec.args, { timeout: 3000 });
        const rawLine = (stdout || stderr).trim().split('\n')[0] || 'Installed';
        return {
          id: spec.id,
          language: spec.language,
          name: spec.name,
          command: spec.command,
          installed: true,
          version: rawLine.slice(0, 64),
          path: binPath,
          installHint: spec.installHint,
        };
      } catch {
        return {
          id: spec.id,
          language: spec.language,
          name: spec.name,
          command: spec.command,
          installed: true,
          version: 'Detected',
          path: binPath,
          installHint: spec.installHint,
        };
      }
    }),
  );
  return results;
}
