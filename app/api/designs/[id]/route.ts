import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, requireUser } from '@/lib/auth/server';
import { getDesignDocument, loadDesignVersion, saveDesign } from '@/lib/designs/service';
import { designDocumentSchema } from '@/lib/designs/types';
import { getDb } from '@/lib/db';
import { orders } from '@/lib/db/schema';
import { canAccessOrder } from '@/lib/rbac';
import { eq } from 'drizzle-orm';

const putSchema = z.object({
  title: z.string().min(1).max(160).optional(),
  document: designDocumentSchema,
});

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const doc = await getDesignDocument(id);
    if (!doc) return NextResponse.json({ error: 'Design not found' }, { status: 404 });
    const order = doc.orderId
      ? await getDb().query.orders.findFirst({ where: eq(orders.id, doc.orderId) })
      : null;
      if (order ? !canAccessOrder(user, order) : (doc.customerId !== user.id && !user.roles.includes('admin'))) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const versionParam = new URL(req.url).searchParams.get('version');
    const loaded = await loadDesignVersion({
      designDocumentId: id,
      version: versionParam ? Number(versionParam) : undefined,
    });

    return NextResponse.json({
      id: doc.id,
      title: doc.title,
      currentVersion: doc.currentVersion,
      version: loaded.version,
      document: loaded.document,
    });
  } catch (e) {
    return apiError(e);
  }
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const input = putSchema.parse(await req.json());
    const result = await saveDesign({
      actor: user,
      designDocumentId: id,
      title: input.title,
      document: input.document,
    });
    return NextResponse.json(result);
  } catch (e) {
    return apiError(e);
  }
}
