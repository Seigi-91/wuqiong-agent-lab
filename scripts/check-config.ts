import { validateConfig } from '../lib/config';

const problems = validateConfig();
if (problems.length > 0) {
  console.error('配置校验未通过：');
  for (const p of problems) console.error(' - ' + p);
  process.exit(1);
}
console.log('配置校验通过。');
