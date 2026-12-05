import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkflow, MAX_WORKFLOW_BYTES } from '../lib/workflow';

const doc = (over: Record<string, unknown> = {}) => JSON.stringify({
  name: '文章助手',
  description: '优化文章',
  flow_type: 1,
  nodes: [
    { id: 'start_1', data: { type: 'start', name: '开始' } },
    { id: 'input_1', data: { type: 'input', name: '输入' } },
    { id: 'condition_1', data: { type: 'condition', name: '条件分支-改写' } },
    { id: 'llm_1', data: { type: 'llm', name: '大模型-检查错误', v: { prompt: '这是不应外泄的提示词' } } },
    { id: 'flowNode_1', data: { type: 'condition', name: '条件分支-哪种优化' } },
    { id: 'end_1', data: { type: 'end', name: '结束' } },
  ],
  edges: [
    { source: 'start_1', target: 'input_1' },
    { source: 'input_1', target: 'condition_1' },
    { source: 'condition_1', target: 'llm_1' },
    { source: 'condition_1', target: 'flowNode_1' },
    { source: 'llm_1', target: 'end_1' },
    { source: 'flowNode_1', target: 'end_1' },
  ],
  ...over,
});

test('工作流解析：提取类型、名称、分层与统计，不含提示词', () => {
  const w = parseWorkflow(doc());
  assert.equal(w.name, '文章助手');
  assert.equal(w.nodes.length, 6);
  assert.equal(w.edges.length, 6);
  assert.deepEqual(w.counts, { start: 1, input: 1, condition: 2, llm: 1, end: 1 });
  // 节点类型以 data.type 为准：flowNode_1 的前缀不可靠
  assert.equal(w.nodes.find(n => n.id === 'flowNode_1')!.type, 'condition');
  const depth = Object.fromEntries(w.nodes.map(n => [n.id, n.depth]));
  assert.equal(depth.start_1, 0);
  assert.equal(depth.input_1, 1);
  assert.equal(depth.condition_1, 2);
  assert.equal(depth.llm_1, 3);
  assert.equal(depth.flowNode_1, 3);
  assert.equal(depth.end_1, 4);
  // 只保留结构与名称，节点里的 prompt 不进入结果
  assert.ok(!JSON.stringify(w).includes('提示词'));
  assert.ok(!('v' in (w.nodes[3] as unknown as Record<string, unknown>)));
});

test('工作流解析：拒绝空文件、非 JSON、缺 nodes、超限与悬空连线', () => {
  assert.throws(() => parseWorkflow(''), /为空/);
  assert.throws(() => parseWorkflow('{oops'), /不是有效的 JSON/);
  assert.throws(() => parseWorkflow(JSON.stringify({ name: 'x' })), /缺少 nodes/);
  assert.throws(() => parseWorkflow(JSON.stringify({ nodes: Array.from({ length: 301 }, (_, i) => ({ id: `n${i}` })) })), /节点数量超过/);
  assert.throws(() => parseWorkflow('x'.repeat(MAX_WORKFLOW_BYTES + 10)), /超过 60KB/);
  // 指向不存在节点的连线被丢弃，不报错
  const w = parseWorkflow(doc({ edges: [{ source: 'start_1', target: 'ghost' }] }));
  assert.equal(w.edges.length, 0);
});

test('工作流解析：缺失 data.type 时退回 id 前缀，缺失名称时用类型中文名', () => {
  const w = parseWorkflow(JSON.stringify({ nodes: [{ id: 'llm_9' }], edges: [] }));
  assert.equal(w.nodes[0].type, 'llm');
  assert.equal(w.nodes[0].label, '大模型');
});
