import { NextResponse } from 'next/server';
import { runJobs } from '@/lib/jobs/process';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

/**
 * Bounded background-job drain, intended for a scheduler (Vercel Cron or any
 * external minute-level pinger). Requires CRON_SECRET so the endpoint can never
 * be used to burn render capacity anonymously.
 */
async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: 'CRON_SECRET is not configured; use `npm run worker` instead.' },
      { status: 503 },
    );
  }

  const authorization = request.headers.get('authorization');
  const headerSecret = request.headers.get('x-cron-secret');
  if (authorization !== `Bearer ${secret}` && headerSecret !== secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const requested = Number(new URL(request.url).searchParams.get('max') ?? 3);
  const max = Number.isFinite(requested) ? Math.min(Math.max(Math.trunc(requested), 1), 5) : 3;
  const summary = await runJobs(max);
  return NextResponse.json({ ok: true, ...summary });
}

export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}
