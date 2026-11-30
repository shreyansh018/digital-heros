import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { users, userRoles } from '@/lib/db/schema';
import type { Role, SessionUser } from './shared';
export * from './shared';

export async function getUserWithRolesByFirebaseUid(firebaseUid: string): Promise<SessionUser | null> {
  const db = getDb();
  const row = await db.query.users.findFirst({ where: eq(users.firebaseUid, firebaseUid) });
  if (!row) return null;
  const roles = await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, row.id));
  return {
    id: row.id,
    firebaseUid: row.firebaseUid,
    email: row.email,
    name: row.name,
    emailVerified: row.emailVerified,
    status: row.status,
    roles: roles.map((r) => r.role as Role),
  };
}

export async function getUserWithRolesById(userId: string): Promise<SessionUser | null> {
  const db = getDb();
  const row = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!row) return null;
  const roles = await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, row.id));
  return { id: row.id, firebaseUid: row.firebaseUid, email: row.email, name: row.name, emailVerified: row.emailVerified, status: row.status, roles: roles.map((r) => r.role as Role) };
}

export async function assignRole(userId: string, role: Role, assignedBy?: string) {
  const db = getDb();
  await db.insert(userRoles).values({ userId, role, assignedBy }).onConflictDoNothing();
}

export async function ensureCustomerRole(userId: string) {
  await assignRole(userId, 'customer');
}
