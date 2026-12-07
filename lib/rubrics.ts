export type RubricTrack = 'learn' | 'life';
export type RubricDimension = { key: string; name: string; desc: string; weight: number };
export type Rubric = { version: string; track: RubricTrack; name: string; dimensions: RubricDimension[] };

const learn: Rubric = {
  version: 'learn-v1',
  track: 'learn',
  name: '问学 · 数理与 AI 学习伙伴',
  dimensions: [
    { key: 'accuracy', name: '学科准确性', desc: '概念、符号、推导与结论正确，能指出常见错误', weight: 30 },
    { key: 'scaffold', name: '认知引导', desc: '分层解释、追问与自测设计，帮助理解而非只给答案', weight: 25 },
    { key: 'course', name: '书院课程衔接', desc: '对齐书院课程知识点，标注对应课程与章节', weight: 25 },
    { key: 'evidence', name: '可验证性', desc: '有来源、有能力边界、有失败示例', weight: 20 },
  ],
};

const life: Rubric = {
  version: 'life-v1',
  track: 'life',
  name: '知行 · 校园事务与生活协同',
  dimensions: [
    { key: 'accuracy', name: '信息准确性', desc: '日期、对象、材料、地点与通知逐项一致', weight: 30 },
    { key: 'flow', name: '流程完整性', desc: '覆盖申请、提交、截止与异常处理', weight: 25 },
    { key: 'privacy', name: '隐私与合规', desc: '最小必要收集，不越权承诺', weight: 25 },
    { key: 'reuse', name: '可复用性', desc: '更换一份通知后仍能正确工作', weight: 20 },
  ],
};

export const rubrics: Record<RubricTrack, Rubric> = { learn, life };
export const rubricList = [learn, life];

export function isRubricTrack(value: string): value is RubricTrack {
  return value === 'learn' || value === 'life';
}

export function rubricFor(track: string): Rubric {
  return isRubricTrack(track) ? rubrics[track] : learn;
}

// 星数 → 0—100。星数为 1—5 整数，长度必须与维度一致。
export function starsToScore(stars: number[], rubric: Rubric): number {
  const weights = rubric.dimensions.map(d => d.weight);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  return Number((stars.reduce((sum, star, i) => sum + (star / 5) * weights[i], 0) / totalWeight * 100).toFixed(2));
}

export function validateStars(stars: unknown, size = 4): number[] {
  if (!Array.isArray(stars) || stars.length !== size) throw new Error(`评分须为 ${size} 项星数`);
  if (stars.some(v => !Number.isInteger(v) || v < 1 || v > 5)) throw new Error('星数须为 1—5 的整数');
  return stars as number[];
}

export function starLabel(star: number): string {
  return ['未评', '需要重做', '勉强可用', '基本合格', '完成度好', '可以直接用'][star] || '';
}

export function averageJudgeScore(rows: { total: number }[]): number | null {
  if (!rows.length) return null;
  return Number((rows.reduce((s, r) => s + Number(r.total), 0) / rows.length).toFixed(2));
}
