import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { designDocuments, designVersions, orders, printSpecs, products } from '@/lib/db/schema';
import type { SessionUser } from '@/lib/rbac';
import { canAccessOrder, hasRole } from '@/lib/rbac';
import { writeAudit } from '@/lib/audit';
import { transitionOrder, invalidateApprovalOnArtworkChange } from '@/lib/orders/service';
import {
  designDocumentSchema,
  emptyDesignDocument,
  type DesignCanvas,
  type DesignDocument,
} from './types';

function httpError(message: string, status: number) {
  return Object.assign(new Error(message), { status });
}

/**
 * Resolve the print canvas for a product + order configuration.
 *
 * Sizes are stored in the order configuration in centimetres (the configurator
 * uses cm), so they are converted to millimetres here. Print spec defaults from
 * the product's `print_specs` row win for bleed / safe margin / DPI.
 */
export async function resolveCanvasForOrder(orderId: string): Promise<DesignCanvas> {
  const db = getDb();
  const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId) });
  if (!order) throw httpError('Order not found', 404);

  const config = (order.configuration ?? {}) as Record<string, unknown>;
  const spec = order.productId
    ? (await db
        .select()
        .from(printSpecs)
        .innerJoin(products, eq(products.printSpecId, printSpecs.id))
        .where(eq(products.id, order.productId))
        .limit(1))[0]?.print_specs
    : undefined;

  const widthCm = Number(config.widthCm ?? 0);
  const heightCm = Number(config.heightCm ?? 0);

  const widthMm = widthCm > 0 ? widthCm * 10 : Number(spec?.trimWidthMm ?? 70);
  const heightMm = heightCm > 0 ? heightCm * 10 : Number(spec?.trimHeightMm ?? 70);

  return {
    widthMm: clamp(widthMm, 5, 1000),
    heightMm: clamp(heightMm, 5, 1000),
    bleedMm: Number(spec?.bleedMm ?? 3),
    safeMarginMm: Number(spec?.safeMarginMm ?? 5),
    dpi: Number(spec?.dpi ?? 300),
    colorMode: (spec?.colorMode === 'CMYK' ? 'CMYK' : 'RGB') as 'RGB' | 'CMYK',
    background: '#ffffff',
  };
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export async function getDesignForOrder(orderId: string) {
  const db = getDb();
  const [doc] = await db
    .select()
    .from(designDocuments)
    .where(eq(designDocuments.orderId, orderId))
    .orderBy(desc(designDocuments.updatedAt))
    .limit(1);
  if (!doc) return null;

  const versions = await db
    .select()
    .from(designVersions)
    .where(eq(designVersions.designDocumentId, doc.id))
    .orderBy(desc(designVersions.version));

  return { document: doc, versions };
}

export async function getDesignDocument(designDocumentId: string) {
  const db = getDb();
  return db.query.designDocuments.findFirst({ where: eq(designDocuments.id, designDocumentId) });
}

/**
 * Persist a new design revision.
 *
 * Behaviour:
 *  - first save creates the design document + version 1
 *  - later saves append a new version and bump `currentVersion`
 *  - when tied to an order, the order moves to `artwork_submitted`
 *  - if the order already had an approved proof, that approval is invalidated
 */
