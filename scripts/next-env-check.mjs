import nextEnv from '@next/env';
const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd(), true);

import admin from 'firebase-admin';

function normalizePrivateKey(raw) {
  let key = String(raw || '').trim();
  if (key.endsWith(',')) key = key.slice(0, -1).trim();
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\n/g, '\n');
}

try {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY),
      }),
    });
  }
  const res = await admin.auth().listUsers(5);
  console.log(JSON.stringify({
    ok: true,
    users: res.users.map((u) => ({ uid: u.uid, email: u.email, verified: u.emailVerified })),
  }, null, 2));
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: e.message }, null, 2));
}
