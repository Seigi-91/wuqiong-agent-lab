import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentProfileSchema, isAgentReady, isExternalRuntime } from '../lib/agent-profile';
import { assertSafeOutboundUrl } from '../lib/net-guard';
import { chatEndpoint, modelErrorMessage } from '../lib/model-client';
import { registerCozeModel, deleteCozeModel } from '../lib/coze-model';
import type { CozeSession } from '../lib/coze-studio';
import { db, query } from '../lib/db';
import { loadUserModelApi } from '../lib/user-model-api';
import { encryptSecret, decryptSecret } from '../lib/crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('站内智能体人设校验与默认参数', () => {
  const parsed = agentProfileSchema.parse({ instructions: '你'.repeat(20), temperature: 0.6, maxTokens: 800 });
  assert.equal(parsed.greeting, '');
  assert.equal(parsed.temperature, 0.6);
  assert.throws(() => agentProfileSchema.parse({ instructions: '太短', temperature: 0.6, maxTokens: 800 }));
  assert.throws(() => agentProfileSchema.parse({ instructions: '你'.repeat(20), temperature: 2, maxTokens: 800 }));
  assert.throws(() => agentProfileSchema.parse({ instructions: '你'.repeat(20), temperature: 0.6, maxTokens: 20 }));
});

test('人设与模型连接都齐备才算就绪', () => {
  assert.equal(isAgentReady({ instructions: '你是陪练' }, { base_url: 'https://api.example.com/v1', model: 'm' }), true);
  assert.equal(isAgentReady({ instructions: '   ' }, { base_url: 'https://api.example.com/v1', model: 'm' }), false);
  assert.equal(isAgentReady({ instructions: '你是陪练' }, { base_url: '', model: 'm' }), false);
  assert.equal(isAgentReady({ instructions: '你是陪练' }, { base_url: 'https://api.example.com/v1', model: '' }), false);
  assert.equal(isAgentReady(null, null), false);
});

test('外部运行时只包含 Coze 与历史链接', () => {
  assert.equal(isExternalRuntime('coze-agent'), true);
  assert.equal(isExternalRuntime('agentverse-link'), true);
  assert.equal(isExternalRuntime('builtin-agent'), false);
  assert.equal(isExternalRuntime('mock-v1'), false);
});

test('OpenAI 兼容端点只拼接一次', () => {
  assert.equal(chatEndpoint('https://api.openai.com/v1'), 'https://api.openai.com/v1/chat/completions');
  assert.equal(chatEndpoint('https://api.openai.com/v1/'), 'https://api.openai.com/v1/chat/completions');
  assert.equal(chatEndpoint('https://gateway.example.com/v1/chat/completions'), 'https://gateway.example.com/v1/chat/completions');
});

test('模型错误码有可读提示且不含上游响应', () => {
  assert.match(modelErrorMessage('MODEL_AUTH'), /密钥/);
  assert.match(modelErrorMessage('MODEL_HOST_PRIVATE'), /内网/);
  assert.match(modelErrorMessage('UNKNOWN_CODE'), /稍后重试/);
});

test('正式环境拒绝私网、不安全协议与凭据地址', async () => {
  const previous = process.env.APP_MODE;
  process.env.APP_MODE = 'real';
  try {
    await assert.rejects(assertSafeOutboundUrl('https://10.0.0.1/v1'), /MODEL_HOST_PRIVATE/);
    await assert.rejects(assertSafeOutboundUrl('https://192.168.1.5/v1'), /MODEL_HOST_PRIVATE/);
    await assert.rejects(assertSafeOutboundUrl('https://[::1]/v1'), /MODEL_HOST_PRIVATE/);
    await assert.rejects(assertSafeOutboundUrl('http://api.openai.com/v1'), /MODEL_URL_INSECURE/);
    await assert.rejects(assertSafeOutboundUrl('https://user:pass@api.openai.com/v1'), /MODEL_URL_INVALID/);
    await assert.rejects(assertSafeOutboundUrl('https://api.openai.com/v1?key=1'), /MODEL_URL_INVALID/);
    const url = await assertSafeOutboundUrl('https://1.1.1.1/v1');
    assert.equal(url.hostname, '1.1.1.1');
  } finally {
    process.env.APP_MODE = previous;
  }
});

test('演示模式允许本机模型地址', async () => {
  const previous = process.env.APP_MODE;
  process.env.APP_MODE = 'demo';
  try {
    const url = await assertSafeOutboundUrl('http://localhost:11434/v1');
    assert.equal(url.hostname, 'localhost');
    assert.equal(url.port, '11434');
  } finally {
    process.env.APP_MODE = previous;
  }
});