export async function saveDesign(args: {
  actor: SessionUser;
  orderId?: string | null;
  designDocumentId?: string | null;
  title?: string;
  document: unknown;
}) {
  const db = getDb();
  const parsed = designDocumentSchema.parse(args.document);

  let existing = null as Awaited<ReturnType<typeof getDesignDocument>> | null;

  if (args.designDocumentId) {
    existing = await getDesignDocument(args.designDocumentId);
    if (!existing) throw httpError('Design not found', 404);
    if (!hasRole(args.actor, 'admin') && existing.customerId !== args.actor.id) {
      throw httpError('Forbidden', 403);
    }
  }

  if (args.orderId) {
    const order = await db.query.orders.findFirst({ where: eq(orders.id, args.orderId) });
    if (!order) throw httpError('Order not found', 404);
    if (!canAccessOrder(args.actor, order)) throw httpError('Forbidden', 403);
    if (['payment', 'production', 'completed', 'shipped', 'cancelled'].includes(order.status)) {
      throw httpError('This order is locked and cannot accept new artwork', 409);
    }
  }

  let designDocumentId: string;
  let version: number;

  if (existing) {
    designDocumentId = existing.id;
    version = existing.currentVersion + 1;
    await db
      .update(designDocuments)
      .set({
        documentJson: parsed as unknown as Record<string, unknown>,
        currentVersion: version,
        widthMm: String(parsed.canvas.widthMm),
        heightMm: String(parsed.canvas.heightMm),
        bleedMm: String(parsed.canvas.bleedMm),
        dpi: parsed.canvas.dpi,
        title: args.title ?? existing.title,
        updatedAt: new Date(),
      })
      .where(eq(designDocuments.id, existing.id));
  } else {
    version = 1;
    const [created] = await db
      .insert(designDocuments)
      .values({
        orderId: args.orderId ?? null,
        customerId: args.actor.id,
        title: args.title ?? 'Untitled design',
        currentVersion: 1,
        documentJson: parsed as unknown as Record<string, unknown>,
        widthMm: String(parsed.canvas.widthMm),
        heightMm: String(parsed.canvas.heightMm),
        bleedMm: String(parsed.canvas.bleedMm),
        dpi: parsed.canvas.dpi,
      })
      .returning();
    designDocumentId = created.id;
  }

  const [designVersion] = await db
    .insert(designVersions)
    .values({
      designDocumentId,
      version,
      documentJson: parsed as unknown as Record<string, unknown>,
      createdBy: args.actor.id,
    })
    .returning();

  // Drive the order lifecycle.
  if (args.orderId) {
    const order = await db.query.orders.findFirst({ where: eq(orders.id, args.orderId) });
    if (order) {
      if (order.approvedProofVersion) {
        await invalidateApprovalOnArtworkChange(order.id, args.actor);
      } else if (order.status === 'order_created' || order.status === 'quote') {
        if (order.status === 'quote') {
          await transitionOrder({ orderId: order.id, to: 'order_created', actor: args.actor, reason: 'Artwork submitted' });
        }
        await transitionOrder({
          orderId: order.id,
          to: 'artwork_submitted',
          actor: args.actor,
          reason: `Design v${version} saved`,
        });
      }
    }
  }

  await writeAudit({
    actorId: args.actor.id,
    actorRole: args.actor.roles[0],
    action: existing ? 'design.version_created' : 'design.created',
    entityType: 'design_document',
    entityId: designDocumentId,
    orderId: args.orderId ?? null,
    after: { version, objects: parsed.objects.length, canvas: parsed.canvas },
  });

  return {
    designDocumentId,
    version,
    designVersionId: designVersion.id,
    document: parsed,
  };
}

/** Load a stored version as a validated document, falling back to the latest. */
export async function loadDesignVersion(args: {
  designDocumentId: string;
  version?: number;
}): Promise<{ designVersionId: string; version: number; document: DesignDocument }> {
  const db = getDb();
  const rows = args.version
    ? await db
        .select()
        .from(designVersions)
        .where(
          and(
            eq(designVersions.designDocumentId, args.designDocumentId),
            eq(designVersions.version, args.version),
          ),
        )
        .limit(1)
    : await db
        .select()
        .from(designVersions)
        .where(eq(designVersions.designDocumentId, args.designDocumentId))
        .orderBy(desc(designVersions.version))
        .limit(1);

  const row = rows[0];
  if (!row) throw httpError('Design version not found', 404);

  return {
    designVersionId: row.id,
    version: row.version,
    document: designDocumentSchema.parse(row.documentJson),
  };
}

/** Convenience helper used by the render pipeline when an order is the entry point. */
export async function loadDesignForOrder(orderId: string, version?: number) {
  const design = await getDesignForOrder(orderId);
  if (!design) throw httpError('No artwork has been submitted for this order', 409);
  const loaded = await loadDesignVersion({ designDocumentId: design.document.id, version });
  return { designDocument: design.document, ...loaded };
}

export function defaultDesignForCanvas(canvas: DesignCanvas): DesignDocument {
  return emptyDesignDocument(canvas);
}
