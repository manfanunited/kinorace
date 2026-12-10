import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const newToken = () => randomBytes(32).toString('base64url');
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export const validToken = (token: unknown): token is string =>
  typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

export function loadCredentials(directory: string, reset: boolean, existingDatabase: boolean, requestedPassword?: string) {
  const keyPath = join(directory, 'invite.key');
  const passwordPath = join(directory, 'admin.hash');
  if (!existsSync(keyPath)) {
    if (existingDatabase) throw new Error('Восстановите файл invite.key для существующей базы.');
    writeFileSync(keyPath, randomBytes(32), { flag: 'wx', mode: 0o600 });
  }
  const key = readFileSync(keyPath);
  if (key.length !== 32) throw new Error('Некорректный invite.key.');

  if (reset || !existsSync(passwordPath)) {
    const password = requestedPassword ?? randomBytes(18).toString('base64url');
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(password, salt, 64).toString('hex');
    writeFileSync(passwordPath, `${salt}:${hash}`, { mode: 0o600, flag: reset ? 'w' : 'wx' });
    console.log(requestedPassword
      ? 'Пароль локальной админки обновлён.'
      : `Пароль локальной админки (показывается один раз): ${password}`);
  }
  const [salt, hash] = readFileSync(passwordPath, 'utf8').trim().split(':');
  const expected = Buffer.from(hash, 'hex');
  if (!salt || expected.length !== 64) throw new Error('Некорректный admin.hash.');

  return {
    verifyPassword(password: string) {
      return timingSafeEqual(expected, scryptSync(password, salt, expected.length));
    },
    encryptToken(token: string) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
    },
    decryptToken(value: string) {
      const data = Buffer.from(value, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
      decipher.setAuthTag(data.subarray(12, 28));
      return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
    },
  };
}
