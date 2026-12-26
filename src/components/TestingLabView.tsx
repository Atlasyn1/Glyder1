import { useState } from 'react';
import { CheckCircle2, Play, XCircle } from 'lucide-react';
import { api } from '../lib/api';

interface TestingLabViewProps {
  projectId: string;
  template: string;
  onDiagnosticsFound: (errors: Array<{ file: string; line: number; column: number; message: string }>) => void;
}

export function TestingLabView({ projectId, template, onDiagnosticsFound }: TestingLabViewProps) {
  const defaultCmd = template === 'python' ? 'python3 -m unittest discover -v' : 'node --test';
  const [command, setCommand] = useState(defaultCmd);
  const [running, setRunning] = useState(false);
  const [lastRun, setLastRun] = useState<{
    exitCode: number | null;
    durationMs: number;
    stdout: string;
    stderr: string;
  } | null>(null);

  const runTests = async () => {
    setRunning(true);
    try {
      const res = await api.runCommand(projectId, command);
      setLastRun(res);
      if (res.parsedErrors.length > 0) {
        onDiagnosticsFound(res.parsedErrors);
      }
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Testing Lab</h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
            Execute real unit and integration tests inside the active workspace
          </p>
        </div>
        <button
          disabled={running}
          onClick={() => void runTests()}
          className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? 'Running...' : 'Run Tests'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            className="flex-1 px-3 py-2 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setCommand('node --test')}
              className="px-2.5 py-1.5 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#374151] dark:text-[#c8ddd7] cursor-pointer"
            >
              node --test
            </button>
            <button
              onClick={() => setCommand('python3 -m unittest discover -v')}
              className="px-2.5 py-1.5 text-xs font-mono rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#374151] dark:text-[#c8ddd7] cursor-pointer"
            >
              unittest
            </button>
          </div>
        </div>

        {lastRun && (
          <div className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#d5e1dc] dark:border-[#213832] flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 font-medium">
                {lastRun.exitCode === 0 ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400">Tests passed</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-red-500" />
                    <span className="text-red-500">Tests failed (exit {lastRun.exitCode})</span>
                  </>
                )}
              </span>
              <span className="font-mono text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                {lastRun.durationMs}ms
              </span>
            </div>
            <pre className="p-4 font-mono text-xs whitespace-pre-wrap break-words text-[#0f1f1b] dark:text-[#c8ddd7]">
              {lastRun.stdout || lastRun.stderr || 'No test output produced.'}
              {lastRun.stdout && lastRun.stderr ? `\n\n${lastRun.stderr}` : ''}
            </pre>
          </div>
        )}

        {!lastRun && (
          <div className="p-6 rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-xs text-[#4e635d] dark:text-[#8aa39c]">
            Click Run Tests to execute the test suite directly against your project files on disk.
          </div>
        )}
      </div>
    </div>
  );
}
