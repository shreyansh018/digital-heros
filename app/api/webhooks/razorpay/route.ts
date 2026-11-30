import { NextResponse } from 'next/server';
import { handleRazorpayWebhook } from '@/lib/payments/razorpay';

export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature') || '';
  try {
    const result = await handleRazorpayWebhook(rawBody, signature);
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Webhook error' }, { status: e?.status || 500 });
  }
}
