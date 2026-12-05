// AgentVerse（清小搭）智能体工作流导出文件的解析。
// 只提取结构与可读名称：绝不保存节点里的 prompt、知识库内容或任何凭据。
export type WorkflowNode = { id: string; type: string; label: string; depth: number };
export type WorkflowEdge = { from: string; to: string };
export type WorkflowSummary = {
  name: string;
  description: string;
  flowType: number | null;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  counts: Record<string, number>;
  parsedAt: string;
};

// 与 API 的 64KB 请求体上限保持一致，留出 JSON 包装余量。
export const MAX_WORKFLOW_BYTES = 60 * 1024;
const MAX_NODES = 300;
const MAX_EDGES = 600;

export const NODE_LABELS: Record<string, string> = {
  start: '开始', input: '输入', condition: '条件分支', llm: '大模型',
  end: '结束', flowNode: '子流程', knowledge: '知识库', tool: '工具',
  code: '代码', http: 'HTTP 请求',
};

const bytes = (s: string) => new TextEncoder().encode(s).length;

// 从导出文件解析出可展示的结构；失败时抛出中文原因，由调用方转成 400。
export function parseWorkflow(raw: string): WorkflowSummary {
  if (!raw.trim()) throw new Error('文件内容为空');
  if (bytes(raw) > MAX_WORKFLOW_BYTES) throw new Error('文件超过 60KB，无法解析');
  let doc: unknown;
  try { doc = JSON.parse(raw); } catch { throw new Error('不是有效的 JSON 文件'); }
  if (!doc || typeof doc !== 'object') throw new Error('文件结构不是对象');
  const d = doc as Record<string, unknown>;
  if (!Array.isArray(d.nodes) || !d.nodes.length) throw new Error('缺少 nodes 节点列表');
  if (d.nodes.length > MAX_NODES) throw new Error(`节点数量超过 ${MAX_NODES}，无法展示`);

  const rawNodes = d.nodes as Array<Record<string, unknown>>;
  const nodes = rawNodes.map((n, i) => {
    if (!n || typeof n !== 'object') throw new Error(`第 ${i + 1} 个节点格式无效`);
    const id = typeof n.id === 'string' ? n.id.trim() : '';
    if (!id) throw new Error(`第 ${i + 1} 个节点缺少 id`);
    const data = (n.data && typeof n.data === 'object' ? n.data : {}) as Record<string, unknown>;
    const type = typeof data.type === 'string' && data.type ? data.type : (id.split('_')[0] || 'node');
    const label = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : (NODE_LABELS[type] || type);
    return { id, type, label, depth: 0 };
  });

  const ids = new Set(nodes.map(n => n.id));
  const edges: WorkflowEdge[] = [];
  if (Array.isArray(d.edges)) {
    for (const e of d.edges as Array<Record<string, unknown>>) {
      const from = typeof e?.source === 'string' ? e.source : '';
      const to = typeof e?.target === 'string' ? e.target : '';
      if (from && to && ids.has(from) && ids.has(to)) edges.push({ from, to });
      if (edges.length > MAX_EDGES) throw new Error(`连线数量超过 ${MAX_EDGES}，无法展示`);
    }
  }

  // 分层：从入度为 0 的节点出发做最长路径；有环时限制轮次，避免死循环。
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const indegree = new Array(nodes.length).fill(0);
  for (const e of edges) indegree[index.get(e.to)!] += 1;
  const roots = nodes.filter((_, i) => indegree[i] === 0).map(n => n.id);
  const depth = new Array(nodes.length).fill(0);
  for (const r of roots) depth[index.get(r)!] = 0;
  const rounds = Math.min(nodes.length + 1, 60);
  for (let round = 0; round < rounds; round++) {
    let changed = false;
    for (const e of edges) {
      const a = index.get(e.from)!, b = index.get(e.to)!;
      const next = depth[a] + 1;
      if (depth[b] < next && next < nodes.length) { depth[b] = next; changed = true; }
    }
    if (!changed) break;
  }
  nodes.forEach((n, i) => { n.depth = depth[i]; });

  const counts: Record<string, number> = {};
  for (const n of nodes) counts[n.type] = (counts[n.type] || 0) + 1;

  return {
    name: typeof d.name === 'string' ? d.name.slice(0, 100) : '未命名智能体',
    description: typeof d.description === 'string' ? d.description.slice(0, 300) : '',
    flowType: typeof d.flow_type === 'number' ? d.flow_type : null,
    nodes, edges, counts,
    parsedAt: new Date().toISOString(),
  };
}
