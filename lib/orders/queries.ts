import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { orders, products, users, proofs, payments, files } from '@/lib/db/schema';
import type { SessionUser } from '@/lib/rbac';
import { canAccessFileKind, canAccessOrder, hasRole } from '@/lib/rbac';
import { createSignedDownloadUrls } from '@/lib/storage';

export async function listOrdersForUser(user: SessionUser) {
  const db = getDb();
  const q = db.select({
    id: orders.id,
    orderNumber: orders.orderNumber,
    status: orders.status,
    configuration: orders.configuration,
    subtotal: orders.subtotal,
    taxAmount: orders.taxAmount,
    total: orders.total,
    currency: orders.currency,
    paymentStatus: orders.paymentStatus,
    currentProofVersion: orders.currentProofVersion,
    approvedProofVersion: orders.approvedProofVersion,
    createdAt: orders.createdAt,
    customerId: orders.customerId,
    customerName: users.name,
    customerEmail: users.email,
    productName: products.name,
    productSlug: products.slug,
    assignedDesignerId: orders.assignedDesignerId,
  }).from(orders)
    .leftJoin(users, eq(orders.customerId, users.id))
    .leftJoin(products, eq(orders.productId, products.id))
    .orderBy(desc(orders.createdAt))
    .limit(200);

  if (hasRole(user, 'admin')) return q;
  if (hasRole(user, 'designer')) return q.where(eq(orders.assignedDesignerId, user.id));
  if (hasRole(user, 'production')) return q;
  return q.where(eq(orders.customerId, user.id));
}

export async function getOrderDetail(orderId: string, actor?: SessionUser) {
  const db = getDb();
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order) return null;
  if (actor && !canAccessOrder(actor, order)) return null;

  const [orderProofs, orderPayments, allOrderFiles] = await Promise.all([
    db.select().from(proofs).where(eq(proofs.orderId, orderId)).orderBy(desc(proofs.version)),
    db.select().from(payments).where(eq(payments.orderId, orderId)).orderBy(desc(payments.createdAt)),
    db.select().from(files).where(eq(files.orderId, orderId)).orderBy(desc(files.createdAt)),
  ]);
  const orderFiles = actor
    ? allOrderFiles.filter((file) => canAccessFileKind(actor, file.kind))
    : allOrderFiles;

  const byBucket = new Map<string, typeof orderFiles>();
  for (const f of orderFiles) {
    const arr = byBucket.get(f.bucket) ?? [];
    arr.push(f);
    byBucket.set(f.bucket, arr);
  }

  const signed = new Map<string, string | null>();
  await Promise.all(
    [...byBucket.entries()].map(async ([bucket, bucketFiles]) => {
      try {
        const urls = await createSignedDownloadUrls(bucket, bucketFiles.map((f) => f.path), 60 * 10);
        for (const [path, url] of urls) signed.set(`${bucket}:${path}`, url);
      } catch {
        for (const f of bucketFiles) signed.set(`${f.bucket}:${f.path}`, null);
      }
    }),
  );

  const filesWithUrls = orderFiles.map((f) => ({
    ...f,
    url: signed.get(`${f.bucket}:${f.path}`) ?? null,
  }));

  const proofMap = new Map(
    filesWithUrls.filter((f) => f.kind === 'proof_preview').map((f) => [f.id, f.url]),
  );
  const proofsWithUrls = orderProofs.map((p) => ({
    ...p,
    previewUrl: p.fileId ? proofMap.get(p.fileId) ?? null : null,
  }));

  return { ...order, proofs: proofsWithUrls, payments: orderPayments, files: filesWithUrls };
}
