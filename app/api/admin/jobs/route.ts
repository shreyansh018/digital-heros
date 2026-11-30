import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/server';
import { getDb } from '@/lib/db';
import { jobs, orders } from '@/lib/db/schema';

const schema = z.object({
  orderId: z.string().uuid(),
  type: z.enum(['render_proof', 'render_print']),
});

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (!user.roles.includes('admin')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const input = schema.parse(await request.json() as unknown);
    const order = await getDb().query.orders.findFirst({ where: eq(orders.id, input.orderId) });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    if (input.type === 'render_print' && !order.approvedProofVersion) {
      return NextResponse.json({ error: 'Print output requires an approved proof' }, { status: 409 });
    }
    const [job] = await getDb().insert(jobs).values({
      type: input.type,
      payload: { orderId: input.orderId },
      status: 'queued',
      runAfter: new Date(),
    }).returning({ id: jobs.id, type: jobs.type, status: jobs.status });
    return NextResponse.json({ job }, { status: 202 });
  } catch (error: unknown) {
    const status = (error as { status?: number })?.status ?? 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to queue job' }, { status });
  }
}
