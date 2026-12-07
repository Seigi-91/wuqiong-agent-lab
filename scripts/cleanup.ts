import { db, audit } from '../lib/db';

// 数据留存清理：默认保留 30 天，只清理体验与运行原始数据，评分与审计永久保留。
// PGlite 是单进程数据库，请在 Web 服务停止时运行：npm run cleanup -- --dry-run
const dryRun = process.argv.includes('--dry-run');
const days = Number(process.env.RETENTION_DAYS || 30);
if (!Number.isFinite(days) || days < 1) throw new Error('RETENTION_DAYS 必须是大于等于 1 的整数');

const d = await db();
const cutoff = `now() - interval '${Math.floor(days)} days'`;
const oldRuns = (await d.query<{ n: number }>(`SELECT count(*)::int n FROM runs WHERE created_at < ${cutoff}`)).rows[0].n;
const oldTrials = (await d.query<{ n: number }>(`SELECT count(*)::int n FROM trials t WHERE t.created_at < ${cutoff} AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.trial_id=t.id)`)).rows[0].n;

console.log(`${dryRun ? '[dry-run] ' : ''}保留 ${days} 天：待清理 runs ${oldRuns} 条，trials ${oldTrials} 条`);

if (!dryRun && (oldRuns || oldTrials)) {
  await d.transaction(async tx => {
    await tx.query(`DELETE FROM quota_ledger WHERE run_id IN (SELECT id FROM runs WHERE created_at < ${cutoff})`);
    await tx.query(`DELETE FROM runs WHERE created_at < ${cutoff}`);
    await tx.query(`DELETE FROM trials t WHERE t.created_at < ${cutoff} AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.trial_id=t.id)`);
  });
  await audit('system:cleanup', 'cleanup.run', 'runs,trials', `保留 ${days} 天：runs ${oldRuns}，trials ${oldTrials}`);
  console.log('清理完成。');
}

await d.close();
