import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { apiError, requireUser } from '@/lib/auth/server';
import { getDb } from '@/lib/db';
import { files, orders } from '@/lib/db/schema';
import { hasRole, canAccessFileKind, canAccessOrder } from '@/lib/rbac';
import { createSignedDownloadUrl } from '@/lib/storage';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const db = getDb();
    const file = await db.query.files.findFirst({ where: eq(files.id, id) });
    if (!file) return NextResponse.json({ error: 'File not found' }, { status: 404 });
    if (!canAccessFileKind(user, file.kind)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (file.orderId) {
      const order = await db.query.orders.findFirst({ where: eq(orders.id, file.orderId) });
      if (!order || !canAccessOrder(user, order)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    } else if (file.ownerId !== user.id && !hasRole(user, 'admin')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const url = await createSignedDownloadUrl(file.bucket, file.path, 60 * 10);
    return NextResponse.json({ file: { ...file, url } });
  } catch (e) {
    return apiError(e);
  }
}
