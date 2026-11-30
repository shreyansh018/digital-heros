import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import {
  designDocuments,
  designVersions,
  orders,
  orderStatusHistory,
  products,
  users,
} from '@/lib/db/schema';
import { calculateProductPrice } from '@/lib/catalog/service';
import { designDocumentSchema } from '@/lib/designs/types';
import { writeAudit } from '@/lib/audit';
import { createNotification } from '@/lib/notifications';
import { canAccessOrder, hasRole, type SessionUser } from '@/lib/rbac';

function httpError(message: string, status: number) {
  return Object.assign(new Error(message), { status });
}

/**
 * Creates a new order from a previous order or a saved design.
 *
 * Only commercial configuration and the canonical artwork are copied. Payment,
 * proof approvals, production files and historical status are never reused.
 */
export async function reorder(args: {
  actor: SessionUser;
  orderId?: string;
  designDocumentId?: string;
}) {
  if (!args.orderId && !args.designDocumentId) {
    throw httpError('orderId or designDocumentId is required', 400);
  }

  const db = getDb();
  const sourceOrder = args.orderId
    ? await db.query.orders.findFirst({ where: eq(orders.id, args.orderId) })
    : null;

  if (args.orderId && !sourceOrder) throw httpError('Order not found', 404);
  if (sourceOrder && !canAccessOrder(args.actor, sourceOrder)) {
    throw httpError('Forbidden', 403);
  }
  if (sourceOrder && ['quote', 'cancelled'].includes(sourceOrder.status)) {
    throw httpError('This order cannot be reordered', 409);
  }

  const sourceDesign = args.designDocumentId
    ? await db.query.designDocuments.findFirst({
        where: eq(designDocuments.id, args.designDocumentId),
      })
    : sourceOrder
      ? await db.query.designDocuments.findFirst({
          where: eq(designDocuments.orderId, sourceOrder.id),
          orderBy: desc(designDocuments.updatedAt),
        })
      : null;

  if (args.designDocumentId && !sourceDesign) throw httpError('Design not found', 404);
  if (
    sourceDesign &&
    sourceDesign.customerId !== args.actor.id &&
    !hasRole(args.actor, 'admin')
  ) {
    throw httpError('Forbidden', 403);
  }

  const linkedOrder =
    sourceOrder ??
    (sourceDesign?.orderId
      ? await db.query.orders.findFirst({
          where: eq(orders.id, sourceDesign.orderId),
        })
      : null);

  if (linkedOrder && !canAccessOrder(args.actor, linkedOrder)) {
    throw httpError('Forbidden', 403);
  }

  const product = linkedOrder?.productId
    ? await db.query.products.findFirst({
        where: eq(products.id, linkedOrder.productId),
      })
    : await db.query.products.findFirst({
        where: eq(products.slug, 'custom-stickers'),
      });
  if (!product || !product.active) throw httpError('Product is no longer available', 409);

  const customerId = linkedOrder?.customerId ?? sourceDesign?.customerId ?? args.actor.id;
  if (customerId !== args.actor.id && !hasRole(args.actor, 'admin')) {
    throw httpError('Forbidden', 403);
  }

  const parsedDesign = sourceDesign
    ? designDocumentSchema.parse(sourceDesign.documentJson)
    : null;

  const configuration = {
    ...((linkedOrder?.configuration ?? {}) as Record<string, unknown>),
    ...(linkedOrder
      ? {}
      : {
          widthCm: parsedDesign ? parsedDesign.canvas.widthMm / 10 : 5,
          heightCm: parsedDesign ? parsedDesign.canvas.heightMm / 10 : 5,
          material: 'vinyl',
          quantity: 100,
        }),
    productName: product.name,
    reorderedFromOrderId: linkedOrder?.id ?? null,
    reorderedFromDesignId: sourceDesign?.id ?? null,
  };

  const price = calculateProductPrice(product.slug, configuration);
  const [newOrder] = await db
    .insert(orders)
    .values({
      customerId,
      productId: product.id,
      status: parsedDesign ? 'artwork_submitted' : 'order_created',
      configuration,
      subtotal: String(price.subtotal ?? price.total),
      taxAmount: String(price.tax ?? 0),
      total: String(price.total),
      currency: price.currency ?? 'INR',
    })
    .returning();

  await db.insert(orderStatusHistory).values({
    orderId: newOrder.id,
    fromStatus: null,
    toStatus: 'order_created',
    actorId: args.actor.id,
    reason: 'Order created by one-click reorder',
    metadata: {
      sourceOrderId: linkedOrder?.id ?? null,
      sourceDesignDocumentId: sourceDesign?.id ?? null,
    },
  });

  if (sourceDesign && parsedDesign) {
    const [newDesign] = await db
      .insert(designDocuments)
      .values({
        orderId: newOrder.id,
        customerId,
        title: `${sourceDesign.title} — reorder`,
        currentVersion: 1,
        documentJson: parsedDesign as unknown as Record<string, unknown>,
        widthMm: String(parsedDesign.canvas.widthMm),
        heightMm: String(parsedDesign.canvas.heightMm),
        bleedMm: String(parsedDesign.canvas.bleedMm),
        dpi: parsedDesign.canvas.dpi,
      })
      .returning();

    await db.insert(designVersions).values({
      designDocumentId: newDesign.id,
      version: 1,
      documentJson: parsedDesign as unknown as Record<string, unknown>,
      createdBy: args.actor.id,
    });

    await db.insert(orderStatusHistory).values({
      orderId: newOrder.id,
      fromStatus: 'order_created',
      toStatus: 'artwork_submitted',
      actorId: args.actor.id,
      reason: 'Saved artwork copied during reorder',
      metadata: { sourceDesignDocumentId: sourceDesign.id },
    });
  }

  await writeAudit({
    actorId: args.actor.id,
    actorRole: args.actor.roles[0],
    action: 'order.reordered',
    entityType: 'order',
    entityId: newOrder.id,
    orderId: newOrder.id,
    after: {
      sourceOrderId: linkedOrder?.id ?? null,
      sourceDesignDocumentId: sourceDesign?.id ?? null,
      artworkCopied: !!sourceDesign,
    },
  });

  const customer = await db.query.users.findFirst({
    where: eq(users.id, customerId),
  });
  if (customer) {
    await createNotification({
      userId: customer.id,
      orderId: newOrder.id,
      type: 'order_confirmation',
      title: `Reorder #${newOrder.orderNumber} created`,
      body: sourceDesign
        ? 'Your previous configuration and saved artwork were copied. Review and approve a new proof before payment.'
        : 'Your previous configuration was copied. Add artwork to continue.',
      email: customer.email ?? undefined,
      template: 'order_confirmation',
      data: { orderNumber: String(newOrder.orderNumber), reorder: true },
    }).catch((error) => console.error('[notify] reorder failed', error));
  }

  return { order: newOrder, artworkCopied: !!sourceDesign };
}
