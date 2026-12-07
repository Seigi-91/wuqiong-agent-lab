import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const PREFIX = 'v1';

export class CredentialKeyError extends Error {
  constructor() { super('CREDENTIAL_ENCRYPTION_KEY_MISSING'); this.name = 'CredentialKeyError'; }
}

function key(): Buffer {
  const raw = process.env.CREDENTIAL_ENCRYPTION_KEY || '';
  if (!raw) throw new CredentialKeyError();
  let buf: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) buf = Buffer.from(raw, 'hex');
  else buf = Buffer.from(raw, 'base64');
  if (buf.length !== 32) throw new CredentialKeyError();
  return buf;
}

export function encryptionAvailable(): boolean {
  try { key(); return true; } catch { return false; }
}

// AES-256-GCM。输出格式：v1.<iv>.<tag>.<ciphertext>，各段 base64。
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join('.');
}

export function decryptSecret(payload: string): string {
  const [version, iv, tag, ciphertext] = payload.split('.');
  if (version !== PREFIX || !iv || !tag || !ciphertext) throw new Error('密文格式无效');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

export function maskKey(value: string): string {
  if (!value) return '';
  const tail = value.slice(-4);
  return `••••${tail}`;
}

export function hintFromCipher(payload: string): string {
  try { return maskKey(decryptSecret(payload)); } catch { return '••••'; }
}
