import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { encryptionAvailable } from '@/lib/crypto';
import { loadUserModelApi } from '@/lib/user-model-api';
import { ModelApiSettings } from '@/components/model-api-settings';

export const dynamic = 'force-dynamic';
export default async function ModelApiPage() {
  const u = await currentUser();
  if (!u) return <section className="wrap page-section empty"><h1>我的模型 API</h1><p>登录后导入你自己的 OpenAI 兼容模型接口。</p><Link href="/login" className="button secondary">去登录</Link></section>;
  const api = await loadUserModelApi(u.id);
  return <section className="wrap page-section"><Link className="back-link" href="/studio">← 返回创作工作台</Link><div className="eyebrow muted">MY MODEL API</div><h1 className="page-title">我的模型 API</h1><p className="page-desc">导入一次，平台会把它注册为智能体工作台的可用模型；搭建智能体时选择它，发布后同学在作品页直接对话。</p><ModelApiSettings initial={api ? { provider: api.provider, baseUrl: api.base_url, model: api.model, keyHint: api.key_hint, updatedAt: api.updated_at, modelClass: api.model_class, cozeModelName: api.coze_model_name } : null} encryptionAvailable={encryptionAvailable()} /></section>;
}
