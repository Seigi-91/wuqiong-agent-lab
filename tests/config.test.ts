import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig } from '../lib/config';

const ALL_KEYS = ['APP_MODE', 'AUTH_SECRET', 'APP_URL', 'AGENT_PROVIDER', 'DIFY_BASE_URL', 'DIFY_API_KEY', 'DIFY_APP_TYPE', 'DIFY_PROJECT_ID', 'DIFY_INPUTS_JSON', 'DAILY_RUN_LIMIT', 'MAX_CONCURRENT_RUNS', 'RUN_TIMEOUT_MS'];

function withEnv(overrides: Record<string, string | undefined>, fn: () => void) {
  const saved: Record<string, string | undefined> = {};
  for (const k of ALL_KEYS) saved[k] = process.env[k];
  try {
    for (const k of ALL_KEYS) delete process.env[k];
    for (const [k, v] of Object.entries(overrides)) {
      if (v !== undefined) process.env[k] = v;
    }
    fn();
  } finally {
    for (const k of ALL_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

const OK = { APP_MODE: 'demo', AUTH_SECRET: 'x'.repeat(32), APP_URL: 'http://localhost:3000', AGENT_PROVIDER: 'mock' };

test('合法 demo 配置无问题', () => {
  withEnv(OK, () => assert.deepEqual(validateConfig(), []));
});

test('APP_MODE 非法被报告', () => {
  withEnv({ ...OK, APP_MODE: 'staging' }, () => assert.ok(validateConfig().some(p => p.includes('APP_MODE'))));
});

test('AUTH_SECRET 过短被报告', () => {
  withEnv({ ...OK, AUTH_SECRET: 'short' }, () => assert.ok(validateConfig().some(p => p.includes('AUTH_SECRET'))));
});

test('演示模式公网 URL 被拒绝', () => {
  withEnv({ ...OK, APP_URL: 'https://agent.example.com' }, () => assert.ok(validateConfig().some(p => p.includes('演示模式'))));
});

test('正式模式 localhost 被拒绝', () => {
  withEnv({ ...OK, APP_MODE: 'real', APP_URL: 'http://localhost:3000' }, () => assert.ok(validateConfig().some(p => p.includes('正式模式 APP_URL'))));
});

test('额度参数非法被报告', () => {
  withEnv({ ...OK, RUN_TIMEOUT_MS: '100' }, () => assert.ok(validateConfig().some(p => p.includes('RUN_TIMEOUT_MS'))));
  withEnv({ ...OK, DAILY_RUN_LIMIT: '0' }, () => assert.ok(validateConfig().some(p => p.includes('DAILY_RUN_LIMIT'))));
});

test('dify 缺地址与密钥被报告', () => {
  withEnv({ ...OK, AGENT_PROVIDER: 'dify', DIFY_PROJECT_ID: 'p1' }, () => {
    const ps = validateConfig();
    assert.ok(ps.some(p => p.includes('DIFY_BASE_URL')), JSON.stringify(ps));
  });
});

test('dify http 私网地址被报告（与运行时 difyConfig 同源）', () => {
  withEnv({ ...OK, AGENT_PROVIDER: 'dify', DIFY_PROJECT_ID: 'p1', DIFY_BASE_URL: 'http://192.168.1.10/v1', DIFY_API_KEY: 'secret', DIFY_APP_TYPE: 'chat' }, () => {
    const ps = validateConfig();
    assert.ok(ps.some(p => p.includes('DIFY_BASE_URL')), JSON.stringify(ps));
  });
});

test('dify 非 chat 类型被报告', () => {
  withEnv({ ...OK, AGENT_PROVIDER: 'dify', DIFY_PROJECT_ID: 'p1', DIFY_BASE_URL: 'https://dify.example.com/v1', DIFY_API_KEY: 'secret', DIFY_APP_TYPE: 'workflow' }, () => {
    assert.ok(validateConfig().some(p => p.includes('DIFY_APP_TYPE')));
  });
});
