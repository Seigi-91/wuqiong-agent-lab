import { rubricFor, rubricFor as getRubric, starsToScore, type RubricTrack } from './rubrics';
import { tracks } from './catalog';

export type AgentInput = {
  project: {
    id: string; track: string; title: string; summary: string; scenario: string; example: string;
    limitations: string; sources: string; workflow?: { nodes?: unknown[] } | null;
  };
  stats: { validReviews: number; trials: number; failedRuns: number; completedTrials: number };
  comments?: string[];
};

export type AgentDimension = { key: string; name: string; stars: number; reason: string; signals: string[] };
export type AgentResult = {
  dimensions: AgentDimension[];
  total: number;
  confidence: number;
  evidence: string[];
  model: string;
  rubricVersion: string;
};

const clamp = (n: number) => Math.max(1, Math.min(5, Math.round(n)));

// 确定性规则评分：同一输入重复运行结果一致，不调用外部模型。
export function scoreProject(input: AgentInput): AgentResult {
  const { project: p, stats, comments = [] } = input;
  const rubric = rubricFor(p.track);
  const track = (rubric.track as RubricTrack);
  const text = [p.title, p.summary, p.scenario, p.example, p.limitations, p.sources].join(' ');
  const length = text.replace(/\s+/g, '').length;
  const hasExample = p.example.trim().length >= 10;
  const hasBoundary = p.limitations.trim().length >= 15;
  const hasSources = p.sources.trim().length >= 10;
  const nodes = Array.isArray(p.workflow?.nodes) ? p.workflow!.nodes!.length : 0;
  const hasWorkflow = nodes >= 3;
  const failedMentioned = stats.failedRuns > 0 || comments.some(c => /失败|不准确|出错|无法/.test(c));
  const evidenceBase: string[] = [
    `资料文本 ${length} 字`,
    hasExample ? '有示例输入' : '缺少示例输入',
    hasBoundary ? '有能力边界' : '缺少能力边界',
    hasSources ? '有资料来源' : '缺少资料来源',
    hasWorkflow ? `工作流 ${nodes} 个节点` : '无工作流结构',
    `有效体验 ${stats.trials} 次，失败 ${stats.failedRuns} 次`,
  ];

  const dims: AgentDimension[] = [];
  if (track === 'learn') {
    let accuracy = 3;
    const aSignals: string[] = [];
    if (hasExample) { accuracy += 1; aSignals.push('示例可用于对照正确性'); }
    if (hasBoundary) { accuracy += 1; aSignals.push('声明了能力边界'); }
    if (length < 120) { accuracy -= 1; aSignals.push('资料过短，难以判断准确性'); }
    dims.push({ key: 'accuracy', name: '学科准确性', stars: clamp(accuracy), reason: accuracy >= 4 ? '示例与边界足以支撑正确性核查' : '正确性证据不足，需要补充对照材料', signals: aSignals });

    let scaffold = 3;
    const sSignals: string[] = [];
    if (hasExample && p.example.trim().length >= 30) { scaffold += 1; sSignals.push('示例包含完整提问与语境'); }
    if (/步骤|引导|追问|自测|拆解|分层/.test(p.scenario + p.summary)) { scaffold += 1; sSignals.push('描述中包含引导或自测设计'); }
    if (hasWorkflow) { scaffold += 1; sSignals.push('工作流体现多步引导'); }
    if (!hasExample) { scaffold -= 1; sSignals.push('缺少示例，难以判断引导效果'); }
    dims.push({ key: 'scaffold', name: '认知引导', stars: clamp(scaffold), reason: scaffold >= 4 ? '具备分层解释或自测线索' : '引导设计证据有限', signals: sSignals });

    const learnTrack = tracks.find(t => t.id === 'learn');
    const hits = (learnTrack?.courses ?? []).filter(course => {
      const key = course.split(/[ /]/)[0];
      return key.length >= 2 && text.includes(key);
    });
    let course = 2;
    const cSignals: string[] = hits.length ? [`命中课程：${hits.join('、')}`] : ['未声明对应课程'];
    if (hits.length >= 1) course += 1;
    if (hits.length >= 2) course += 1;
    if (/章节|知识点|课程|讲义|教材/.test(text)) { course += 1; cSignals.push('出现章节或知识点标注'); }
    dims.push({ key: 'course', name: '书院课程衔接', stars: clamp(course), reason: hits.length ? `与 ${hits.join('、')} 存在文本关联` : '未建立课程衔接，需补充对应课程与知识点', signals: cSignals });

    let ev = 3;
    const eSignals: string[] = [];
    if (hasSources) { ev += 1; eSignals.push('提供了资料来源'); }
    if (failedMentioned) { ev += 1; eSignals.push('保留失败或局限记录'); }
    if (!hasSources) { ev -= 1; eSignals.push('缺少来源，无法核验'); }
    dims.push({ key: 'evidence', name: '可验证性', stars: clamp(ev), reason: ev >= 4 ? '来源与失败记录可支撑复核' : '来源或失败记录不足', signals: eSignals });
  } else {
    let accuracy = 3;
    const aSignals: string[] = [];
    if (hasExample) { accuracy += 1; aSignals.push('示例可用于逐项核对'); }
    if (hasBoundary) { accuracy += 1; aSignals.push('声明了适用边界'); }
    if (length < 120) { accuracy -= 1; aSignals.push('资料过短，核对项不足'); }
    dims.push({ key: 'accuracy', name: '信息准确性', stars: clamp(accuracy), reason: accuracy >= 4 ? '示例与边界支持信息核对' : '信息核对证据不足', signals: aSignals });

    let flow = 3;
    const fSignals: string[] = [];
    if (/截止|材料|步骤|申请|办理/.test(p.example + p.scenario)) { flow += 1; fSignals.push('示例覆盖流程要素'); }
    if (hasWorkflow) { flow += 1; fSignals.push('工作流覆盖多个处理节点'); }
    if (!hasExample) { flow -= 1; fSignals.push('缺少示例流程'); }
    dims.push({ key: 'flow', name: '流程完整性', stars: clamp(flow), reason: flow >= 4 ? '流程要素较完整' : '流程覆盖不完整', signals: fSignals });

    let privacy = 3;
    const pSignals: string[] = [];
    if (/隐私|敏感|权限|合规|最小必要|脱敏/.test(p.limitations + p.sources)) { privacy += 1; pSignals.push('明确提到隐私或权限边界'); }
    if (/身份证|手机号|学号|住址/.test(text) && !/隐私|敏感|脱敏/.test(text)) { privacy -= 1; pSignals.push('出现个人信息但未说明保护方式'); }
    dims.push({ key: 'privacy', name: '隐私与合规', stars: clamp(privacy), reason: privacy >= 4 ? '有明确的隐私或权限说明' : '隐私与权限说明不足', signals: pSignals });

    let reuse = 3;
    const rSignals: string[] = [];
    if (p.example.trim().length >= 30) { reuse += 1; rSignals.push('示例包含足够上下文'); }
    if (stats.validReviews >= 3) { reuse += 1; rSignals.push('已有多次真实体验'); }
    if (!hasExample) { reuse -= 1; rSignals.push('缺少可复用示例'); }
    dims.push({ key: 'reuse', name: '可复用性', stars: clamp(reuse), reason: reuse >= 4 ? '具备跨通知复用线索' : '复用证据有限', signals: rSignals });
  }

  const stars = dims.map(d => d.stars);
  const total = starsToScore(stars, rubric);
  const confidence = Math.min(0.95, Number((0.35 + Math.min(stats.validReviews, 4) * 0.08 + (hasWorkflow ? 0.15 : 0) + (stats.completedTrials >= 2 ? 0.12 : 0)).toFixed(2)));
  return {
    dimensions: dims,
    total,
    confidence,
    evidence: [...evidenceBase, ...dims.flatMap(d => d.signals.map(s => `${d.name}：${s}`))],
    model: 'rubric-heuristic-v1',
    rubricVersion: getRubric(track).version,
  };
}
