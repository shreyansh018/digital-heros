import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/server';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0', Vary: 'Cookie' };

export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({ user }, { headers: NO_STORE });
}
