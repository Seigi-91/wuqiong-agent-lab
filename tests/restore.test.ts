import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { restoreBackup } from '../scripts/restore';

async function tempRoot(prefix: string) {
  return mkdtemp(join(tmpdir(), prefix));
}

test('备份恢复到空目录后可在磁盘库查询原记录', async () => {
  const root = await tempRoot('wuqiong-restore-');
  try {
    const srcDir = join(root, 'src');
    const d = await PGlite.create({ dataDir: srcDir });
    await d.exec('CREATE TABLE schema_migrations(version int primary key); INSERT INTO schema_migrations VALUES (2); CREATE TABLE evidence(id int primary key, value text);');
    await d.query('INSERT INTO evidence VALUES ($1,$2)', [1, '可复核记录']);
    const dump = await d.dumpDataDir();
    await d.close();

    const backupPath = join(root, 'backup.tar.gz');
    await writeFile(backupPath, Buffer.from(await dump.arrayBuffer()));

    const targetDir = join(root, 'restored');
    const r = await restoreBackup(backupPath, targetDir);
    assert.equal(r.migration, 2);

    // 重新打开落盘的目标库，确认数据真的写入磁盘而非仅内存
    const q = await PGlite.create({ dataDir: targetDir });
    assert.deepEqual((await q.query('SELECT * FROM evidence')).rows, [{ id: 1, value: '可复核记录' }]);
    await q.close();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('拒绝恢复到非空目录（防覆盖运行中数据）', async () => {
  const root = await tempRoot('wuqiong-restore-busy-');
  try {
    const target = join(root, 'occupied');
    await mkdir(target, { recursive: true });
    await writeFile(join(target, 'keep.txt'), 'do-not-overwrite');
    await assert.rejects(restoreBackup(join(root, 'does-not-matter.tar.gz'), target), /非空/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
