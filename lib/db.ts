import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { demoUsers, tracks } from './catalog';
import { isDemo, assertEnvironment } from './config';

const globalDb = globalThis as unknown as { wqDb?: Promise<PGlite> };
export async function db() {
  assertEnvironment();
  if (!globalDb.wqDb) globalDb.wqDb = initialize();
  return globalDb.wqDb;
}
async function initialize() {
  const path = resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || './data/platform');
  await mkdir(path, { recursive: true });
  const d = new PGlite(path);
  await d.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (version int PRIMARY KEY, applied_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS users (id text PRIMARY KEY, name text NOT NULL, role text NOT NULL CHECK(role IN ('student','admin')));
    CREATE TABLE IF NOT EXISTS teams (id text PRIMARY KEY, name text NOT NULL, owner_id text NOT NULL REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS members (team_id text REFERENCES teams(id), user_id text REFERENCES users(id), PRIMARY KEY(team_id,user_id));
    CREATE TABLE IF NOT EXISTS invitations (id text PRIMARY KEY, team_id text REFERENCES teams(id), token_hash text UNIQUE NOT NULL, expires_at timestamptz NOT NULL, used_by text REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS projects (id text PRIMARY KEY, team_id text NOT NULL REFERENCES teams(id), track text NOT NULL CHECK(track IN ('learn','research','life','collab')), published_version text, paused boolean NOT NULL DEFAULT false);
    CREATE TABLE IF NOT EXISTS versions (id text PRIMARY KEY, project_id text NOT NULL REFERENCES projects(id), number int NOT NULL, title text NOT NULL, summary text NOT NULL, scenario text NOT NULL, example text NOT NULL, limitations text NOT NULL, sources text NOT NULL, status text NOT NULL CHECK(status IN ('draft','submitted','approved','rejected')), feedback text NOT NULL DEFAULT '', runtime text NOT NULL DEFAULT 'mock-v1', UNIQUE(project_id,number));
    CREATE TABLE IF NOT EXISTS targets (project_id text PRIMARY KEY REFERENCES projects(id), version_id text NOT NULL REFERENCES versions(id), excluded jsonb NOT NULL, frozen_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS trials (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), version_id text NOT NULL REFERENCES versions(id), conversation text NOT NULL DEFAULT '', feedback text NOT NULL DEFAULT '', completed boolean NOT NULL DEFAULT false);
    CREATE TABLE IF NOT EXISTS runs (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), trial_id text NOT NULL REFERENCES trials(id), idem text NOT NULL, input text NOT NULL, output text NOT NULL DEFAULT '', state text NOT NULL CHECK(state IN ('running','succeeded','failed','cancelled','timed_out')), error text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz, UNIQUE(user_id,idem));
    CREATE TABLE IF NOT EXISTS quota_ledger (run_id text PRIMARY KEY REFERENCES runs(id), state text NOT NULL CHECK(state IN ('reserved','settled','released')));
    CREATE TABLE IF NOT EXISTS assignments (user_id text REFERENCES users(id), project_id text REFERENCES targets(project_id), PRIMARY KEY(user_id,project_id));
    CREATE TABLE IF NOT EXISTS reviews (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), project_id text NOT NULL REFERENCES targets(project_id), version_id text NOT NULL REFERENCES versions(id), trial_id text NOT NULL REFERENCES trials(id), scores jsonb NOT NULL, comment text NOT NULL, status text NOT NULL DEFAULT 'valid' CHECK(status IN ('valid','excluded','pending')), reason text NOT NULL DEFAULT '', updated_at timestamptz DEFAULT now(), UNIQUE(user_id,project_id));
    CREATE TABLE IF NOT EXISTS expert_scores (project_id text PRIMARY KEY REFERENCES targets(project_id), professional numeric NOT NULL CHECK(professional BETWEEN 0 AND 50), pilot numeric NOT NULL CHECK(pilot BETWEEN 0 AND 20), evidence text NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (id int PRIMARY KEY CHECK(id=1), phase text NOT NULL DEFAULT 'review', deadline timestamptz NOT NULL, results_published boolean NOT NULL DEFAULT false);
    CREATE TABLE IF NOT EXISTS snapshots (id text PRIMARY KEY, created_at timestamptz DEFAULT now(), rule text NOT NULL, data jsonb NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (id text PRIMARY KEY, actor text NOT NULL, action text NOT NULL, object_id text NOT NULL, reason text NOT NULL DEFAULT '', created_at timestamptz DEFAULT now());
    INSERT INTO schema_migrations(version) VALUES(1) ON CONFLICT DO NOTHING;
  `);
  await d.exec(`
    ALTER TABLE versions ADD COLUMN IF NOT EXISTS external_url text NOT NULL DEFAULT '';
    ALTER TABLE versions ADD COLUMN IF NOT EXISTS login_requirement text NOT NULL DEFAULT '';
    ALTER TABLE versions ADD COLUMN IF NOT EXISTS external_version text NOT NULL DEFAULT '';
    ALTER TABLE versions ADD COLUMN IF NOT EXISTS link_checked_by text REFERENCES users(id);
    ALTER TABLE versions ADD COLUMN IF NOT EXISTS link_checked_at timestamptz;
    ALTER TABLE trials ADD COLUMN IF NOT EXISTS external_started_at timestamptz;
    ALTER TABLE trials ADD COLUMN IF NOT EXISTS test_query text NOT NULL DEFAULT '';
    ALTER TABLE trials ADD COLUMN IF NOT EXISTS test_result text NOT NULL DEFAULT '';
    INSERT INTO schema_migrations(version) VALUES(2) ON CONFLICT DO NOTHING;
  `);
  await d.exec(`
    ALTER TABLE versions ADD COLUMN IF NOT EXISTS workflow jsonb;
    INSERT INTO schema_migrations(version) VALUES(3) ON CONFLICT DO NOTHING;
  `);
  if (isDemo()) {
    const count = await d.query<{ n: number }>('SELECT count(*)::int n FROM users');
    if (!count.rows[0].n) await d.transaction(async tx => {
      for (const u of demoUsers) await tx.query('INSERT INTO users VALUES($1,$2,$3)', [u.id, u.name, u.role]);
      await tx.query("INSERT INTO settings(id,deadline) VALUES(1, now() + interval '30 days')");
      await tx.query("INSERT INTO teams VALUES('team-a','未定义实验室','student-a'),('team-b','共振小组','student-b')");
      await tx.query("INSERT INTO members VALUES('team-a','student-a'),('team-b','student-b')");
      const examples = [
        ['知微 · 概念诊断伙伴','不只给出答案，陪你找到理解的下一步。','把最近没弄懂的数理或 AI 概念告诉知微，获得逐步拆解与自测建议。','我知道链式法则，但不理解反向传播中的矩阵维度。'],
        ['星图 · 科研起步助手','把一个模糊的研究兴趣，展开成可执行的路线。','输入研究方向和已有基础，梳理关键问题、实验基线与验证方式。','我想用 AI 识别植物病害，只有两周时间和基础编程能力。'],
        ['拾光 · 通知转行动','从一段通知，到一张清晰的行动清单。','粘贴通知，核对截止时间、适用对象和材料要求，再制定计划。','【虚构通知】AI 分享会周五18:00报名截止，参加者需提交一页项目介绍。'],
        ['同频 · 项目组队助手','让想做的事情，遇见一起做的人。','描述项目、技能与可投入时间，生成协作角色和组队沟通提纲。','我想做校园植物观察工具，擅长前端，每周可投入4小时，需要怎样的伙伴？'],
      ];
      for (let i = 0; i < 4; i++) {
        const p = `project-${i+1}`, v = `version-${i+1}`, team = i % 2 === 0 ? 'team-a' : 'team-b';
        await tx.query('INSERT INTO projects VALUES($1,$2,$3,$4,false)', [p,team,tracks[i].id,v]);
        await tx.query("INSERT INTO versions(id,project_id,number,title,summary,scenario,example,limitations,sources,status) VALUES($1,$2,1,$3,$4,$5,$6,$7,$8,'approved')", [v,p,...examples[i],'本地演示作品，输出由固定规则生成，不代表真实模型能力。请勿上传个人敏感信息。','合成演示资料，无真实学生数据。']);
        await tx.query('INSERT INTO targets(project_id,version_id,excluded) VALUES($1,$2,$3)', [p,v,JSON.stringify([i % 2 === 0 ? 'student-a' : 'student-b'])]);
        await tx.query("INSERT INTO assignments VALUES('reviewer',$1)", [p]);
      }
    });
  }
  return d;
}
export const id = () => randomUUID();
export async function query<T>(sql: string, params: unknown[] = []) { return (await (await db()).query<T>(sql, params)).rows; }
export async function audit(actor: string, action: string, object: string, reason = '') { await query('INSERT INTO audit(id,actor,action,object_id,reason) VALUES($1,$2,$3,$4,$5)',[id(),actor,action,object,reason]); }
