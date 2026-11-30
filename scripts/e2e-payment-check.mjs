import postgres from 'postgres';
import crypto from 'node:crypto';

const APP = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
const FIREBASE_UID = 'rdruiYMou2RDUb94KR7fqhfjftE3';

const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

function createSessionToken(uid) {
  const iat = Math.floor(Date.now() / 1000);
  const payload = { uid, iat, exp: iat + 60 * 60 * 24 * 7 };
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', process.env.SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

const result = {};

try {
  const [user] = await sql`select id, email from users where firebase_uid = ${FIREBASE_UID} limit 1`;
  if (!user) throw new Error('user not found');
  result.user = { id: user.id, email: user.email };

  const [product] = await sql`select id, slug from products where slug = 'custom-stickers' limit 1`;
  const [order] = await sql`
    insert into orders (customer_id, product_id, status, configuration, subtotal, tax_amount, total, currency, payment_status, current_proof_version, approved_proof_version, approved_at)
    values (${user.id}, ${product?.id ?? null}, 'proof_approval', ${sql.json({ sizeMm: [70, 70], quantity: 250 })}, 1500.00, 270.00, 1770.00, 'INR', 'created', 1, 1, now())
    returning id, order_number, total, status
  `;
  result.order = order;

  const cookie = `dh_session=${createSessionToken(FIREBASE_UID)}`;
  const res = await fetch(`${APP}/api/payments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ orderId: order.id }),
  });
  const body = await res.json().catch(() => ({}));
  result.createPayment = {
    httpStatus: res.status,
    razorpayOrderId: body?.razorpayOrder?.id,
    amountPaise: body?.razorpayOrder?.amount,
    currency: body?.razorpayOrder?.currency,
    publicKeyId: body?.keyId,
    error: body?.error,
  };

  // Verify checkout signature helper round-trip
  const fakePaymentId = 'pay_TEST1234567890';
  const signature = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${body?.razorpayOrder?.id}|${fakePaymentId}`).digest('hex');
  result.signatureAlgorithm = {
    orderId: body?.razorpayOrder?.id,
    sampleSignatureLength: signature.length,
  };

  // Webhook signature round-trip
  const rawBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: fakePaymentId, order_id: body?.razorpayOrder?.id, status: 'captured' } } } });
  const whSig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest('hex');
  const whRes = await fetch(`${APP}/api/webhooks/razorpay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': whSig },
    body: rawBody,
  });
  result.webhook = { httpStatus: whRes.status, body: await whRes.json().catch(() => ({})) };

  // Invalid signature must be rejected
  const badRes = await fetch(`${APP}/api/webhooks/razorpay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'deadbeef' },
    body: rawBody,
  });
  result.webhookBadSignature = { httpStatus: badRes.status };

  const [after] = await sql`select status, payment_status from orders where id = ${order.id}`;
  result.orderAfterWebhook = after;

  // cleanup
  await sql`delete from payments where order_id = ${order.id}`;
  await sql`delete from order_status_history where order_id = ${order.id}`;
  await sql`delete from audit_log where order_id = ${order.id}`;
  await sql`delete from webhook_events where payload->'payload'->'payment'->'entity'->>'order_id' = ${body?.razorpayOrder?.id}`;
  await sql`delete from orders where id = ${order.id}`;
  result.cleanedUp = true;
} catch (e) {
  result.fatal = e.message;
} finally {
  await sql.end();
}

console.log(JSON.stringify(result, null, 2));
