import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { orders, orderStatusHistory, proofs } from '@/lib/db/schema';
import { assertTransition, type OrderStatus } from './state-machine';
import { writeAudit } from '@/lib/audit';
import type { SessionUser } from '@/lib/rbac';
import { canActAsCustomer, hasRole } from '@/lib/rbac';

export async function getOrderById(id: string) {
  const db = getDb();
  return db.query.orders.findFirst({ where: eq(orders.id, id) });
}

export async function transitionOrder(args: { orderId: string; to: OrderStatus; actor: SessionUser; reason?: string; metadata?: Record<string, unknown> }) {
  const db = getDb();
  const order = await getOrderById(args.orderId);
  if (!order) { const e = new Error('Order not found'); (e as any).status = 404; throw e; }
  const from = order.status as OrderStatus;
  assertTransition(from, args.to);

  // Role gates
  if (['quote','order_created'].includes(args.to) && !canActAsCustomer(args.actor) && !hasRole(args.actor, 'admin')) throw Object.assign(new Error('Forbidden'), { status: 403 });
  if (args.to === 'artwork_submitted' && !hasRole(args.actor, 'admin', 'designer') && !canActAsCustomer(args.actor)) {
    throw Object.assign(new Error('Forbidden'), { status: 403 });
  }
  if (['proof_generated', 'proof_approval'].includes(args.to) && !hasRole(args.actor, 'admin', 'designer')) {
    throw Object.assign(new Error('Forbidden'), { status: 403 });
  }
  if (args.to === 'payment' && !canActAsCustomer(args.actor)) throw Object.assign(new Error('Forbidden'), { status: 403 });
  if (['production','completed','shipped'].includes(args.to) && !hasRole(args.actor, 'admin','production')) throw Object.assign(new Error('Forbidden'), { status: 403 });
  if (args.to === 'cancelled' && !hasRole(args.actor, 'admin', 'production')) throw Object.assign(new Error('Forbidden'), { status: 403 });

  // Business gates
  if (args.to === 'payment') {
    if (!order.approvedProofVersion) throw Object.assign(new Error('Proof approval is required before payment'), { status: 409 });
  }
  if (args.to === 'production') {
    if (!order.approvedProofVersion) throw Object.assign(new Error('Approved proof is required before production'), { status: 409 });
    if (order.paymentStatus !== 'captured') throw Object.assign(new Error('Verified captured payment is required before production'), { status: 409 });
  }

  const [updated] = await db.update(orders).set({
    status: args.to,
    cancelledAt: args.to === 'cancelled' ? new Date() : null,
    cancellationReason: args.to === 'cancelled' ? args.reason ?? null : null,
    updatedAt: new Date(),
  }).where(eq(orders.id, order.id)).returning();
  await db.insert(orderStatusHistory).values({
    orderId: order.id, fromStatus: from, toStatus: args.to, actorId: args.actor.id, reason: args.reason, metadata: args.metadata ?? {},
  });
  await writeAudit({
    actorId: args.actor.id, actorRole: args.actor.roles[0], action: 'order.status_transition', entityType: 'order', entityId: order.id, orderId: order.id,
    before: { status: from }, after: { status: args.to }, metadata: { reason: args.reason, ...(args.metadata ?? {}) },
  });
  return updated;
}

export async function invalidateApprovalOnArtworkChange(orderId: string, actor: SessionUser) {
  const db = getDb();
  const order = await getOrderById(orderId);
  if (!order || !order.approvedProofVersion) return order;
  const [updated] = await db.update(orders).set({
    approvedProofVersion: null,
    approvedAt: null,
    approvedBy: null,
    status: 'artwork_submitted',
    updatedAt: new Date(),
  }).where(eq(orders.id, orderId)).returning();
  await db.update(proofs).set({ status: 'superseded' }).where(and(eq(proofs.orderId, orderId), eq(proofs.status, 'approved')));
  await db.insert(orderStatusHistory).values({ orderId, fromStatus: order.status, toStatus: 'artwork_submitted', actorId: actor.id, reason: 'Artwork changed after approval; approval invalidated', metadata: { invalidatedProofVersion: order.approvedProofVersion } });
  await writeAudit({ actorId: actor.id, actorRole: actor.roles[0], action: 'order.approval_invalidated', entityType: 'order', entityId: orderId, orderId, before: { approvedProofVersion: order.approvedProofVersion, status: order.status }, after: { approvedProofVersion: null, status: 'artwork_submitted' } });
  return updated;
}
