import postgres from 'postgres';
import crypto from 'node:crypto';

const BASE = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });

function session(uid) {
  const iat = Math.floor(Date.now() / 1000);
  const body = Buffer.from(JSON.stringify({ uid, iat, exp: iat + 3600 })).toString('base64url');
  const sig = crypto.createHmac('sha256', process.env.SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

const result = {};
let newOrderId = null;
try {
  const unauthorized = await fetch(`${BASE}/api/reorder`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  result.unauthorizedStatus = unauthorized.status;

  const [source] = await sql`
    select o.id, o.order_number, o.status, u.firebase_uid
    from orders o
    join users u on u.id = o.customer_id
    join user_roles r on r.user_id = u.id and r.role = 'admin'
    where exists (select 1 from design_documents d where d.order_id = o.id)
      and o.status not in ('quote', 'cancelled')
    order by o.created_at desc limit 1
  `;
  if (!source) throw new Error('No admin-owned order with artwork found');

  const response = await fetch(`${BASE}/api/reorder`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: `dh_session=${session(source.firebase_uid)}` },
    body: JSON.stringify({ orderId: source.id }),
  });
  const data = await response.json();
  result.status = response.status;
  result.artworkCopied = data.artworkCopied;
  if (!response.ok) throw new Error(data.error || 'Reorder failed');
  newOrderId = data.order.id;

  const [created] = await sql`
    select id, status, payment_status, current_proof_version, approved_proof_version,
      configuration->>'reorderedFromOrderId' as source_order_id
    from orders where id = ${newOrderId}
  `;
  const [design] = await sql`
    select id, current_version from design_documents where order_id = ${newOrderId}
  `;
  const [versions] = await sql`
    select count(*)::int as count from design_versions where design_document_id = ${design?.id}
  `;

  result.created = created;
  result.design = design ? { ...design, versions: versions.count } : null;
  result.passed = created?.payment_status === 'created'
    && created?.current_proof_version === 0
    && created?.approved_proof_version === null
    && created?.source_order_id === source.id
    && created?.status === 'artwork_submitted'
    && design?.current_version === 1
    && versions?.count === 1;
} catch (error) {
  result.error = error.message;
} finally {
  if (newOrderId) {
    await sql`delete from notifications where order_id = ${newOrderId}`;
    await sql`delete from audit_log where order_id = ${newOrderId}`;
    await sql`delete from orders where id = ${newOrderId}`;
    result.cleanup = 'completed';
  }
  await sql.end();
}
console.log(JSON.stringify(result, null, 2));
if (!result.passed || result.unauthorizedStatus !== 401) process.exit(1);
