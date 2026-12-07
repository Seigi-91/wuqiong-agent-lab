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
  await d.exec(`
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    ALTER TABLE users ADD CONSTRAINT users_role_check CHECK(role IN ('student','admin','judge'));

    UPDATE projects SET track='learn' WHERE track='research';
    UPDATE projects SET track='life'  WHERE track='collab';
    UPDATE projects SET track='learn' WHERE track NOT IN ('learn','life');
    ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_track_check;
    ALTER TABLE projects ADD CONSTRAINT projects_track_check CHECK(track IN ('learn','life'));

    ALTER TABLE settings ADD COLUMN IF NOT EXISTS public_review_mode text NOT NULL DEFAULT 'assigned';
    ALTER TABLE settings ADD COLUMN IF NOT EXISTS public_weight numeric NOT NULL DEFAULT 0.6;
    ALTER TABLE settings ADD COLUMN IF NOT EXISTS agent_weight numeric NOT NULL DEFAULT 0.4;
    ALTER TABLE settings ADD COLUMN IF NOT EXISTS screen_threshold numeric NOT NULL DEFAULT 60;
    ALTER TABLE settings ADD COLUMN IF NOT EXISTS screen_pass_ratio numeric NOT NULL DEFAULT 0.6;
    ALTER TABLE settings ADD COLUMN IF NOT EXISTS judge_weight numeric NOT NULL DEFAULT 0.6;
    ALTER TABLE settings ADD COLUMN IF NOT EXISTS initial_weight numeric NOT NULL DEFAULT 0.4;
    INSERT INTO schema_migrations(version) VALUES(4) ON CONFLICT DO NOTHING;
  `);
  await d.exec(`
    CREATE TABLE IF NOT EXISTS judges (
      id text PRIMARY KEY,
      user_id text UNIQUE NOT NULL REFERENCES users(id),
      track text NOT NULL CHECK(track IN ('learn','life')),
      title text NOT NULL DEFAULT '',
      org text NOT NULL DEFAULT '',
      active boolean NOT NULL DEFAULT true,
      created_at timestamptz DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS agent_reviews (
      project_id text PRIMARY KEY REFERENCES projects(id),
      version_id text NOT NULL REFERENCES versions(id),
      track text NOT NULL,
      rubric_version text NOT NULL,
      dimensions jsonb NOT NULL,
      total numeric NOT NULL CHECK(total BETWEEN 0 AND 100),
      confidence numeric NOT NULL DEFAULT 0,
      evidence jsonb NOT NULL,
      model text NOT NULL,
      created_at timestamptz DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS screening (
      project_id text PRIMARY KEY REFERENCES projects(id),
      track text NOT NULL,
      public_score numeric,
      agent_score numeric,
      initial_score numeric,
      rank int,
      passed boolean NOT NULL DEFAULT false,
      flags jsonb NOT NULL DEFAULT '[]',
      inputs jsonb NOT NULL,
      created_at timestamptz DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS judge_assignments (
      judge_id text REFERENCES judges(id),
      project_id text REFERENCES projects(id),
      assigned_at timestamptz DEFAULT now(),
      PRIMARY KEY(judge_id, project_id)
    );
    CREATE TABLE IF NOT EXISTS judge_reviews (
      id text PRIMARY KEY,
      judge_id text NOT NULL REFERENCES judges(id),
      project_id text NOT NULL REFERENCES projects(id),
      version_id text NOT NULL REFERENCES versions(id),
      stars jsonb NOT NULL,
      total numeric NOT NULL,
      comment text NOT NULL,
      conflict boolean NOT NULL DEFAULT false,
      created_at timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now(),
      UNIQUE(judge_id, project_id)
    );
    CREATE TABLE IF NOT EXISTS agent_connections (
      project_id text PRIMARY KEY REFERENCES projects(id),
      provider text NOT NULL,
      base_url text NOT NULL DEFAULT '',
      model text NOT NULL DEFAULT '',
      api_key_enc text NOT NULL DEFAULT '',
      key_hint text NOT NULL DEFAULT '',
      updated_by text REFERENCES users(id),
      updated_at timestamptz DEFAULT now()
    );
    INSERT INTO schema_migrations(version) VALUES(5) ON CONFLICT DO NOTHING;
  `);
  await d.exec(`
    CREATE TABLE IF NOT EXISTS agent_profiles (
      project_id text PRIMARY KEY REFERENCES projects(id),
      instructions text NOT NULL DEFAULT '',
      greeting text NOT NULL DEFAULT '',
      temperature numeric NOT NULL DEFAULT 0.6,
      max_tokens int NOT NULL DEFAULT 800,
      updated_at timestamptz DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS agent_chats (
      id text PRIMARY KEY,
      trial_id text NOT NULL REFERENCES trials(id),
      project_id text NOT NULL REFERENCES projects(id),
      user_id text NOT NULL REFERENCES users(id),
      role text NOT NULL CHECK(role IN ('user','assistant')),
      content text NOT NULL,
      tokens int NOT NULL DEFAULT 0,
      created_at timestamptz DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS agent_chats_trial_idx ON agent_chats(trial_id, created_at);
    ALTER TABLE versions ALTER COLUMN runtime SET DEFAULT 'builtin-agent';
    INSERT INTO schema_migrations(version) VALUES(6) ON CONFLICT DO NOTHING;
  `);
  await d.exec(`
    CREATE TABLE IF NOT EXISTS coze_accounts (
      user_id text PRIMARY KEY REFERENCES users(id),
      coze_email text NOT NULL,
      coze_user_id text NOT NULL DEFAULT '',
      last_login_at timestamptz DEFAULT now(),
      created_at timestamptz DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS coze_bots (
      project_id text PRIMARY KEY REFERENCES projects(id),
      bot_id text NOT NULL,
      bot_name text NOT NULL DEFAULT '',
      workspace_id text NOT NULL DEFAULT '',
      source_url text NOT NULL DEFAULT '',
      linked_by text REFERENCES users(id),
      updated_at timestamptz DEFAULT now()
    );
    INSERT INTO schema_migrations(version) VALUES(7) ON CONFLICT DO NOTHING;
  `);
  await d.exec(`
    ALTER TABLE versions ALTER COLUMN runtime SET DEFAULT 'coze-studio';
    INSERT INTO schema_migrations(version) VALUES(8) ON CONFLICT DO NOTHING;
  `);
  await d.exec(`
    CREATE TABLE IF NOT EXISTS user_model_apis (
      user_id text PRIMARY KEY REFERENCES users(id),
      provider text NOT NULL DEFAULT 'openai-compatible',
      base_url text NOT NULL DEFAULT '',
      model text NOT NULL DEFAULT '',
      api_key_enc text NOT NULL DEFAULT '',
      key_hint text NOT NULL DEFAULT '',
      updated_at timestamptz DEFAULT now()
    );
    ALTER TABLE agent_profiles ADD COLUMN IF NOT EXISTS updated_by text REFERENCES users(id);
    INSERT INTO schema_migrations(version) VALUES(9) ON CONFLICT DO NOTHING;
  `);
  await d.exec(`
    ALTER TABLE user_model_apis ADD COLUMN IF NOT EXISTS model_class int NOT NULL DEFAULT 1;
    ALTER TABLE user_model_apis ADD COLUMN IF NOT EXISTS coze_model_id text NOT NULL DEFAULT '';
    ALTER TABLE user_model_apis ADD COLUMN IF NOT EXISTS coze_model_name text NOT NULL DEFAULT '';
    INSERT INTO schema_migrations(version) VALUES(10) ON CONFLICT DO NOTHING;
  `);
  await d.exec(`
    ALTER TABLE trials ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
    INSERT INTO schema_migrations(version) VALUES(11) ON CONFLICT DO NOTHING;
  `);
  if (isDemo()) {
    await d.transaction(async tx => {
      for (const u of demoUsers) await tx.query('INSERT INTO users VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET name=excluded.name,role=excluded.role', [u.id, u.name, u.role]);
      await tx.query("INSERT INTO settings(id,deadline) VALUES(1, now() + interval '30 days') ON CONFLICT DO NOTHING");
      await tx.query("INSERT INTO teams VALUES('team-a','未定义实验室','student-a'),('team-b','共振小组','student-b') ON CONFLICT DO NOTHING");
      await tx.query("INSERT INTO members VALUES('team-a','student-a'),('team-b','student-b') ON CONFLICT DO NOTHING");
      await tx.query("INSERT INTO judges(id,user_id,track,title,org) VALUES('judge-learn-1','judge-learn','learn','书院课程导师','无穹书院'),('judge-life-1','judge-life','life','学生事务评审','无穹书院') ON CONFLICT DO NOTHING");
      // 旧四条赛道示例归并为两条后，替换原探研/共创示例的文案，避免赛道与作品主题不一致。
      await tx.query("UPDATE versions SET title='定理 · 离散数学陪练',summary='把离散数学的证明拆成可以自测的小步。',scenario='输入一个离散数学知识点或题目，获得分层提示、反例与自测题。',example='如何用数学归纳法证明 1+3+…+(2n-1)=n²？' WHERE project_id='project-2' AND title='星图 · 科研起步助手'");
      await tx.query("UPDATE versions SET title='日程 · 材料清单核对',summary='把办事材料一次备齐，少跑一趟。',scenario='输入办事类型与通知原文，核对所需材料、办理地点和截止时间。',example='【虚构通知】奖学金申请需提交成绩单、个人陈述与导师推荐信，下周三17:00截止。' WHERE project_id='project-4' AND title='同频 · 项目组队助手'");
      const count = await tx.query<{ n: number }>('SELECT count(*)::int n FROM projects');
      if (!count.rows[0].n) {
        const examples = [
          ['知微 · 概念诊断伙伴','不只给出答案，陪你找到理解的下一步。','把最近没弄懂的数理或 AI 概念告诉知微，获得逐步拆解与自测建议，并标注对应课程知识点。','我知道链式法则，但不理解反向传播中的矩阵维度。'],
          ['定理 · 离散数学陪练','把离散数学的证明拆成可以自测的小步。','输入一个离散数学知识点或题目，获得分层提示、反例与自测题。','如何用数学归纳法证明 1+3+…+(2n-1)=n²？'],
          ['拾光 · 通知转行动','从一段通知，到一张清晰的行动清单。','粘贴通知，核对截止时间、适用对象和材料要求，再制定计划。','【虚构通知】AI 分享会周五18:00报名截止，参加者需提交一页项目介绍。'],
          ['日程 · 材料清单核对','把办事材料一次备齐，少跑一趟。','输入办事类型与通知原文，核对所需材料、办理地点和截止时间。','【虚构通知】奖学金申请需提交成绩单、个人陈述与导师推荐信，下周三17:00截止。'],
        ];
        for (let i = 0; i < 4; i++) {
          const p = `project-${i+1}`, v = `version-${i+1}`, team = i % 2 === 0 ? 'team-a' : 'team-b';
          await tx.query('INSERT INTO projects VALUES($1,$2,$3,$4,false)', [p,team,tracks[i % 2].id,v]);
          await tx.query("INSERT INTO versions(id,project_id,number,title,summary,scenario,example,limitations,sources,status,runtime) VALUES($1,$2,1,$3,$4,$5,$6,$7,$8,'approved','mock-v1')", [v,p,...examples[i],'本地演示作品，输出由固定规则生成，不代表真实模型能力。请勿上传个人敏感信息。','合成演示资料，无真实学生数据。']);
          await tx.query('INSERT INTO targets(project_id,version_id,excluded) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [p,v,JSON.stringify([i % 2 === 0 ? 'student-a' : 'student-b'])]);
          await tx.query("INSERT INTO assignments VALUES('reviewer',$1) ON CONFLICT DO NOTHING", [p]);
        }
      }
    });
  }
  return d;
}
export const id = () => randomUUID();
export async function query<T>(sql: string, params: unknown[] = []) { return (await (await db()).query<T>(sql, params)).rows; }
export async function audit(actor: string, action: string, object: string, reason = '') { await query('INSERT INTO audit(id,actor,action,object_id,reason) VALUES($1,$2,$3,$4,$5)',[id(),actor,action,object,reason]); }
