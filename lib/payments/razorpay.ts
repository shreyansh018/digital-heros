import crypto from 'crypto';
import { eq, and } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { orders, payments, webhookEvents, refunds, orderStatusHistory, users } from '@/lib/db/schema';
import { getServerEnv, hasRazorpay } from '@/lib/env';
import { canActAsCustomer } from '@/lib/rbac';
import { writeAudit } from '@/lib/audit';
import { createNotification } from '@/lib/notifications';
import { enqueueJob } from '@/lib/jobs';
import type { SessionUser } from '@/lib/rbac';

type RazorpayOrder = { id: string; amount: number; currency: string; receipt?: string; status: string };

async function razorpayFetch(path: string, init?: RequestInit) {
  const env = getServerEnv();
  if (!hasRazorpay()) throw Object.assign(new Error('Razorpay is not configured'), { status: 503 });
  const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}`, ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error?.description || 'Razorpay API error'), { status: 502, data });
  return data;
}

export function verifyCheckoutSignature(args: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) {
  const env = getServerEnv();
  const body = `${args.razorpay_order_id}|${args.razorpay_payment_id}`;
  const expected = crypto.createHmac('sha256', env.RAZORPAY_KEY_SECRET || '').update(body).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(args.razorpay_signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyWebhookSignature(rawBody: string, signature: string) {
  const env = getServerEnv();
  const expected = crypto.createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET || '').update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature || '');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function createPaymentForOrder(orderId: string, actor: SessionUser) {
  const db = getDb();
  const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId) });
  if (!order) throw Object.assign(new Error('Order not found'), { status: 404 });
  if (!canActAsCustomer(actor) || order.customerId !== actor.id) {
    throw Object.assign(new Error('Only the customer who owns this order can make payment'), { status: 403 });
  }
  if (!order.approvedProofVersion) throw Object.assign(new Error('Proof approval is required before payment'), { status: 409 });
  if (order.paymentStatus === 'captured') throw Object.assign(new Error('Order already paid'), { status: 409 });

  const amountPaise = Math.round(Number(order.total) * 100);
  const receipt = `dh_${order.orderNumber}_${Date.now()}`.slice(0, 40);
  const rpOrder = await razorpayFetch('/orders', {
    method: 'POST',
    body: JSON.stringify({ amount: amountPaise, currency: order.currency || 'INR', receipt, notes: { orderId: order.id, orderNumber: String(order.orderNumber) } }),
  }) as RazorpayOrder;

  const [payment] = await db.insert(payments).values({
    orderId: order.id,
    provider: 'razorpay',
    providerOrderId: rpOrder.id,
    amount: String(order.total),
    currency: order.currency || 'INR',
    status: 'created',
    receipt,
    metadata: { razorpayOrder: rpOrder, mode: getServerEnv().RAZORPAY_MODE },
  }).returning();

  await writeAudit({ actorId: actor.id, actorRole: actor.roles[0], action: 'payment.created', entityType: 'payment', entityId: payment.id, orderId: order.id, after: { providerOrderId: rpOrder.id, amount: order.total, mode: getServerEnv().RAZORPAY_MODE } });
  return { payment, razorpayOrder: rpOrder, keyId: getServerEnv().NEXT_PUBLIC_RAZORPAY_KEY_ID || getServerEnv().RAZORPAY_KEY_ID };
}

export async function confirmCheckoutPayment(args: { orderId: string; razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string; actor: SessionUser }) {
  if (!verifyCheckoutSignature(args)) throw Object.assign(new Error('Invalid Razorpay signature'), { status: 400 });
  const db = getDb();
  const order = await db.query.orders.findFirst({ where: eq(orders.id, args.orderId) });
  if (!order) throw Object.assign(new Error('Order not found'), { status: 404 });
  if (!canActAsCustomer(args.actor) || order.customerId !== args.actor.id) {
    throw Object.assign(new Error('Only the customer who owns this order can confirm payment'), { status: 403 });
  }
  const payment = await db.query.payments.findFirst({ where: and(eq(payments.orderId, args.orderId), eq(payments.providerOrderId, args.razorpay_order_id)) });
  if (!payment) throw Object.assign(new Error('Payment record not found'), { status: 404 });

  const rpPayment = await razorpayFetch(`/payments/${args.razorpay_payment_id}`);
  const captured = rpPayment.status === 'captured' || rpPayment.status === 'authorized';
  const status = rpPayment.status === 'captured' ? 'captured' : rpPayment.status === 'authorized' ? 'authorized' : rpPayment.status === 'failed' ? 'failed' : payment.status;

  await db.update(payments).set({ providerPaymentId: args.razorpay_payment_id, providerSignature: args.razorpay_signature, status: status as any, capturedAt: status === 'captured' ? new Date() : null, metadata: { ...(payment.metadata as any), razorpayPayment: rpPayment }, updatedAt: new Date() }).where(eq(payments.id, payment.id));
  if (status === 'captured') {
    await db.update(orders).set({ paymentStatus: 'captured', status: 'payment', updatedAt: new Date() }).where(eq(orders.id, args.orderId));
    await db.insert(orderStatusHistory).values({ orderId: args.orderId, fromStatus: 'proof_approval', toStatus: 'payment', actorId: args.actor.id, reason: 'Verified Razorpay payment captured' });
    await enqueueJob('render_print', { orderId: args.orderId, actorId: args.actor.id }).catch(() => {});
    const customer = await db.query.users.findFirst({ where: eq(users.id, order.customerId) });
    if (customer) {
      await createNotification({
        userId: customer.id,
        orderId: order.id,
        type: 'payment_confirmed',
        title: 'Payment received',
        body: `Payment for order #${order.orderNumber} was captured successfully.`,
        email: customer.email ?? undefined,
        template: 'payment_confirmation',
        data: { orderNumber: String(order.orderNumber), amount: String(order.total) },
      }).catch((e) => console.error('[notify] payment_confirmed failed', e));
    }
  } else if (status === 'failed') {
    await db.update(orders).set({ paymentStatus: 'failed', updatedAt: new Date() }).where(eq(orders.id, args.orderId));
  }
  await writeAudit({ actorId: args.actor.id, actorRole: args.actor.roles[0], action: 'payment.verified', entityType: 'payment', entityId: payment.id, orderId: args.orderId, after: { status, providerPaymentId: args.razorpay_payment_id } });
  return { status, paymentId: payment.id };
}

