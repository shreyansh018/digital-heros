import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth/session';

export async function POST(req: Request) {
  await clearSessionCookie();
  const url = new URL('/login', req.url);
  return NextResponse.redirect(url, 303);
}

export async function GET(req: Request) {
  await clearSessionCookie();
  const url = new URL('/', req.url);
  return NextResponse.redirect(url, 303);
}
