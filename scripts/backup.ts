import { mkdir,writeFile } from 'node:fs/promises';
import { db } from '../lib/db';
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
// Run only while the web server is stopped: PGlite is a single-process database.
const d=await db();
await mkdir('backups',{recursive:true});
const name=`backups/platform-${new Date().toISOString().replaceAll(':','-')}.tar.gz`;
const blob=await d.dumpDataDir();
await writeFile(name,Buffer.from(await blob.arrayBuffer()));
const restored=await PGlite.create({loadDataDir:blob});
const counts:Record<string,number>={};
for(const table of ['users','teams','projects','versions','targets','reviews','runs','audit']) {
  const before=(await d.query<{n:number}>(`SELECT count(*)::int n FROM ${table}`)).rows[0].n;
  const after=(await restored.query<{n:number}>(`SELECT count(*)::int n FROM ${table}`)).rows[0].n;
  assert.equal(after,before,`${table}恢复数量一致`);counts[table]=after;
}
await restored.close();
await writeFile(name+'.verification.json',JSON.stringify({verifiedAt:new Date().toISOString(),counts},null,2));
await d.close();
console.log('备份已写入并在隔离实例验证：'+name,counts);
