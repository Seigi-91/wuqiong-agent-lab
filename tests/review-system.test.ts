import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tracks } from '../lib/catalog';
import { rubricFor, starsToScore, validateStars } from '../lib/rubrics';
import { combineInitial, combineFinal, defaultWeights } from '../lib/scores';
import { scoreProject } from '../lib/review-agent';
import { validateCozeUrl } from '../lib/external-links';
import { encryptSecret, decryptSecret, maskKey } from '../lib/crypto';

test('赛道收敛为问学与知行两条', () => {
  assert.deepEqual(tracks.map(t => t.id), ['learn', 'life']);
  assert.deepEqual(tracks.map(t => t.name), ['问学', '知行']);
  assert.ok(tracks[0].courses.includes('离散数学'));
});

test('星数校验只接受 1—5 的整数', () => {
  assert.deepEqual(validateStars([1, 3, 5, 2]), [1, 3, 5, 2]);
  assert.throws(() => validateStars([0, 3, 3, 3]));
  assert.throws(() => validateStars([1, 2, 3, 6]));
  assert.throws(() => validateStars([1, 2, 3]));
  assert.throws(() => validateStars([1, 2, 3, 3.5]));
});

test('星数折算为百分制且与赛道权重一致', () => {
  assert.equal(starsToScore([5, 5, 5, 5], rubricFor('learn')), 100);
  assert.equal(starsToScore([1, 1, 1, 1], rubricFor('life')), 20);
  const mixed = starsToScore([5, 3, 2, 4], rubricFor('learn'));
  assert.ok(mixed > 50 && mixed < 90);
});

test('初审与复审合成遵守权重，样本不足不静默补零', () => {
  const w = defaultWeights();
  assert.equal(combineInitial(80, 60, w).score, 72);
  const sparse = combineInitial(null, 66.4, w);
  assert.equal(sparse.score, 66.4);
  assert.ok(sparse.flags.includes('public_insufficient'));
  assert.equal(combineFinal(72, 80, w), 76.8);
  assert.equal(combineFinal(null, 80, w), null);
});

test('评审 Agent 输出确定、四维且落在区间内', () => {
  const input = {
    project: {
      id: 'p', track: 'learn', title: '离散数学陪练',
      summary: '按章节拆解证明步骤', scenario: '学生追问归纳法步骤，提供自测与追问',
      example: '如何用数学归纳法证明 1+3+…+(2n-1)=n²？请给出步骤与常见错误。',
      limitations: '不覆盖图论证明，复杂符号可能识别错误', sources: '离散数学讲义第三章，2026 版',
      workflow: { nodes: [1, 2, 3, 4] },
    },
    stats: { validReviews: 4, trials: 6, failedRuns: 1, completedTrials: 5 },
    comments: ['有一次符号写错了'],
  };
  const a = scoreProject(input), b = scoreProject(input);
  assert.deepEqual(a, b);
  assert.equal(a.dimensions.length, 4);
  assert.equal(a.rubricVersion, 'learn-v1');
  assert.ok(a.total >= 0 && a.total <= 100);
  assert.ok(a.confidence > 0.5 && a.confidence <= 0.95);
  assert.ok(a.dimensions.every(d => d.stars >= 1 && d.stars <= 5));
  assert.ok(a.evidence.length >= 4);
});

test('知行赛道按流程与隐私维度评分', () => {
  const r = scoreProject({
    project: {
      id: 'q', track: 'life', title: '材料清单核对', summary: '核对奖学金材料',
      scenario: '输入通知，输出材料清单与截止时间', example: '需提交成绩单、个人陈述与推荐信，下周三17:00截止。',
      limitations: '仅核对文本，不代办事；个人信息默认脱敏', sources: '虚构通知样例',
      workflow: null,
    },
    stats: { validReviews: 0, trials: 0, failedRuns: 0, completedTrials: 0 },
  });
  assert.equal(r.rubricVersion, 'life-v1');
  assert.deepEqual(r.dimensions.map(d => d.key), ['accuracy', 'flow', 'privacy', 'reuse']);
});

test('Coze 链接只接受作品地址，拒绝控制台、明文与凭据参数', () => {
  assert.equal(validateCozeUrl('https://www.coze.cn/store/bot/123456'), 'https://www.coze.cn/store/bot/123456');
  assert.equal(validateCozeUrl('https://www.coze.com/bot/abc'), 'https://www.coze.com/bot/abc');
  assert.throws(() => validateCozeUrl('http://www.coze.cn/store/bot/1'));
  assert.throws(() => validateCozeUrl('https://www.coze.cn/space/1/bot/2'));
  assert.throws(() => validateCozeUrl('https://www.coze.cn/store/bot/1?token=abc'));
  assert.throws(() => validateCozeUrl('https://evil.example.com/store/bot/1'));
  assert.throws(() => validateCozeUrl('https://www.coze.cn/'));
});

test('模型密钥加密往返且掩码只露末四位', () => {
  process.env.CREDENTIAL_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  const secret = 'sk-test-1234567890abcd';
  const enc = encryptSecret(secret);
  assert.notEqual(enc, secret);
  assert.equal(decryptSecret(enc), secret);
  assert.equal(maskKey(secret), '••••abcd');
});
