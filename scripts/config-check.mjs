import admin from 'firebase-admin';
import { createClient } from '@supabase/supabase-js';

const out = {};

// Firebase Admin
try {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: String(process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
      }),
    });
  }
  const res = await admin.auth().listUsers(1);
  out.firebaseAdmin = { ok: true, usersSampled: res.users.length };
} catch (e) {
  out.firebaseAdmin = { ok: false, error: e.message };
}

// Supabase Storage
try {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.storage.listBuckets();
  if (error) throw new Error(error.message);
  out.supabaseStorage = { ok: true, buckets: (data || []).map((b) => ({ name: b.name, public: b.public })) };
} catch (e) {
  out.supabaseStorage = { ok: false, error: e.message };
}

// Resend (key presence + /domains call)
try {
  const res = await fetch('https://api.resend.com/domains', {
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
  });
  const body = await res.json().catch(() => ({}));
  out.resend = { ok: res.ok, status: res.status, domains: body?.data?.map?.((d) => ({ name: d.name, status: d.status })) ?? body };
} catch (e) {
  out.resend = { ok: false, error: e.message };
}

console.log(JSON.stringify(out, null, 2));
