import { useEffect, useRef, useState } from 'react';
import { Download, Plus, Save, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type { ArchEdge, ArchNode } from '../types';

interface ArchitectureStudioViewProps {
  projectId: string;
}

const DEFAULT_NODES: ArchNode[] = [
  { id: 'n1', label: 'Client App', kind: 'client', x: 60, y: 120 },
  { id: 'n2', label: 'API Service', kind: 'service', x: 300, y: 120 },
  { id: 'n3', label: 'SQLite DB', kind: 'database', x: 540, y: 120 },
];

const DEFAULT_EDGES: ArchEdge[] = [
  { id: 'e1', from: 'n1', to: 'n2', label: 'HTTPS' },
  { id: 'e2', from: 'n2', to: 'n3', label: 'SQL' },
];

export function ArchitectureStudioView({ projectId }: ArchitectureStudioViewProps) {
  const [nodes, setNodes] = useState<ArchNode[]>(DEFAULT_NODES);
  const [edges, setEdges] = useState<ArchEdge[]>(DEFAULT_EDGES);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string>('');
  const [edgeLabel, setEdgeLabel] = useState('REST');
  const [newLabel, setNewLabel] = useState('Worker Service');
  const [newKind, setNewKind] = useState<ArchNode['kind']>('service');
  const [status, setStatus] = useState('');
  const [dragging, setDragging] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    api
      .readFile(projectId, '.chordcode/architecture.json')
      .then((res) => {
        const parsed = JSON.parse(res.content);
        if (Array.isArray(parsed.nodes)) setNodes(parsed.nodes);
        if (Array.isArray(parsed.edges)) setEdges(parsed.edges);
      })
      .catch(() => {
        setNodes(DEFAULT_NODES);
        setEdges(DEFAULT_EDGES);
      });
  }, [projectId]);

  const handleSave = async () => {
    try {
      await api.saveFile(
        projectId,
        '.chordcode/architecture.json',
        JSON.stringify({ nodes, edges }, null, 2),
      );
      setStatus('Saved to .chordcode/architecture.json');
      setTimeout(() => setStatus(''), 2500);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const addNode = () => {
    if (!newLabel.trim()) return;
    const id = `n-${Date.now()}`;
    setNodes((prev) => [
      ...prev,
      { id, label: newLabel.trim(), kind: newKind, x: 120 + (prev.length % 4) * 90, y: 80 + (prev.length % 3) * 80 },
    ]);
    setNewLabel('');
  };

  const addEdge = () => {
    if (!connectFrom || !selectedId || connectFrom === selectedId) return;
    setEdges((prev) => [
      ...prev,
      { id: `e-${Date.now()}`, from: connectFrom, to: selectedId, label: edgeLabel.trim() },
    ]);
  };

  const exportSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgRef.current);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `architecture-${projectId}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const kindColor: Record<ArchNode['kind'], string> = {
    client: '#0f766e',
    service: '#475569',
    database: '#059669',
    queue: '#d97706',
    ai: '#7c3aed',
  };

  const toSvgCoords = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * 800,
      y: ((clientY - rect.top) / rect.height) * 420,
    };
  };

  const mermaidCode = [
    'flowchart LR',
    ...nodes.map((n) => `  ${n.id}["${n.label}"]`),
    ...edges.map((e) => `  ${e.from} -->|${e.label || 'calls'}| ${e.to}`),
  ].join('\n');

  return (
    <div className="h-full flex flex-col bg-[#f7faf8] dark:bg-[#0b1412] overflow-hidden">
      <div className="h-12 px-5 flex items-center justify-between border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#0f1f1b] dark:text-[#e6f2ef]">Visual Architecture Studio</h1>
          <p className="text-xs text-[#4e635d] dark:text-[#8aa39c]">
            Drag components to arrange · Save directly inside the project
          </p>
        </div>
        <div className="flex items-center gap-2">
          {status && <span className="text-xs text-emerald-600 dark:text-emerald-400">{status}</span>}
          <button
            onClick={exportSvg}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef] hover:border-[#14b8a6] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export SVG
          </button>
          <button
            onClick={() => void handleSave()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-[#0f766e] hover:bg-[#0d625b] text-white cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Diagram
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="px-5 py-2.5 flex flex-wrap items-center gap-3 border-b border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] text-xs shrink-0">
        <input
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder="Node label..."
          className="px-2.5 py-1 rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
        />
        <select
          value={newKind}
          onChange={(e) => setNewKind(e.target.value as ArchNode['kind'])}
          className="px-2 py-1 rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
        >
          <option value="client">Client</option>
          <option value="service">Service</option>
          <option value="database">Database</option>
          <option value="queue">Queue</option>
          <option value="ai">AI Service</option>
        </select>
        <button
          onClick={addNode}
          className="flex items-center gap-1 px-2.5 py-1 rounded border border-[#d5e1dc] dark:border-[#213832] hover:border-[#14b8a6] text-[#0f1f1b] dark:text-[#e6f2ef] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add Node
        </button>

        {selectedId && (
          <>
            <span className="text-[#d5e1dc] dark:text-[#213832]">|</span>
            <select
              value={connectFrom}
              onChange={(e) => setConnectFrom(e.target.value)}
              className="px-2 py-1 rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
            >
              <option value="">Connect from...</option>
              {nodes
                .filter((n) => n.id !== selectedId)
                .map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
            </select>
            <input
              value={edgeLabel}
              onChange={(e) => setEdgeLabel(e.target.value)}
              placeholder="Edge label"
              className="w-24 px-2 py-1 rounded border border-[#d5e1dc] dark:border-[#213832] bg-[#f7faf8] dark:bg-[#162622] text-[#0f1f1b] dark:text-[#e6f2ef]"
            />
            <button
              onClick={addEdge}
              className="px-2.5 py-1 rounded border border-[#d5e1dc] dark:border-[#213832] hover:border-[#14b8a6] text-[#0f1f1b] dark:text-[#e6f2ef] cursor-pointer"
            >
              Link
            </button>
            <button
              onClick={() => {
                setNodes((prev) => prev.filter((n) => n.id !== selectedId));
                setEdges((prev) => prev.filter((e) => e.from !== selectedId && e.to !== selectedId));
                setSelectedId(null);
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded text-red-500 hover:bg-red-500/10 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Remove
            </button>
          </>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        <div className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] overflow-hidden">
          <svg
            ref={svgRef}
            viewBox="0 0 800 420"
            className="w-full h-[380px] select-none cursor-default"
            onPointerMove={(e) => {
              if (!dragging) return;
              const p = toSvgCoords(e.clientX, e.clientY);
              setNodes((prev) =>
                prev.map((n) =>
                  n.id === dragging.id
                    ? { ...n, x: Math.max(10, Math.min(620, p.x - dragging.dx)), y: Math.max(10, Math.min(350, p.y - dragging.dy)) }
                    : n,
                ),
              );
            }}
            onPointerUp={() => setDragging(null)}
            onPointerLeave={() => setDragging(null)}
          >
            <defs>
              <marker id="cc-arrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
                <polygon points="0 0, 10 3.5, 0 7" fill="#64748b" />
              </marker>
            </defs>

            {edges.map((edge) => {
              const from = nodes.find((n) => n.id === edge.from);
              const to = nodes.find((n) => n.id === edge.to);
              if (!from || !to) return null;
              const x1 = from.x + 150;
              const y1 = from.y + 30;
              const x2 = to.x;
              const y2 = to.y + 30;
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2 - 8;
              return (
                <g key={edge.id}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#64748b"
                    strokeWidth="1.5"
                    markerEnd="url(#cc-arrow)"
                  />
                  {edge.label && (
                    <text
                      x={mx}
                      y={my}
                      textAnchor="middle"
                      fill="#64748b"
                      fontSize="11"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}

            {nodes.map((node) => {
              const isSelected = node.id === selectedId;
              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const p = toSvgCoords(e.clientX, e.clientY);
                    setSelectedId(node.id);
                    setDragging({ id: node.id, dx: p.x - node.x, dy: p.y - node.y });
                  }}
                >
                  <rect
                    width="150"
                    height="60"
                    rx="8"
                    fill="#162622"
                    stroke={isSelected ? '#14b8a6' : kindColor[node.kind]}
                    strokeWidth={isSelected ? '2.5' : '1.5'}
                  />
                  <text
                    x="14"
                    y="23"
                    fill="#94a3b8"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {node.kind}
                  </text>
                  <text
                    x="14"
                    y="43"
                    fill="#f8fafc"
                    fontSize="13"
                    fontWeight="600"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {node.label.slice(0, 18)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <section className="rounded-lg border border-[#d5e1dc] dark:border-[#213832] bg-white dark:bg-[#101c19] p-4">
          <h2 className="text-xs font-semibold text-[#0f1f1b] dark:text-[#e6f2ef] mb-2">
            Generated Mermaid Definition
          </h2>
          <pre className="font-mono text-xs text-[#374151] dark:text-[#c8ddd7] overflow-x-auto">
            {mermaidCode}
          </pre>
        </section>
      </div>
    </div>
  );
}
