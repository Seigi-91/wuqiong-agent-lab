import { difyConfig } from '../lib/dify';
try {
  const {base,key}=difyConfig();
  const response=await fetch(`${base}/info`,{headers:{Authorization:`Bearer ${key}`},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok) throw new Error(`服务返回 HTTP ${response.status}，请检查地址、应用密钥与网络。`);
  const info=await response.json();
  if(!['chat','advanced-chat','agent-chat'].includes(info.mode)) throw new Error('当前应用不是支持的 Chatbot/Chatflow，请检查应用类型。');
  console.log('Dify 连接成功；应用类型：'+info.mode+'。请在作品详情页进行实际对话验收。');
} catch(error) {
  const code=error instanceof Error?error.message:'';
  const safe:Record<string,string>={DIFY_NOT_CONFIGURED:'请填写 DIFY_BASE_URL 和 DIFY_API_KEY。',DIFY_INVALID_URL:'API 地址格式错误；远程服务需 HTTPS，本机允许 HTTP。',DIFY_CHAT_REQUIRED:'请设置 DIFY_APP_TYPE=chat。',DIFY_INVALID_INPUTS:'DIFY_INPUTS_JSON 不是有效 JSON 对象。'};
  console.error(safe[code] || (code.startsWith('服务返回') || code.startsWith('当前应用') ? code : '连接失败，请检查网络、证书与服务状态。'));
  process.exitCode=1;
}
