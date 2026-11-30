import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/auth/constants';

const PROTECTED_PREFIXES = ['/account', '/admin', '/designer', '/designs', '/notifications', '/production'];
const ROLE_RULES: Array<{ prefix: string; roles: string[] }> = [
  { prefix: '/admin', roles: ['admin'] },
  { prefix: '/production', roles: ['production', 'admin'] },
];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'));
  if (!isProtected) return NextResponse.next();

  const session = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!session) {
    const url = new URL('/login', req.url);
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  }

  // Lightweight check only; full verification/RBAC happens in server handlers/pages.
  return NextResponse.next();
}

export const config = {
  matcher: ['/account/:path*', '/admin/:path*', '/designer/:path*', '/designs/:path*', '/notifications/:path*', '/production/:path*'],
};
