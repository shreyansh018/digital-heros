import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, requireUser } from '@/lib/auth/server';
import { saveDesign, getDesignForOrder } from '@/lib/designs/service';
import { designDocumentSchema } from '@/lib/designs/types';
import { canAccessOrder } from '@/lib/rbac';
import { getDb } from '@/lib/db';
import { orders } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';

const saveSchema = z.object({
  orderId: z.string().uuid().optional(),
  designDocumentId: z.string().uuid().optional(),
  title: z.string().min(1).max(160).optional(),
  document: designDocumentSchema,
});

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const orderId = new URL(req.url).searchParams.get('orderId');
    if (!orderId) return NextResponse.json({ error: 'orderId is required' }, { status: 400 });
    const order = await getDb().query.orders.findFirst({ where: eq(orders.id, orderId) });
    if (!order || !canAccessOrder(user, order)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const design = await getDesignForOrder(orderId);
    if (!design) return NextResponse.json({ design: null });

    return NextResponse.json({
      design: {
        id: design.document.id,
        title: design.document.title,
        currentVersion: design.document.currentVersion,
        document: design.document.documentJson,
      },
      versions: design.versions.map((v) => ({
        id: v.id,
        version: v.version,
        createdAt: v.createdAt,
        previewPath: v.previewPath,
      })),
    });
  } catch (e) {
    return apiError(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const input = saveSchema.parse(await req.json());
    const result = await saveDesign({ actor: user, ...input });
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
