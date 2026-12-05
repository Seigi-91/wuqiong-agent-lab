import { query } from './db';
import type { Project, User } from './catalog';
import type { WorkflowSummary } from './workflow';
import { calculateScores, type ScoreRow } from './scores';
function asWorkflow(v: unknown): WorkflowSummary | null {
  if (!v) return null;
  if (typeof v === 'string') { try { return JSON.parse(v) as WorkflowSummary } catch { return null; } }
  return v as WorkflowSummary;
}
export async function projects() {
  const rows = await query<Project>(`SELECT p.*, t.name team_name, v.id version_id,v.title,v.summary,v.scenario,v.example,v.limitations,v.sources,v.number,v.runtime,v.external_url,v.login_requirement,v.external_version,v.link_checked_by,v.link_checked_at,v.status,v.workflow, (r.version_id=v.id) frozen, r.version_id review_version FROM projects p JOIN teams t ON t.id=p.team_id LEFT JOIN targets r ON r.project_id=p.id JOIN versions v ON v.id=COALESCE(r.version_id,p.published_version) WHERE p.published_version IS NOT NULL ORDER BY v.title`);
  return rows.map(r => ({ ...r, workflow: asWorkflow(r.workflow) }));
}
export async function dashboard(user: User) {
  const teams = await query<{id:string;name:string;owner_id:string}>(`SELECT t.* FROM teams t JOIN members m ON m.team_id=t.id WHERE m.user_id=$1`,[user.id]);
  const versions = await query<Project>(`SELECT p.*,t.name team_name,v.id version_id,v.title,v.summary,v.scenario,v.example,v.limitations,v.sources,v.number,v.runtime,v.external_url,v.login_requirement,v.external_version,v.link_checked_by,v.link_checked_at,v.status,v.feedback,v.workflow FROM projects p JOIN teams t ON t.id=p.team_id JOIN members m ON m.team_id=t.id JOIN versions v ON v.project_id=p.id WHERE m.user_id=$1 ORDER BY v.number DESC`,[user.id]);
  return {teams,versions};
}
export async function settings() { return (await query<{phase:string;deadline:string;results_published:boolean}>('SELECT * FROM settings WHERE id=1'))[0]; }
export async function results() {
  const ps = await query<{id:string;track:string;title:string;professional:number|null;pilot:number|null}>(`SELECT p.id,p.track,v.title,e.professional::float8,e.pilot::float8 FROM targets t JOIN projects p ON p.id=t.project_id JOIN versions v ON v.id=t.version_id LEFT JOIN expert_scores e ON e.project_id=p.id`);
  const rs = await query<ScoreRow>(`SELECT r.project_id,p.track,v.title,r.scores FROM reviews r JOIN projects p ON p.id=r.project_id JOIN targets t ON t.project_id=p.id AND t.version_id=r.version_id JOIN versions v ON v.id=t.version_id WHERE r.status='valid'`);
  return calculateScores(ps,rs);
}

export type PublicResult = { id: string; track: string; title: string; total: number | null; adjusted: number | null; n: number };
// 公开榜单：仅在 results_published 且 phase=closed 时，从最新不可变快照读取，避免评审期数据变动与泄露。
export async function publicResults(): Promise<{ published: boolean; results: PublicResult[] }> {
  const s = await settings();
  if (!s.results_published || s.phase !== 'closed') return { published: false, results: [] };
  const snap = (await query<{ data: { results?: Array<Record<string, unknown>> } | string }>('SELECT data FROM snapshots ORDER BY created_at DESC LIMIT 1'))[0];
  if (!snap) return { published: true, results: [] };
  let parsed: { results?: Array<Record<string, unknown>> };
  try { parsed = typeof snap.data === 'string' ? JSON.parse(snap.data) : snap.data; } catch { return { published: true, results: [] }; }
  const results: PublicResult[] = (parsed.results || [])
    .filter((r): r is Record<string, unknown> & { id: string; title: string; track: string } =>
      typeof r.id === 'string' && typeof r.title === 'string' && typeof r.track === 'string')
    .map(r => ({
      id: r.id, track: r.track, title: r.title,
      total: typeof r.total === 'number' ? r.total : null,
      adjusted: typeof r.adjusted === 'number' ? r.adjusted : null,
      n: typeof r.n === 'number' ? r.n : 0,
    }));
  results.sort((a, b) => (b.total ?? -1) - (a.total ?? -1));
  return { published: true, results };
}
