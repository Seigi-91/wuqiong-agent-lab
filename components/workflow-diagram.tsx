import type { WorkflowSummary } from '@/lib/workflow';
import { NODE_LABELS } from '@/lib/workflow';

const COLORS: Record<string, string> = {
  start: '#3f6b43', input: '#7a6a3f', condition: '#8a5a2b',
  llm: '#3d5a80', end: '#6b4a6b', flowNode: '#4a6b6b',
};
const FALLBACK = '#5c5c5c';
const W = 158, H = 46, GAPX = 208, GAPY = 76, PAD = 22;

const short = (s: string, n = 11) => (s.length > n ? s.slice(0, n) + '…' : s);

export function WorkflowDiagram({ workflow }: { workflow: WorkflowSummary }) {
  const columns = new Map<number, string[]>();
  for (const n of workflow.nodes) {
    const list = columns.get(n.depth) || [];
    list.push(n.id);
    columns.set(n.depth, list);
  }
  const depths = [...columns.keys()].sort((a, b) => a - b);
  const maxRows = Math.max(...depths.map(d => (columns.get(d) || []).length));
  const pos = new Map<string, { x: number; y: number }>();
  depths.forEach((d, ci) => {
    (columns.get(d) || []).forEach((id, ri) => pos.set(id, { x: PAD + ci * GAPX, y: PAD + ri * GAPY }));
  });
  const width = PAD * 2 + Math.max(depths.length - 1, 0) * GAPX + W;
  const height = PAD * 2 + Math.max(maxRows - 1, 0) * GAPY + H;

  return <div className="workflow-block">
    <div className="workflow-stats">
      {(Object.entries(workflow.counts) as Array<[string, number]>).map(([type, n]) =>
        <span className="workflow-stat" key={type}>
          <i style={{ background: COLORS[type] || FALLBACK }} />{NODE_LABELS[type] || type} {n}
        </span>)}
      <span className="muted">共 {workflow.nodes.length} 个节点、{workflow.edges.length} 条连线</span>
    </div>
    <div className="workflow-canvas" role="img" aria-label={`${workflow.name} 的工作流结构图`}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} xmlns="http://www.w3.org/2000/svg">
        {workflow.edges.map((e, i) => {
          const a = pos.get(e.from), b = pos.get(e.to);
          if (!a || !b) return null;
          const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2;
          const mid = Math.max((x2 - x1) / 2, 24);
          return <path key={i} d={`M${x1},${y1} C${x1 + mid},${y1} ${x2 - mid},${y2} ${x2},${y2}`}
            fill="none" stroke="#c2c8b8" strokeWidth="1.5" />;
        })}
        {workflow.nodes.map(n => {
          const p = pos.get(n.id)!;
          const color = COLORS[n.type] || FALLBACK;
          return <g key={n.id}>
            <title>{`${n.label}（${NODE_LABELS[n.type] || n.type}）`}</title>
            <rect x={p.x} y={p.y} width={W} height={H} rx={9} fill="#ffffff" stroke={color} strokeWidth="1.4" />
            <rect x={p.x} y={p.y} width={4} height={H} rx={2} fill={color} />
            <text x={p.x + 14} y={p.y + 19} fontSize="13" fill="#2f3a2b">{short(n.label)}</text>
            <text x={p.x + 14} y={p.y + 35} fontSize="11" fill="#7a8570">{NODE_LABELS[n.type] || n.type}</text>
          </g>;
        })}
      </svg>
    </div>
  </div>;
}
