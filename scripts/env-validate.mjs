import nextEnv from '@next/env';
const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd(), true);

const { getServerEnv, getClientEnv, hasRazorpay, hasFirebaseAdmin, hasDatabase, hasSupabaseStorage, hasResend } = await import('../lib/env.ts');

const out = {};

try {
  const env = getServerEnv();
  out.serverEnv = { ok: true, razorpayMode: env.RAZORPAY_MODE, keyIdPrefix: String(env.RAZORPAY_KEY_ID).slice(0, 9), webhookSecretLen: String(env.RAZORPAY_WEBHOOK_SECRET || '').length };
} catch (e) {
  out.serverEnv = { ok: false, error: e.message };
}

try {
  const env = getClientEnv();
  out.clientEnv = { ok: true, publicKeyId: env.NEXT_PUBLIC_RAZORPAY_KEY_ID, firebaseProject: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID };
} catch (e) {
  out.clientEnv = { ok: false, error: e.message };
}

out.flags = {
  database: hasDatabase(),
  firebaseAdmin: hasFirebaseAdmin(),
  supabaseStorage: hasSupabaseStorage(),
  razorpay: hasRazorpay(),
  resend: hasResend(),
};

console.log(JSON.stringify(out, null, 2));