export async function handleRazorpayWebhook(rawBody: string, signature: string) {
  if (!verifyWebhookSignature(rawBody, signature)) throw Object.assign(new Error('Invalid webhook signature'), { status: 400 });
  const event = JSON.parse(rawBody);
  const eventId = event.id || event.payload?.payment?.entity?.id || crypto.randomUUID();
  const eventType = event.event || 'unknown';
  const db = getDb();

  const existing = await db.query.webhookEvents.findFirst({ where: and(eq(webhookEvents.provider, 'razorpay'), eq(webhookEvents.eventId, eventId)) });
  if (existing) return { ok: true, duplicate: true };

  await db.insert(webhookEvents).values({ provider: 'razorpay', eventId, eventType, payload: event, status: 'received' });
  try {
    const paymentEntity = event.payload?.payment?.entity;
    const refundEntity = event.payload?.refund?.entity;
    if (paymentEntity?.order_id) {
      const payment = await db.query.payments.findFirst({ where: eq(payments.providerOrderId, paymentEntity.order_id) });
      if (payment) {
        const mapped = paymentEntity.status === 'captured' ? 'captured' : paymentEntity.status === 'failed' ? 'failed' : paymentEntity.status === 'authorized' ? 'authorized' : payment.status;
        await db.update(payments).set({ status: mapped as any, providerPaymentId: paymentEntity.id, capturedAt: mapped === 'captured' ? new Date() : payment.capturedAt, metadata: { ...(payment.metadata as any), lastWebhook: event }, updatedAt: new Date() }).where(eq(payments.id, payment.id));
        await db.update(orders).set({ paymentStatus: mapped as any, status: mapped === 'captured' ? 'payment' : undefined as any, updatedAt: new Date() }).where(eq(orders.id, payment.orderId));
        if (mapped === 'captured') {
          await db.insert(orderStatusHistory).values({ orderId: payment.orderId, fromStatus: 'proof_approval', toStatus: 'payment', reason: `Razorpay webhook ${eventType}` }).onConflictDoNothing?.();
          await enqueueJob('render_print', { orderId: payment.orderId }).catch(() => {});
          const order = await db.query.orders.findFirst({ where: eq(orders.id, payment.orderId) });
          const customer = order ? await db.query.users.findFirst({ where: eq(users.id, order.customerId) }) : null;
          if (order && customer) {
            await createNotification({
              userId: customer.id,
              orderId: order.id,
              type: 'payment_confirmed',
              title: 'Payment received',
              body: `Payment for order #${order.orderNumber} was captured successfully.`,
              email: customer.email ?? undefined,
              template: 'payment_confirmation',
              data: { orderNumber: String(order.orderNumber), amount: String(order.total) },
            }).catch(() => {});
          }
        }
      }
    }
    if (refundEntity?.payment_id) {
      const payment = await db.query.payments.findFirst({ where: eq(payments.providerPaymentId, refundEntity.payment_id) });
      if (payment) {
        await db.insert(refunds).values({ paymentId: payment.id, providerRefundId: refundEntity.id, amount: String((refundEntity.amount || 0) / 100), status: refundEntity.status || 'processed', reason: refundEntity.notes?.reason || null, metadata: { refundEntity } }).onConflictDoNothing?.();
        const status = refundEntity.status === 'processed' ? 'refunded' : payment.status;
        await db.update(payments).set({ status: status as any, updatedAt: new Date() }).where(eq(payments.id, payment.id));
        await db.update(orders).set({ paymentStatus: status as any, updatedAt: new Date() }).where(eq(orders.id, payment.orderId));
      }
    }
    await db.update(webhookEvents).set({ status: 'processed', processedAt: new Date() }).where(and(eq(webhookEvents.provider, 'razorpay'), eq(webhookEvents.eventId, eventId)));
    return { ok: true };
  } catch (e: any) {
    await db.update(webhookEvents).set({ status: 'failed', error: e?.message || String(e) }).where(and(eq(webhookEvents.provider, 'razorpay'), eq(webhookEvents.eventId, eventId)));
    throw e;
  }
}

