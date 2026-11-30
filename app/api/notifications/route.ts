import { NextResponse } from 'next/server';
import { apiError, requireUser } from '@/lib/auth/server';
import { hasRole } from '@/lib/rbac';
import { getDb } from '@/lib/db';
import { notifications } from '@/lib/db/schema';
import { eq, desc } from 'drizzle-orm';

export async function GET() {
  try {
    const user = await requireUser();
    const db = getDb();
    const rows = hasRole(user, 'admin')
      ? await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(100)
      : await db.select().from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.createdAt)).limit(100);
    return NextResponse.json({ notifications: rows.map((n) => ({ ...n, read: !!n.readAt })) });
  } catch (e) { return apiError(e); }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json().catch(() => ({}));
    const db = getDb();

    if (body.all === true) {
      await db.update(notifications).set({ readAt: new Date() }).where(eq(notifications.userId, user.id));
      return NextResponse.json({ ok: true });
    }

    const id = String(body.id || '');
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
    const [row] = await db.select().from(notifications).where(eq(notifications.id, id));
    if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (row.userId !== user.id && !hasRole(user, 'admin')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const [updated] = await db.update(notifications).set({ readAt: new Date() }).where(eq(notifications.id, id)).returning();
    return NextResponse.json({ notification: { ...updated, read: !!updated.readAt } });
  } catch (e) { return apiError(e); }
}
