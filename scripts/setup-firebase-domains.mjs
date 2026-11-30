import { GoogleAuth } from 'google-auth-library';

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n');

if (!projectId || !clientEmail || !privateKey) {
  console.error('Firebase admin credentials are missing.');
  process.exit(1);
}

const domain = process.argv[2];
if (!domain) {
  console.error('usage: node scripts/setup-firebase-domains.mjs <domain>');
  process.exit(1);
}

const auth = new GoogleAuth({
  credentials: { client_email: clientEmail, private_key: privateKey },
  scopes: ['https://www.googleapis.com/auth/cloud-platform'],
});

const client = await auth.getClient();
const base = `https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/config`;

const current = await client.request({ url: base, method: 'GET' });
const domains = new Set(current.data.authorizedDomains || []);
console.log('current domains:', [...domains].join(', '));

if (domains.has(domain)) {
  console.log('domain already authorized:', domain);
  process.exit(0);
}

domains.add(domain);
const updated = await client.request({
  url: `${base}?updateMask=authorizedDomains`,
  method: 'PATCH',
  data: { authorizedDomains: [...domains] },
});
console.log('authorized domains:', (updated.data.authorizedDomains || []).join(', '));
console.log('added:', domain);
