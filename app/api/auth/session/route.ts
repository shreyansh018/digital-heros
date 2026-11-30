import { NextResponse } from 'next/server';
import { sessionSchema } from '@/lib/validation';
import { verifyFirebaseIdToken } from '@/lib/auth/firebase-admin';
import { upsertFirebaseUser } from '@/lib/auth/server';
import { setSessionCookie } from '@/lib/auth/session';
import { apiError } from '@/lib/auth/server';
import { getUserWithRolesByFirebaseUid } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0', Vary: 'Cookie' };

function safeNext(value: string | null, requestUrl: string) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return '/account';
  }

  try {
    const decoded = decodeURIComponent(value);
    if (
      !decoded.startsWith('/') ||
      decoded.startsWith('//') ||
      decoded.includes('\\') ||
      /[\u0000-\u001F\u007F]/.test(decoded)
    ) {
      return '/account';
    }
    const requestOrigin = new URL(requestUrl);
    const parsed = new URL(decoded, requestOrigin);
    if (parsed.origin !== requestOrigin.origin) return '/account';
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/account';
  }
}

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get('content-type') || '';
    const body = contentType.includes('application/json')
      ? await req.json()
      : Object.fromEntries((await req.formData()).entries());
    const { idToken } = sessionSchema.parse(body);
    const decoded = await verifyFirebaseIdToken(idToken);
    if (!decoded.email_verified) {
      throw Object.assign(new Error('Please verify your email before signing in.'), { status: 403 });
    }
    await upsertFirebaseUser({
      firebaseUid: decoded.uid,
      email: decoded.email || '',
      name: (decoded.name as string) || decoded.email?.split('@')[0] || 'User',
      emailVerified: !!decoded.email_verified,
    });
    await setSessionCookie(decoded.uid);
    const user = await getUserWithRolesByFirebaseUid(decoded.uid);
    if (!contentType.includes('application/json')) {
      return NextResponse.redirect(
        new URL(safeNext(new URL(req.url).searchParams.get('next'), req.url), req.url),
        { status: 303, headers: NO_STORE },
      );
    }
    return NextResponse.json({ user }, { headers: NO_STORE });
  } catch (e) { return apiError(e); }
}
