import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, requireUser } from '@/lib/auth/server';
import { generateInvoice, getOrderInvoice } from '@/lib/invoices';

export const runtime = 'nodejs';

const orderIdSchema = z.string().uuid();
const createInvoiceSchema = z.object({ orderId: orderIdSchema });

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const parsed = orderIdSchema.safeParse(new URL(req.url).searchParams.get('orderId'));
    if (!parsed.success) {
      return NextResponse.json({ error: 'A valid orderId is required' }, { status: 400 });
    }
    const invoice = await getOrderInvoice(parsed.data, user);
    return NextResponse.json({ invoice, downloadUrl: invoice?.downloadUrl ?? null });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = createInvoiceSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'A valid orderId is required' }, { status: 400 });
    }
    const result = await generateInvoice(parsed.data.orderId, user);
    return NextResponse.json(
      { ...result, downloadUrl: result.invoice.downloadUrl },
      { status: result.created ? 201 : 200 },
    );
  } catch (error) {
    return apiError(error);
  }
}
