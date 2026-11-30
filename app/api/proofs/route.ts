import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, requireUser } from '@/lib/auth/server';
import { getDb } from '@/lib/db';
import { proofs, orders, users } from '@/lib/db/schema';
import { eq, and } from 'drizzle-orm';
import { proofActionSchema } from '@/lib/validation';
import { canAccessOrder, canActAsCustomer, hasRole } from '@/lib/rbac';
import { writeAudit } from '@/lib/audit';
import { renderAndStoreProof, renderAndStorePrintFile } from '@/lib/print/pipeline';
import { createNotification } from '@/lib/notifications';
import { enqueueJob } from '@/lib/jobs';

const bodySchema = proofActionSchema.extend({ orderId: z.string().uuid() });

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = bodySchema.parse(await req.json());
    const db = getDb();
    const order = await db.query.orders.findFirst({ where: eq(orders.id, body.orderId) });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    if (body.action === 'generate') {
      if (!hasRole(user, 'admin', 'designer')) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!canAccessOrder(user, order)) {
        return NextResponse.json({ error: 'This order is not assigned to you' }, { status: 403 });
      }
      if (!['order_created', 'artwork_submitted', 'proof_generated', 'proof_approval'].includes(order.status)) {
        return NextResponse.json({ error: 'Proofs cannot be generated for a closed or in-production order' }, { status: 409 });
      }
      const result = await renderAndStoreProof({
        orderId: order.id,
        actor: user,
        designVersionId: body.designVersionId ?? null,
      });
      return NextResponse.json({ proof: result.proof, version: result.version, preflight: result.preflight });
    }

    const version = body.proofVersion ?? order.currentProofVersion;
    if (!version) return NextResponse.json({ error: 'No proof version available' }, { status: 409 });
    if (version !== order.currentProofVersion || !['proof_generated', 'proof_approval'].includes(order.status)) {
      return NextResponse.json({ error: 'Only the current proof for an active order can be reviewed' }, { status: 409 });
    }
    const proof = await db.query.proofs.findFirst({
      where: and(eq(proofs.orderId, order.id), eq(proofs.version, version)),
    });
    if (!proof) return NextResponse.json({ error: 'Proof not found' }, { status: 404 });
    if (proof.status !== 'pending') {
      return NextResponse.json({ error: 'This proof is no longer awaiting review' }, { status: 409 });
    }

    const isOwner = order.customerId === user.id;
    const canReview = canActAsCustomer(user) && isOwner;
    if (!canReview) return NextResponse.json({ error: 'Only the customer who owns this order can review the proof' }, { status: 403 });

    const customer = await db.query.users.findFirst({ where: eq(users.id, order.customerId) });

    if (body.action === 'approve') {
      await db
        .update(proofs)
        .set({ status: 'approved', approvedBy: user.id, approvedAt: new Date(), reviewedBy: user.id, reviewedAt: new Date() })
        .where(eq(proofs.id, proof.id));
      await db
        .update(proofs)
        .set({ status: 'superseded' })
        .where(and(eq(proofs.orderId, order.id), eq(proofs.status, 'pending')));

      await db
        .update(orders)
        .set({
          approvedProofVersion: version,
          approvedBy: user.id,
          approvedAt: new Date(),
          status: 'proof_approval',
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));

      await writeAudit({
        actorId: user.id,
        actorRole: user.roles[0],
        action: 'proof.approved',
        entityType: 'proof',
        entityId: proof.id,
        orderId: order.id,
        after: { version },
      });

      if (customer) {
        await createNotification({
          userId: customer.id,
          orderId: order.id,
          type: 'proof_approved',
          title: `Proof v${version} approved`,
          body: `You approved proof v${version} for order #${order.orderNumber}.`,
          email: customer.email ?? undefined,
          template: 'proof_approved',
          data: { orderNumber: String(order.orderNumber), version },
        }).catch((e) => console.error('[notify] proof_approved failed', e));
      }

      // If already paid, queue print-ready rendering.
      if (order.paymentStatus === 'captured') {
        await enqueueJob('render_print', { orderId: order.id, actorId: user.id }).catch(() => {});
      }

      return NextResponse.json({ ok: true, version });
    }

    if (body.action === 'request_changes') {
      await db
        .update(proofs)
        .set({ status: 'changes_requested', customerNote: body.note ?? null, reviewedBy: user.id, reviewedAt: new Date() })
        .where(eq(proofs.id, proof.id));

      await db
        .update(orders)
        .set({
          approvedProofVersion: null,
          approvedBy: null,
          approvedAt: null,
          status: 'artwork_submitted',
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));

      await writeAudit({
        actorId: user.id,
        actorRole: user.roles[0],
        action: 'proof.changes_requested',
        entityType: 'proof',
        entityId: proof.id,
        orderId: order.id,
        after: { version, note: body.note },
      });

      if (customer) {
        await createNotification({
          userId: customer.id,
          orderId: order.id,
          type: 'proof_revision_requested',
          title: `Changes requested on proof v${version}`,
          body: body.note || `Changes were requested on proof v${version} for order #${order.orderNumber}.`,
          email: customer.email ?? undefined,
          template: 'proof_revision_requested',
          data: { orderNumber: String(order.orderNumber), version, note: body.note || '' },
        }).catch((e) => console.error('[notify] proof_revision_requested failed', e));
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (e) {
    return apiError(e);
  }
}
