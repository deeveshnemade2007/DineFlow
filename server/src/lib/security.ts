import crypto from 'node:crypto';
import { env } from '../config/env.js';

export function generateQrTokenAndSignature(restaurantId: string, tableId: string, version: number) {
  const token = crypto.randomBytes(18).toString('base64url');
  const payload = `${restaurantId}:${tableId}:${version}:${token}`;
  const signature = crypto
    .createHmac('sha256', env.QR_HMAC_SECRET)
    .update(payload)
    .digest('hex');
  return { token, signature };
}

export function verifyQrSignature(restaurantId: string, tableId: string, version: number, token: string, signature: string): boolean {
  const payload = `${restaurantId}:${tableId}:${version}:${token}`;
  const expected = crypto
    .createHmac('sha256', env.QR_HMAC_SECRET)
    .update(payload)
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signature, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function generateOpaqueToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateCode(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
