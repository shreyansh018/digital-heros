import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { hasFirebaseAdmin } from '@/lib/env';

let app: App | null = null;

// Accepts the private key in common .env formats: quoted, JSON-style (with a
// trailing comma), or with escaped \n newlines. Returns a valid PEM string.
export function normalizePrivateKey(raw: string) {
  let key = raw.trim();
  if (key.endsWith(',')) key = key.slice(0, -1).trim();
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\n/g, '\n');
}

export function getFirebaseAdminApp() {
  if (app) return app;
  if (!hasFirebaseAdmin()) throw new Error('Firebase Admin is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY.');
  const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY!);
  app = getApps()[0] || initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID!,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL!,
      privateKey,
    }),
  });
  return app;
}

export function getAdminAuth() {
  return getAuth(getFirebaseAdminApp());
}

export async function verifyFirebaseIdToken(idToken: string, checkRevoked = false) {
  try {
    return await getAdminAuth().verifyIdToken(idToken, checkRevoked);
  } catch {
    throw Object.assign(new Error('Invalid or expired authentication token'), { status: 401 });
  }
}
