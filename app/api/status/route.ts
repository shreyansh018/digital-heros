import { NextResponse } from 'next/server';
import { hasDatabase, hasFirebaseAdmin, hasRazorpay, hasResend, hasSupabaseStorage } from '@/lib/env';
import { getDb } from '@/lib/db';
import { sql } from 'drizzle-orm';

export async function GET() {
  const checks: any = {
    env: {
      database: hasDatabase(),
      firebaseAdmin: hasFirebaseAdmin(),
      supabaseStorage: hasSupabaseStorage(),
      razorpay: hasRazorpay(),
      resend: hasResend(),
      razorpayMode: process.env.RAZORPAY_MODE || 'test',
    },
    db: { ok: false, error: null as string | null },
  };
  if (hasDatabase()) {
    try { const db = getDb(); await db.execute(sql`select 1`); checks.db.ok = true; }
    catch (e: any) { checks.db.error = e?.message || 'DB error'; }
  }
  const ready = checks.env.database && checks.env.firebaseAdmin && checks.db.ok;
  return NextResponse.json({ ready, checks });
}
