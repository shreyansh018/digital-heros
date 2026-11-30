import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, requireUser } from '@/lib/auth/server';
import { paymentCreateSchema, paymentVerifySchema } from '@/lib/validation';
import { createPaymentForOrder, confirmCheckoutPayment, createRefund } from '@/lib/payments/razorpay';
import { hasRole } from '@/lib/rbac';

const refundSchema = z.object({
  action: z.literal('refund'),
  paymentId: z.string().uuid(),
  amount: z.coerce.number().finite().positive(),
  reason: z.string().trim().min(1).max(500),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json();
    if (body.action === 'verify') {
      const input = paymentVerifySchema.parse(body);
      const result = await confirmCheckoutPayment({ ...input, actor: user });
      return NextResponse.json(result);
    }
    if (body.action === 'refund') {
      if (!hasRole(user, 'admin')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      const input = refundSchema.parse(body);
      const refund = await createRefund(input.paymentId, input.amount, input.reason, user);
      return NextResponse.json({ refund });
    }
    const { orderId } = paymentCreateSchema.parse(body);
    const result = await createPaymentForOrder(orderId, user);
    return NextResponse.json(result);
  } catch (e) { return apiError(e); }
}