export async function createRefund(paymentId: string, amount: number, reason: string, actor: SessionUser) {
  const db = getDb();
  const payment = await db.query.payments.findFirst({ where: eq(payments.id, paymentId) });
  if (!payment?.providerPaymentId || payment.status !== 'captured') {
    throw Object.assign(new Error('Captured payment not found'), { status: 404 });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw Object.assign(new Error('Refund amount must be greater than zero'), { status: 400 });
  }
  const priorRefunds = await db.query.refunds.findMany({ where: eq(refunds.paymentId, payment.id) });
  const refunded = priorRefunds
    .filter((refund) => !['failed', 'cancelled'].includes(refund.status))
    .reduce((total, refund) => total + Number(refund.amount), 0);
  if (amount > Number(payment.amount) - refunded + 0.001) {
    throw Object.assign(new Error('Refund amount exceeds the remaining captured amount'), { status: 400 });
  }
  const rpRefund = await razorpayFetch(`/payments/${payment.providerPaymentId}/refund`, { method: 'POST', body: JSON.stringify({ amount: Math.round(amount * 100), notes: { reason, orderId: payment.orderId } }) });
  const [refund] = await db.insert(refunds).values({ paymentId: payment.id, providerRefundId: rpRefund.id, amount: String(amount), status: rpRefund.status || 'pending', reason, metadata: { rpRefund } }).returning();
  await writeAudit({ actorId: actor.id, actorRole: actor.roles[0], action: 'payment.refund_created', entityType: 'refund', entityId: refund.id, orderId: payment.orderId, after: { amount, reason } });
  return refund;
}
