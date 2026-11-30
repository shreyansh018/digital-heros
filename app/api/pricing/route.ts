import { NextResponse } from 'next/server';
import { calculateStickerPrice } from '@/lib/pricing';
import { z } from 'zod';

const schema = z.object({
  widthCm: z.coerce.number().min(1).max(100),
  heightCm: z.coerce.number().min(1).max(100),
  material: z.enum(['paper', 'vinyl']),
  quantity: z.coerce.number().int().min(1).max(100000),
});

export async function POST(req: Request) {
  try {
    const input = schema.parse(await req.json());
    return NextResponse.json(calculateStickerPrice(input));
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Invalid pricing input' }, { status: 400 });
  }
}
