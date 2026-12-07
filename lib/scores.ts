export const scoreWeights = [12,9,6,3];
export type ScoreRow = { project_id: string; track: string; title: string; scores: number[] };
export function publicScore(scores: number[]) {
  if (scores.length !== 4 || scores.some(v => !Number.isInteger(v) || v < 0 || v > 5)) throw new Error('评分须为四项0—5整数');
  return scores.reduce((s,v,i) => s + v / 5 * scoreWeights[i],0) / 30 * 100;
}
export function calculateScores(projects: {id:string;track:string;title:string;professional:number|null;pilot:number|null}[], reviews: ScoreRow[]) {
  return projects.map(p => {
    const mine = reviews.filter(r=>r.project_id===p.id), track = reviews.filter(r=>r.track===p.track);
    const avg = mine.length ? mine.reduce((s,r)=>s+publicScore(r.scores),0)/mine.length : null;
    const base = track.length ? track.reduce((s,r)=>s+publicScore(r.scores),0)/track.length : null;
    const adjusted = avg === null || base === null ? null : mine.length/(mine.length+10)*avg + 10/(mine.length+10)*base;
    const total = adjusted === null || p.professional===null || p.pilot===null ? null : Number(p.professional) + adjusted*.3 + Number(p.pilot);
    return {...p,n:mine.length,average:avg,adjusted,total,needsMore:mine.length<20};
  });
}
export function csvCell(value: unknown) {
  let text = String(value ?? '待补测');
  if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
  return '"'+text.replaceAll('"','""')+'"';
}

export type Weights = { public: number; agent: number; judge: number; initial: number };

export function defaultWeights(): Weights {
  return { public: 0.6, agent: 0.4, judge: 0.6, initial: 0.4 };
}

// 初审合成：有效大众样本不足时只采用 Agent 分，并标记原因，不静默补零。
export function combineInitial(publicScore: number | null, agentScore: number | null, weights: Weights, minPublicSamples = 3) {
  if (agentScore === null && publicScore === null) return { score: null, flags: ['no_data'] as string[] };
  if (agentScore === null) return { score: null, flags: ['agent_missing'] as string[] };
  if (publicScore === null || minPublicSamples <= 0) return { score: Number(agentScore.toFixed(2)), flags: ['public_insufficient'] as string[] };
  const sum = weights.public + weights.agent;
  const score = sum > 0 ? (publicScore * weights.public + agentScore * weights.agent) / sum : agentScore;
  return { score: Number(score.toFixed(2)), flags: [] as string[] };
}

export function combineFinal(initialScore: number | null, judgeAverage: number | null, weights: Weights) {
  if (initialScore === null || judgeAverage === null) return null;
  const sum = weights.judge + weights.initial;
  return Number(((judgeAverage * weights.judge + initialScore * weights.initial) / sum).toFixed(2));
}

