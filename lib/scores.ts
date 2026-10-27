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
