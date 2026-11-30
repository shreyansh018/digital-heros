import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, requireUser } from '@/lib/auth/server';
import { getInvoiceById } from '@/lib/invoices';

export const runtime = 'nodejs';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const parsed = z.string().uuid().safeParse(id);
    if (!parsed.success) {
      return NextResponse.json({ error: 'A valid invoice id is required' }, { status: 400 });
    }
    const invoice = await getInvoiceById(parsed.data, user);
    return NextResponse.json({ invoice, downloadUrl: invoice.downloadUrl });
  } catch (error) {
    return apiError(error);
  }
}