test('扣子全局模型使用管理员会话，处理注册响应与静默删除失败', async t => {
  const state = globalThis as unknown as { wqCozeCache?: Map<string, { session: CozeSession; expiresAt: number }> };
  const previous = state.wqCozeCache;
  state.wqCozeCache = new Map([['admin', { session: { value: 'test-admin-session', maxAge: 600, cozeUserId: 'admin' }, expiresAt: Date.now() + 600_000 }]]);
  t.after(() => { state.wqCozeCache = previous; });
  const input = { baseUrl: 'https://api.example.com/v1', model: 'gpt-4o-mini', apiKey: 'test-only-key', modelClass: 1, name: 'gpt-4o-mini（同学 导入）' };

  await t.test('发送模型参数并保留字符串大整数 ID，也支持大写 ID', async child => {
    let response: Record<string, unknown> = { code: 0, id: '9223372036854775807' };
    child.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
      assert.match(String(url), /\/api\/admin\/config\/model\/create$/);
      assert.equal(init?.method, 'POST');
      assert.equal(new Headers(init?.headers).get('cookie'), 'session_key=test-admin-session');
      assert.equal(init?.cache, 'no-store');
      assert.ok(init?.signal instanceof AbortSignal);
      assert.deepEqual(JSON.parse(String(init?.body)), {
        model_class: 1, model_name: input.name,
        connection: { base_conn_info: { base_url: input.baseUrl, api_key: input.apiKey, model: input.model } }, enable_base64_url: false,
      });
      return Response.json(response);
    });
    assert.deepEqual(await registerCozeModel(input), { id: '9223372036854775807', name: input.name });
    response = { ID: 42 };
    assert.deepEqual(await registerCozeModel(input), { id: '42', name: input.name });
  });

  await t.test('业务错误、HTTP 错误、缺失 ID 与无效 JSON 均不能当作成功', async child => {
    let response = Response.json({ code: 1, msg: '模型连通性测试失败' });
    child.mock.method(globalThis, 'fetch', async () => response);
    await assert.rejects(registerCozeModel(input), /模型连通性测试失败/);
    response = Response.json({ message: '管理员权限不足' }, { status: 403 });
    await assert.rejects(registerCozeModel(input), /管理员权限不足/);
    response = Response.json({}, { status: 503 });
    await assert.rejects(registerCozeModel(input), /HTTP 503/);
    response = Response.json({ code: 0 });
    await assert.rejects(registerCozeModel(input), /未返回模型 ID/);
    response = new Response('<html>unavailable</html>', { status: 502 });
    await assert.rejects(registerCozeModel(input), /HTTP 502.*JSON/);
  });

  await t.test('网络与超时异常显示中文错误', async child => {
    let failure = new Error('fetch failed');
    child.mock.method(globalThis, 'fetch', async () => { throw failure; });
    await assert.rejects(registerCozeModel(input), /无法连接智能体工作台/);
    failure = new DOMException('timeout', 'TimeoutError');
    await assert.rejects(registerCozeModel(input), /注册超时/);
  });

  await t.test('删除发送字符串 ID，服务与网络失败均不阻断调用方', async child => {
    const mockFetch = child.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
      assert.match(String(url), /\/api\/admin\/config\/model\/delete$/);
      assert.equal(new Headers(init?.headers).get('cookie'), 'session_key=test-admin-session');
      assert.deepEqual(JSON.parse(String(init?.body)), { id: '42' });
      return Response.json({ code: 1 }, { status: 500 });
    });
    await assert.doesNotReject(deleteCozeModel('42'));
    assert.equal(mockFetch.mock.callCount(), 1);
    mockFetch.mock.mockImplementation(async () => { throw new Error('offline'); });
    await assert.doesNotReject(deleteCozeModel('42'));
  });
});

test('v10 升级保留旧密钥，默认协议为 1，重复初始化保留扣子模型关联', async () => {
  const root = await mkdtemp(join(tmpdir(), 'wuqiong-model-api-'));
  const state = globalThis as unknown as { wqDb?: ReturnType<typeof db> };
  const previousDb = state.wqDb;
  const previous = { DATA_DIR: process.env.DATA_DIR, APP_MODE: process.env.APP_MODE, APP_URL: process.env.APP_URL, CREDENTIAL_ENCRYPTION_KEY: process.env.CREDENTIAL_ENCRYPTION_KEY };
  try {
    Object.assign(process.env, { DATA_DIR: root, APP_MODE: 'demo', APP_URL: 'http://localhost:3000', CREDENTIAL_ENCRYPTION_KEY: 'ab'.repeat(32) });
    state.wqDb = undefined;
    const d = await db();
    await d.exec('ALTER TABLE user_model_apis DROP COLUMN model_class, DROP COLUMN coze_model_id, DROP COLUMN coze_model_name; DELETE FROM schema_migrations WHERE version=10;');
    const encrypted = encryptSecret('test-only-key');
    await query('INSERT INTO user_model_apis(user_id,base_url,model,api_key_enc,key_hint) VALUES($1,$2,$3,$4,$5)', ['student-a', 'https://api.example.com/v1', 'test-model', encrypted, '••••-key']);
    await d.close(); state.wqDb = undefined;
    const upgraded = await db();
    const saved = await loadUserModelApi('student-a');
    assert.equal(saved?.model_class, 1);
    assert.equal(saved?.coze_model_id, '');
    assert.equal(saved?.coze_model_name, '');
    assert.equal(saved?.api_key_enc, encrypted);
    assert.equal(decryptSecret(saved!.api_key_enc), 'test-only-key');
    assert.deepEqual(await query('SELECT version FROM schema_migrations WHERE version=10'), [{ version: 10 }]);
    await query('UPDATE user_model_apis SET model_class=19,coze_model_id=$1,coze_model_name=$2 WHERE user_id=$3', ['model-42', '已注册模型', 'student-a']);
    await upgraded.close(); state.wqDb = undefined;
    await db();
    const reopened = await loadUserModelApi('student-a');
    assert.equal(reopened?.model_class, 19);
    assert.equal(reopened?.coze_model_id, 'model-42');
    assert.equal(reopened?.coze_model_name, '已注册模型');
  } finally {
    if (state.wqDb) await (await state.wqDb).close();
    state.wqDb = previousDb;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await rm(root, { recursive: true, force: true });
  }
});
