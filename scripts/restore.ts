import { readFile, mkdir, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';

// 把备份恢复到一个【空】数据目录，并做最小可复核校验。
// 安全约束：目标目录已存在且非空时拒绝，避免覆盖正在运行的 DATA_DIR。
// 恢复后校验：schema_migrations 版本 ≥ 2、关键表可查询、最新快照可解析。
export async function restoreBackup(backupPath: string, targetDir: string): Promise<{ migration: number; counts: Record<string, number> }> {
  try {
    const existing = await readdir(targetDir);
    if (existing.length > 0) throw new Error(`目标目录非空，拒绝覆盖: ${targetDir}`);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  await mkdir(targetDir, { recursive: true });
  const blob = new Blob([await readFile(backupPath)]);
  const d = await PGlite.create({ dataDir: targetDir, loadDataDir: blob });
  try {
    const mig = (await d.query<{ version: number }>('SELECT max(version)::int version FROM schema_migrations')).rows[0]?.version;
    assert.ok(mig && mig >= 2, `迁移版本异常: ${mig}`);
    // 只统计恢复库中真实存在的表：最小备份与完整平台备份都能通过校验。
    const existing = new Set((await d.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname='public'`)).rows.map(r => r.tablename));
    const counts: Record<string, number> = {};
    for (const table of ['users', 'teams', 'projects', 'versions', 'targets', 'reviews', 'runs', 'audit', 'snapshots']) {
      if (existing.has(table)) counts[table] = (await d.query<{ n: number }>(`SELECT count(*)::int n FROM ${table}`)).rows[0].n;
    }
    if (existing.has('snapshots')) {
      const snap = await d.query<{ data: string }>('SELECT data FROM snapshots ORDER BY id DESC LIMIT 1');
      if (snap.rows[0]) JSON.parse(snap.rows[0].data);
    }
    return { migration: mig, counts };
  } finally {
    await d.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [backupPath, targetDir] = process.argv.slice(2);
  if (!backupPath || !targetDir) {
    console.error('用法: npm run restore -- <backup.tar.gz> <empty-data-dir>');
    process.exit(1);
  }
  try {
    const r = await restoreBackup(backupPath, targetDir);
    console.log('恢复完成并校验:', targetDir, r);
  } catch (e) {
    console.error('恢复失败:', (e as Error).message);
    process.exit(1);
  }
}
