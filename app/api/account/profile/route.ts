import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/server';
import { getDb } from '@/lib/db';
import { users } from '@/lib/db/schema';

const profileSchema = z.object({ name: z.string().trim().min(1).max(120) });

export async function PATCH(request: Request) {
  try {
    const user = await requireUser();
    const input = profileSchema.parse(await request.json() as unknown);
    const [updated] = await getDb().update(users).set({ name: input.name, updatedAt: new Date() })
      .where(eq(users.id, user.id)).returning({ id: users.id, name: users.name, email: users.email });
    return NextResponse.json({ user: updated });
  } catch (error: unknown) {
    const status = (error as { status?: number })?.status ?? 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Profile update failed' }, { status });
  }
}
