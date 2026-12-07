import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

// 仅演示模式允许访问 localhost（用于本机 Ollama 等自建模型）；正式环境一律拒绝本地与私网。
function allowLocal() {
  return process.env.APP_MODE === 'demo';
}

function isPrivateIpv4(address: string) {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127);
}

function isPrivateIp(address: string) {
  const version = isIP(address);
  if (version === 4) return isPrivateIpv4(address);
  if (version !== 6) return true;
  const value = address.toLowerCase();
  if (value === '::' || value === '::1') return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value);
  if (mapped) return isPrivateIpv4(mapped[1]);
  // fe80::/10 链路本地与 fc00::/7 唯一本地地址
  return /^fe[89ab]/.test(value) || /^f[cd]/.test(value);
}

// 对模型接口地址做基础校验与 DNS 私网拦截，防止把服务端当成内网探针。
export async function assertSafeOutboundUrl(raw: string) {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { throw new Error('MODEL_URL_INVALID'); }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const local = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  const httpOk = url.protocol === 'http:' && local && allowLocal();
  if (url.protocol !== 'https:' && !httpOk) throw new Error('MODEL_URL_INSECURE');
  if (url.username || url.password || url.search || url.hash) throw new Error('MODEL_URL_INVALID');
  if (local) {
    if (!allowLocal()) throw new Error('MODEL_HOST_PRIVATE');
    return url;
  }
  if (isIP(hostname)) {
    if (isPrivateIp(hostname)) throw new Error('MODEL_HOST_PRIVATE');
    return url;
  }
  let addresses: Array<{ address: string }>;
  try { addresses = await lookup(hostname, { all: true, verbatim: true }); } catch { throw new Error('MODEL_HOST_UNRESOLVED'); }
  if (!addresses.length) throw new Error('MODEL_HOST_UNRESOLVED');
  if (addresses.some(a => isPrivateIp(a.address))) throw new Error('MODEL_HOST_PRIVATE');
  return url;
}
