import { NextResponse } from 'next/server';
import { apiError, requireUser } from '@/lib/auth/server';
import { orderCreateSchema } from '@/lib/validation';
import { createQuoteOrOrder } from '@/lib/catalog/service';
import { listOrdersForUser } from '@/lib/orders/queries';

export async function GET() {
  try {
    const user = await requireUser();
    const rows = await listOrdersForUser(user);
    return NextResponse.json({ orders: rows });
  } catch (e) { return apiError(e); }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const input = orderCreateSchema.parse(await req.json());
    const order = await createQuoteOrOrder({ actor: user, productSlug: input.productSlug, configuration: input.configuration });
    return NextResponse.json({ order }, { status: 201 });
  } catch (e) { return apiError(e); }
}
