import { getDb } from '../lib/db';
import { users, userRoles, orders, designDocuments } from '../lib/db/schema';
import { eq } from 'drizzle-orm';
import { renderAndStoreProof } from '../lib/print/pipeline';

async function main() {
  const db = getDb();
  const [adminRole] = await db.select().from(userRoles).where(eq(userRoles.role, 'admin')).limit(1);
  if (!adminRole) throw new Error('no admin');
  const user = await db.query.users.findFirst({ where: eq(users.id, adminRole.userId) });
  if (!user) throw new Error('no user');

  // find latest order or create one
  const order = await db.query.orders.findFirst({ orderBy: (o, { desc }) => [desc(o.createdAt)] });
  if (!order) throw new Error('no order');

  const doc = await db.query.designDocuments.findFirst({ where: eq(designDocuments.orderId, order.id) });
  console.log({ orderId: order.id, orderNumber: order.orderNumber, hasDesign: !!doc });
  if (!doc) {
    console.log('No design attached to order; attach latest design');
    const latest = await db.query.designDocuments.findFirst({ orderBy: (d, { desc }) => [desc(d.createdAt)] });
    if (!latest) throw new Error('no design docs');
    await db.update(designDocuments).set({ orderId: order.id, updatedAt: new Date() }).where(eq(designDocuments.id, latest.id));
    console.log('Attached', latest.id);
  }

  const actor = {
    id: user.id,
    email: user.email,
    name: user.name,
    roles: ['admin'] as any,
    firebaseUid: user.firebaseUid,
    emailVerified: true,
  };
  const result = await renderAndStoreProof({ orderId: order.id, actor });
  console.log({ proofId: result.proof.id, version: result.version, previewPath: result.previewPath, preflight: result.preflight });
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
