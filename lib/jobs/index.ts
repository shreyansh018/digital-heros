import { and, eq, lte } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { jobs } from '@/lib/db/schema';

export async function enqueueJob(type: string, payload: Record<string, unknown>, runAfter = new Date()) {
  const db = getDb();
  const [job] = await db.insert(jobs).values({ type, payload, runAfter, status: 'queued' }).returning();
  return job;
}

export async function claimNextJob() {
  const db = getDb();
  const [job] = await db.select().from(jobs).where(and(eq(jobs.status, 'queued'), lte(jobs.runAfter, new Date()))).orderBy(jobs.createdAt).limit(1);
  if (!job) return null;
  const [claimed] = await db.update(jobs).set({ status: 'processing', lockedAt: new Date(), attempts: job.attempts + 1, updatedAt: new Date() })
    .where(and(eq(jobs.id, job.id), eq(jobs.status, 'queued'))).returning();
  return claimed || null;
}

export async function completeJob(id: string, result: Record<string, unknown>) {
  const db = getDb();
  await db.update(jobs).set({ status: 'completed', result, completedAt: new Date(), updatedAt: new Date() }).where(eq(jobs.id, id));
}

export async function failJob(id: string, error: string, attempts: number, maxAttempts: number) {
  const db = getDb();
  const status = attempts >= maxAttempts ? 'failed' : 'queued';
  const runAfter = new Date(Date.now() + Math.min(60000, attempts * 5000));
  await db.update(jobs).set({ status, error, runAfter, lockedAt: null, updatedAt: new Date() }).where(eq(jobs.id, id));
}
