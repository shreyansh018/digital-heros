import fs from 'node:fs';
import crypto from 'node:crypto';

const path = '.env.local';
const raw = fs.readFileSync(path, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n';
const lines = raw.split(/\r?\n/);

function unquote(v) {
  let out = v.trim();
  if (out.endsWith(',')) out = out.slice(0, -1).trim();
  if (
    (out.startsWith('"') && out.endsWith('"')) ||
    (out.startsWith("'") && out.endsWith("'"))
  ) {
    out = out.slice(1, -1);
  }
  return out;
}

const values = new Map();
for (const line of lines) {
  if (!line || line.startsWith('#') || !line.includes('=')) continue;
  const i = line.indexOf('=');
  values.set(line.slice(0, i).trim(), line.slice(i + 1));
}

const keyId = unquote(values.get('RAZORPAY_KEY_ID') ?? '');
const keySecret = unquote(values.get('RAZORPAY_KEY_SECRET') ?? '');
let webhookSecret = unquote(values.get('RAZORPAY_WEBHOOK_SECRET') ?? '');

if (!webhookSecret) webhookSecret = crypto.randomBytes(24).toString('hex');

const updates = {
  RAZORPAY_KEY_ID: keyId,
  RAZORPAY_KEY_SECRET: keySecret,
  RAZORPAY_WEBHOOK_SECRET: webhookSecret,
  NEXT_PUBLIC_RAZORPAY_KEY_ID: keyId,
};

const seen = new Set();
const out = lines.map((line) => {
  if (!line || line.startsWith('#') || !line.includes('=')) return line;
  const i = line.indexOf('=');
  const name = line.slice(0, i).trim();
  if (name in updates) {
    seen.add(name);
    return `${name}=${updates[name]}`;
  }
  return line;
});

for (const [name, value] of Object.entries(updates)) {
  if (!seen.has(name)) out.push(`${name}=${value}`);
}

fs.writeFileSync(path, out.join(eol), 'utf8');

console.log(JSON.stringify({
  keyIdPrefix: keyId.slice(0, 9),
  keyIdLength: keyId.length,
  keySecretLength: keySecret.length,
  keyIdMode: keyId.startsWith('rzp_live_') ? 'live' : 'test',
  publicKeyIdSet: true,
  webhookSecretGenerated: webhookSecret.length,
  webhookSecretPreview: `${webhookSecret.slice(0, 6)}...${webhookSecret.slice(-4)}`,
}, null, 2));
