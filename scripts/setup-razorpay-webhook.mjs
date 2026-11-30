const keyId = process.env.RAZORPAY_KEY_ID;
const keySecret = process.env.RAZORPAY_KEY_SECRET;
const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
const appUrl = (process.argv[2] || process.env.NEXT_PUBLIC_APP_URL || 'https://digital-heroes-eight-wheat.vercel.app').replace(/\/$/, '');
const url = `${appUrl}/api/webhooks/razorpay`;
const events = [
  'payment.authorized',
  'payment.captured',
  'payment.failed',
  'refund.created',
  'refund.processed',
  'refund.failed',
];

if (!keyId || !keySecret || !webhookSecret) {
  console.error('Razorpay credentials are missing.');
  process.exit(1);
}

const auth = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
const headers = { Authorization: auth, 'Content-Type': 'application/json' };

async function call(path, options = {}) {
  const response = await fetch(`https://api.razorpay.com/v1${path}`, { headers, ...options });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

const existing = await call('/webhooks');
if (existing.status !== 200) {
  console.error('Unable to list webhooks:', existing.status, existing.data);
  process.exit(1);
}

const match = (existing.data.items || []).find((item) => item.url === url);
// Razorpay's internal webhook API expects events keyed by name, not an array.
const eventMap = Object.fromEntries(events.map((event) => [event, true]));
const payload = JSON.stringify({ url, events: eventMap, secret: webhookSecret, active: true });

function eventNames(value) {
  return Array.isArray(value) ? value : Object.keys(value || {});
}

if (match) {
  const updated = await call(`/webhooks/${match.id}`, { method: 'PUT', body: payload });
  if (updated.status >= 300) {
    console.error('Unable to update webhook:', updated.status, updated.data);
    process.exit(1);
  }
  console.log(`updated ${updated.data.id} ${updated.data.url}`);
  console.log(`events: ${eventNames(updated.data.events).join(', ')}`);
} else {
  const created = await call('/webhooks', { method: 'POST', body: payload });
  if (created.status >= 300) {
    console.error('Unable to create webhook:', created.status, created.data);
    process.exit(1);
  }
  console.log(`created ${created.data.id} ${created.data.url}`);
  console.log(`events: ${eventNames(created.data.events).join(', ')}`);
}
