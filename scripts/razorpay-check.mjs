const id = process.env.RAZORPAY_KEY_ID;
const secret = process.env.RAZORPAY_KEY_SECRET;
if (!id || !secret) {
  console.log(JSON.stringify({ ok: false, error: 'Razorpay keys not configured' }));
  process.exit(0);
}
const auth = Buffer.from(`${id}:${secret}`).toString('base64');
try {
  const res = await fetch('https://api.razorpay.com/v1/orders?count=1', {
    headers: { Authorization: `Basic ${auth}` },
  });
  const body = await res.json().catch(() => ({}));
  console.log(JSON.stringify({
    ok: res.ok,
    status: res.status,
    mode: String(id).startsWith('rzp_live_') ? 'live' : 'test',
    sampleCount: Array.isArray(body?.items) ? body.items.length : undefined,
    error: res.ok ? undefined : body?.error?.description || body?.message,
  }, null, 2));
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: e.message }));
}
