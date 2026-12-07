import { query } from './db';

export type UserModelApiRow = { provider: string; base_url: string; model: string; api_key_enc: string; key_hint: string; updated_at: string; model_class: number; coze_model_id: string; coze_model_name: string };
export type CompatibleCredential = { base_url: string; model: string; api_key_enc: string; source: 'user' | 'project' };

export async function loadUserModelApi(userId: string): Promise<UserModelApiRow | null> {
  return (await query<UserModelApiRow>('SELECT provider,base_url,model,api_key_enc,key_hint,updated_at,model_class,coze_model_id,coze_model_name FROM user_model_apis WHERE user_id=$1', [userId]))[0] ?? null;
}

export async function resolveCompatibleCredential(projectId: string): Promise<CompatibleCredential | null> {
  const project = (await query<CompatibleCredential>('SELECT base_url,model,api_key_enc,\'project\'::text source FROM agent_connections WHERE project_id=$1 AND length(trim(base_url))>0 AND length(trim(model))>0', [projectId]))[0];
  if (project) return project;
  const author = (await query<{ user_id: string }>(`SELECT COALESCE(ap.updated_by,t.owner_id) user_id
    FROM projects p JOIN teams t ON t.id=p.team_id
    LEFT JOIN agent_profiles ap ON ap.project_id=p.id WHERE p.id=$1`, [projectId]))[0];
  if (!author) return null;
  return (await query<CompatibleCredential>('SELECT base_url,model,api_key_enc,\'user\'::text source FROM user_model_apis WHERE user_id=$1 AND length(trim(base_url))>0 AND length(trim(model))>0', [author.user_id]))[0] ?? null;
}

export async function compatibleReady(projectId: string): Promise<boolean> {
  const profile = (await query<{ instructions: string }>('SELECT instructions FROM agent_profiles WHERE project_id=$1', [projectId]))[0];
  return !!profile?.instructions?.trim() && !!(await resolveCompatibleCredential(projectId));
}
