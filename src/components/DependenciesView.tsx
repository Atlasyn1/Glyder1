import { useEffect, useState } from 'react';
import { Download, RefreshCw, Search, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type { DependencyReport, PackageEcosystem, RegistryPackage } from '../types';

interface DependenciesViewProps {
  projectId: string;
  projectName: string;
  onOpenManifest: (manifest: string) => void;
}

export function DependenciesView({ projectId, projectName, onOpenManifest }: DependenciesViewProps) {
  const [report, setReport] = useState<DependencyReport | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  // Built-in Package Installer state
  const [ecosystem, setEcosystem] = useState<PackageEcosystem>('npm');
  const [searchTerm, setSearchTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<RegistryPackage[]>([]);
  const [saveDev, setSaveDev] = useState(false);
  const [busyPkg, setBusyPkg] = useState<string | null>(null);
  const [cmdLog, setCmdLog] = useState<{ command: string; stdout: string; stderr: string; exitCode: number } | null>(null);
  const [searchError, setSearchError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const next = await api.getDependencies(projectId);
      setReport(next);
      if (next.ecosystem.toLowerCase().includes('python') || next.manifestFile === 'requirements.txt') {
        setEcosystem('pip');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [projectId]);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchTerm.trim();
    if (!q || searching) return;
    setSearching(true);
    setSearchError('');
    try {
      const { packages } = await api.searchPackages(ecosystem, q);
      setResults(packages);
      if (packages.length === 0) {
        setSearchError(
          ecosystem === 'pip'
            ? `No exact PyPI package named "${q}". Check spelling (e.g. requests, fastapi, flask).`
            : `No npm packages matched "${q}".`,
        );
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Package registry lookup failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleInstall = async (pkgName: string) => {
    setBusyPkg(pkgName);
    setCmdLog(null);
    try {
      const res = await api.installPackage(projectId, ecosystem, pkgName, ecosystem === 'npm' && saveDev);
      setCmdLog(res);
      await load();
    } catch (err) {
      setCmdLog({
        command: `${ecosystem} install ${pkgName}`,
        stdout: '',
        stderr: err instanceof Error ? err.message : 'Install failed.',
        exitCode: 1,
      });
    } finally {
      setBusyPkg(null);
    }
  };

  const handleUninstall = async (pkgName: string, ecoRaw: string) => {
    const eco: PackageEcosystem = ecoRaw.toLowerCase().includes('python') || ecoRaw === 'pip' ? 'pip' : 'npm';
    setBusyPkg(pkgName);
    setCmdLog(null);
    try {
      const res = await api.uninstallPackage(projectId, eco, pkgName);
      setCmdLog(res);
      await load();
    } catch (err) {
      setCmdLog({
        command: `${eco} uninstall ${pkgName}`,
        stdout: '',
        stderr: err instanceof Error ? err.message : 'Uninstall failed.',
        exitCode: 1,
      });
    } finally {
      setBusyPkg(null);
    }
  };

  const deps = (report?.dependencies || []).filter((d) =>
    d.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Dependencies &amp; Package Installer</h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
            {report
              ? `${report.ecosystem}${report.manifestFile ? ` · ${report.manifestFile}` : ''} · ${report.dependencies.length} declared package(s)`
              : 'Reading project manifest...'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {report?.manifestFile && (
            <button
              onClick={() => onOpenManifest(report.manifestFile!)}
              className="px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer"
            >
              Open {report.manifestFile}
            </button>
          )}
          <button
            onClick={() => void load()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Reload
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Built-in Registry Installer */}
        <section className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Install Packages</h2>
              <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c]">
                Search public npm or PyPI registries and install directly into this project
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#ebf2ef] dark:bg-[#162622]">
              {(['npm', 'pip'] as const).map((eco) => (
                <button
                  key={eco}
                  onClick={() => {
                    setEcosystem(eco);
                    setResults([]);
                    setSearchError('');
                  }}
                  className={`px-3 py-1 text-xs rounded-md font-medium cursor-pointer ${
                    ecosystem === eco
                      ? 'bg-white dark:bg-[#0b1412] text-[#0f1f1b] dark:text-[#e6f2ef]'
                      : 'text-[#4e635d] dark:text-[#8aa39c]'
                  }`}
                >
                  {eco === 'npm' ? 'npm (JS / TS)' : 'pip (Python)'}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#4e635d] dark:text-[#8aa39c]" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={ecosystem === 'npm' ? 'Search npm (e.g. zod, dayjs, lucide-react)...' : 'Exact PyPI name (e.g. requests, flask, fastapi)...'}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
              />
            </div>
            {ecosystem === 'npm' && (
              <label className="flex items-center gap-1.5 text-xs text-[#4e635d] dark:text-[#8aa39c] cursor-pointer px-1">
                <input
                  type="checkbox"
                  checked={saveDev}
                  onChange={(e) => setSaveDev(e.target.checked)}
                  className="accent-[#0f766e]"
                />
                devDependency
              </label>
            )}
            <button
              type="submit"
              disabled={searching || !searchTerm.trim()}
              className="px-3 py-1.5 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer"
            >
              {searching ? 'Searching...' : 'Search'}
            </button>
            {searchTerm.trim() && (
              <button
                type="button"
                disabled={busyPkg !== null}
                onClick={() => void handleInstall(searchTerm.trim())}
                className="flex items-center gap-1 px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {busyPkg === searchTerm.trim() ? 'Installing...' : `Quick Install "${searchTerm.trim()}"`}
              </button>
            )}
          </form>

          {searchError && (
            <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">{searchError}</p>
          )}

          {results.length > 0 && (
            <div className="divide-y divide-[#d5e1dc] dark:divide-[#213832] border-t border-[#d5e1dc] dark:border-[#213832] max-h-60 overflow-y-auto">
              {results.map((pkg) => (
                <div key={pkg.name} className="py-2.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-mono font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">
                      {pkg.name}{' '}
                      <span className="font-normal text-[#4e635d] dark:text-[#8aa39c] tabular-nums">
                        {pkg.version}
                      </span>
                    </p>
                    {pkg.description && (
                      <p className="text-[11px] text-[#4e635d] dark:text-[#8aa39c] mt-0.5 line-clamp-2">
                        {pkg.description}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => void handleInstall(pkg.name)}
                    disabled={busyPkg !== null}
                    className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <Download className="w-3 h-3" />
                    {busyPkg === pkg.name ? 'Installing...' : 'Install'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {cmdLog && (
            <div className="rounded-md border border-[#d5e1dc] dark:border-[#213832] bg-[#f4f8f6] dark:bg-[#0b1412] p-3 font-mono text-[11px] space-y-1">
              <div className="flex items-center justify-between text-[#0f1f1b] dark:text-[#e6f2ef]">
                <span>$ {cmdLog.command}</span>
                <span className={cmdLog.exitCode === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                  exit {cmdLog.exitCode}
                </span>
              </div>
              {cmdLog.stdout && (
                <pre className="whitespace-pre-wrap break-words text-[#1f2937] dark:text-[#c8ddd7] max-h-36 overflow-y-auto">
                  {cmdLog.stdout.trim()}
                </pre>
              )}
              {cmdLog.stderr && (
                <pre className="whitespace-pre-wrap break-words text-red-600 dark:text-red-400 max-h-36 overflow-y-auto">
                  {cmdLog.stderr.trim()}
                </pre>
              )}
            </div>
          )}
        </section>

        <div className="flex items-center justify-between gap-4">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter declared dependencies..."
            className="w-72 max-w-full px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-[#0f1f1b] dark:text-[#e6f2ef] focus:outline-none focus:border-[#14b8a6]"
          />
        </div>

        {/* Visual dependency graph */}
        {deps.length > 0 && (
          <section className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] p-4">
            <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] mb-3">
              Dependency Graph
            </h2>
            <div className="overflow-x-auto">
              <svg
                viewBox={`0 0 720 ${Math.max(160, deps.length * 46 + 40)}`}
                className="w-full max-w-[720px] h-auto"
              >
                <rect
                  x="20"
                  y={Math.max(55, (deps.length * 46) / 2 - 12)}
                  width="180"
                  height="42"
                  rx="8"
                  className="fill-[#0f766e]"
                />
                <text
                  x="110"
                  y={Math.max(81, (deps.length * 46) / 2 + 14)}
                  textAnchor="middle"
                  className="fill-white text-[12px] font-semibold"
                >
                  {projectName.slice(0, 20)}
                </text>
                {deps.map((dep, i) => {
                  const cy = 40 + i * 46;
                  const rootY = Math.max(76, (deps.length * 46) / 2 + 9);
                  return (
                    <g key={dep.name}>
                      <path
                        d={`M 200 ${rootY} C 280 ${rootY}, 280 ${cy}, 350 ${cy}`}
                        fill="none"
                        className="stroke-[#94a3b8] dark:stroke-[#334155]"
                        strokeWidth="1.5"
                      />
                      <rect
                        x="350"
                        y={cy - 18}
                        width="330"
                        height="36"
                        rx="6"
                        className="fill-[#f7faf8] dark:fill-[#162622] stroke-[#d5e1dc] dark:stroke-[#213832]"
                        strokeWidth="1"
                      />
                      <text
                        x="366"
                        y={cy + 4}
                        className="fill-[#0f1f1b] dark:fill-[#e6f2ef] text-[12px] font-mono"
                      >
                        {dep.name}
                      </text>
                      <text
                        x="664"
                        y={cy + 4}
                        textAnchor="end"
                        className="fill-[#4e635d] dark:fill-[#8aa39c] text-[11px] font-mono"
                      >
                        {dep.version}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </section>
        )}

        {/* Table */}
        <div className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#d5e1dc] dark:border-[#213832] text-[#4e635d] dark:text-[#8aa39c]">
                <th className="py-2.5 px-4 font-medium">Package</th>
                <th className="py-2.5 px-4 font-medium">Version</th>
                <th className="py-2.5 px-4 font-medium">Section</th>
                <th className="py-2.5 px-4 font-medium">Ecosystem</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d5e1dc] dark:divide-[#213832]">
              {deps.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center text-[#4e635d] dark:text-[#8aa39c]">
                    No manifest dependencies yet. Use the installer above to add npm or Python packages.
                  </td>
                </tr>
              ) : (
                deps.map((dep) => (
                  <tr key={`${dep.section}-${dep.name}`} className="hover:bg-[#f7faf8] dark:hover:bg-[#162622]">
                    <td className="py-2.5 px-4 font-mono font-medium text-[#0f1f1b] dark:text-[#e6f2ef]">
                      {dep.name}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#374151] dark:text-[#c8ddd7]">
                      {dep.version}
                    </td>
                    <td className="py-2.5 px-4 text-[#4e635d] dark:text-[#8aa39c]">{dep.section}</td>
                    <td className="py-2.5 px-4 text-[#4e635d] dark:text-[#8aa39c]">{dep.ecosystem}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        onClick={() => void handleUninstall(dep.name, dep.ecosystem)}
                        disabled={busyPkg !== null}
                        title={`Uninstall ${dep.name}`}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded text-[#4e635d] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3 h-3" />
                        Remove
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
