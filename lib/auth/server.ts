import { cache } from 'react';
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { users, userRoles } from '@/lib/db/schema';
import { getSessionCookie, verifySessionToken } from '@/lib/auth/session';
import { ensureCustomerRole, getUserWithRolesByFirebaseUid, type SessionUser } from '@/lib/rbac';

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  try {
    const token = await getSessionCookie();
    const payload = verifySessionToken(token);
    if (!payload) return null;
    if (!process.env.DATABASE_URL) return null;
    const user = await getUserWithRolesByFirebaseUid(payload.uid);
    return user?.status === 'active' ? user : null;
  } catch {
    return null;
  }
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    const err = new Error('Unauthorized');
    (err as any).status = 401;
    throw err;
  }
  return user;
}

export async function upsertFirebaseUser(args: { firebaseUid: string; email: string; name?: string; emailVerified?: boolean }) {
  const db = getDb();
  const existing = await db.query.users.findFirst({ where: eq(users.firebaseUid, args.firebaseUid) });
  if (existing) {
    await db.update(users).set({ email: args.email, name: args.name ?? existing.name, emailVerified: !!args.emailVerified, updatedAt: new Date() }).where(eq(users.id, existing.id));
    const roles = await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, existing.id));
    // Staff accounts must not silently acquire customer-only capabilities on
    // every login. Legacy customer accounts still receive the default role.
    if (!roles.some(({ role }) => role === 'admin' || role === 'designer' || role === 'production')) {
      await ensureCustomerRole(existing.id);
    }
    return existing.id;
  }
  const [created] = await db.insert(users).values({
    firebaseUid: args.firebaseUid,
    email: args.email,
    name: args.name ?? args.email.split('@')[0],
    emailVerified: !!args.emailVerified,
  }).returning({ id: users.id });
  await ensureCustomerRole(created.id);
  return created.id;
}

export function apiError(error: unknown) {
  const status = typeof (error as any)?.status === 'number' ? (error as any).status : 500;
  const message = error instanceof Error ? error.message : 'Internal server error';
  console.error('[api]', message, error);
  return NextResponse.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
}
