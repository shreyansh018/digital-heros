import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { apiError, requireUser } from '@/lib/auth/server';
import { getDb } from '@/lib/db';
import { orders, users } from '@/lib/db/schema';
import { canAccessOrder, canActAsCustomer, hasRole } from '@/lib/rbac';
import { orderStatusPatchSchema } from '@/lib/validation';
import { transitionOrder } from '@/lib/orders/service';
import { getOrderDetail } from '@/lib/orders/queries';
import { createNotification } from '@/lib/notifications';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const detail = await getOrderDetail(id, user);
    if (!detail) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    return NextResponse.json({ order: detail });
  } catch (e) { return apiError(e); }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const body = orderStatusPatchSchema.parse(await req.json());
    const db = getDb();
    const order = await db.query.orders.findFirst({ where: eq(orders.id, id) });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    if (!canAccessOrder(user, order)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    if (body.assignedDesignerId !== undefined && hasRole(user, 'admin')) {
      await db.update(orders).set({ assignedDesignerId: body.assignedDesignerId, updatedAt: new Date() }).where(eq(orders.id, id));
    }

    if (body.status) {
      if (canActAsCustomer(user)) {
        return NextResponse.json({ error: 'Customers must use proof/payment workflow actions' }, { status: 403 });
      }
      const updated = await transitionOrder({ orderId: id, to: body.status, actor: user, reason: body.cancellationReason });

      const customer = await db.query.users.findFirst({ where: eq(users.id, order.customerId) });
      if (customer) {
        const status = body.status;
        const notif =
          status === 'production'
            ? { type: 'production_started', title: 'Order in production', body: `Order #${order.orderNumber} has moved to production.`, template: 'production_started' as const }
            : status === 'completed'
              ? { type: 'order_completed', title: 'Order completed', body: `Order #${order.orderNumber} is completed.`, template: 'order_completed' as const }
              : status === 'shipped'
                ? { type: 'shipping_notification', title: 'Order shipped', body: `Order #${order.orderNumber} has been shipped.`, template: 'shipping_notification' as const }
                : status === 'cancelled'
                  ? { type: 'order_cancelled', title: 'Order cancelled', body: `Order #${order.orderNumber} was cancelled.`, template: null }
                  : null;
        if (notif) {
          await createNotification({
            userId: customer.id,
            orderId: order.id,
            type: notif.type,
            title: notif.title,
            body: notif.body,
            email: customer.email ?? undefined,
            template: notif.template ?? undefined,
            data: { orderNumber: String(order.orderNumber), status },
          }).catch(() => {});
        }
      }

      return NextResponse.json({ order: updated });
    }

    const refreshed = await db.query.orders.findFirst({ where: eq(orders.id, id) });
    return NextResponse.json({ order: refreshed });
  } catch (e) { return apiError(e); }
}
