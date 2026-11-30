import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, requireUser } from '@/lib/auth/server';
import { reorder } from '@/lib/orders/reorder';

const reorderSchema = z
  .object({
    orderId: z.string().uuid().optional(),
    designDocumentId: z.string().uuid().optional(),
  })
  .refine((value) => value.orderId || value.designDocumentId, {
    message: 'orderId or designDocumentId is required',
  });

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const input = reorderSchema.parse(await req.json());
    const result = await reorder({ actor: user, ...input });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
