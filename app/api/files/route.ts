import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { apiError, requireUser } from '@/lib/auth/server';
import { getDb } from '@/lib/db';
import { files, orders } from '@/lib/db/schema';
import { canAccessFileKind, canAccessOrder } from '@/lib/rbac';
import { createSignedDownloadUrl } from '@/lib/storage';

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const orderId = new URL(req.url).searchParams.get('orderId');
    if (!orderId) return NextResponse.json({ error: 'orderId is required' }, { status: 400 });

    const db = getDb();
    const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId) });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    if (!canAccessOrder(user, order)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const rows = (await db.select().from(files).where(eq(files.orderId, orderId)))
      .filter((file) => canAccessFileKind(user, file.kind));
    const withUrls = await Promise.all(
      rows.map(async (f) => {
        try {
          const url = await createSignedDownloadUrl(f.bucket, f.path, 60 * 10);
          return { ...f, url };
        } catch {
          return { ...f, url: null };
        }
      }),
    );

    return NextResponse.json({ files: withUrls });
  } catch (e) {
    return apiError(e);
  }
}
