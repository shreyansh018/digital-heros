import { cookies } from 'next/headers';
import { createHmac, timingSafeEqual } from 'crypto';
import { getServerEnv } from '@/lib/env';
import { LEGACY_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME } from '@/lib/auth/constants';

const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

type SessionPayload = { uid: string; iat: number; exp: number };

function b64url(input: string | Buffer) { return Buffer.from(input).toString('base64url'); }
function unb64url(input: string) { return Buffer.from(input, 'base64url').toString('utf8'); }

function sign(data: string, secret: string) {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function createSessionToken(uid: string) {
  const env = getServerEnv();
  const iat = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = { uid, iat, exp: iat + MAX_AGE };
  const body = b64url(JSON.stringify(payload));
  const sig = sign(body, env.SESSION_SECRET);
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const env = getServerEnv();
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = sign(body, env.SESSION_SECRET);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(unb64url(body)) as SessionPayload;
    if (!payload.uid || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}

export async function setSessionCookie(uid: string) {
  const token = createSessionToken(uid);
  const jar = await cookies();
  jar.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 0,
  };
  jar.set(SESSION_COOKIE_NAME, '', options);
  jar.set(LEGACY_SESSION_COOKIE_NAME, '', options);
}

export async function getSessionCookie() {
  const jar = await cookies();
  return jar.get(SESSION_COOKIE_NAME)?.value;
}
