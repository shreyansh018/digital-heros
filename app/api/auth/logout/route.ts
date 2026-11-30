import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0', Vary: 'Cookie' };

export async function POST(req: Request) {
  await clearSessionCookie();
  const url = new URL('/login', req.url);
  return NextResponse.redirect(url, { status: 303, headers: NO_STORE });
}

export async function GET(req: Request) {
  await clearSessionCookie();
  const url = new URL('/', req.url);
  return NextResponse.redirect(url, { status: 303, headers: NO_STORE });
}
