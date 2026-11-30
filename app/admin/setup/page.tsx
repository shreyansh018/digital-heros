import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { hasRole } from '@/lib/rbac';
import { hasDatabase, hasFirebaseAdmin, hasRazorpay, hasResend, hasSupabaseStorage } from '@/lib/env';
import { getDb } from '@/lib/db';
import { sql } from 'drizzle-orm';

type SetupStatus = {
  ready: boolean;
  checks: {
    env: {
      database: boolean;
      firebaseAdmin: boolean;
      supabaseStorage: boolean;
      razorpay: boolean;
      resend: boolean;
      razorpayMode: string;
    };
    db: {
      ok: boolean;
      error: string | null;
    };
  };
};

async function getStatus(): Promise<SetupStatus> {
  const checks: SetupStatus['checks'] = {
    env: {
      database: hasDatabase(),
      firebaseAdmin: hasFirebaseAdmin(),
      supabaseStorage: hasSupabaseStorage(),
      razorpay: hasRazorpay(),
      resend: hasResend(),
      razorpayMode: process.env.RAZORPAY_MODE || 'test',
    },
    db: { ok: false, error: null as string | null },
  };
  if (hasDatabase()) {
    try {
      const db = getDb();
      await db.execute(sql`select 1`);
      checks.db.ok = true;
    } catch (error: unknown) {
      checks.db.error = error instanceof Error ? error.message : 'DB error';
    }
  }
  return { ready: checks.env.database && checks.env.firebaseAdmin && checks.db.ok, checks };
}

export default async function AdminSetup() {
  const user = await requireUser().catch(() => null);
  if (!user) redirect('/login?next=/admin/setup');
  if (!hasRole(user, 'admin')) redirect('/account');
  const status = await getStatus();
  const checks = status?.checks?.env || {};
  const db = status?.checks?.db || {};
  const links = [
    ['Firebase Console', 'https://console.firebase.google.com/', 'Enable Email/Password + Google, create web app, service account.'],
    ['Supabase Dashboard', 'https://supabase.com/dashboard', 'Set DATABASE_URL, API keys, run migrations, create private storage buckets.'],
    ['Razorpay Dashboard (TEST mode)', 'https://dashboard.razorpay.com/', 'Rotate exposed keys, set test key/secret/webhook secret, configure webhook.'],
    ['Resend API Keys', 'https://resend.com/api-keys', 'Create API key and set EMAIL_FROM/REPLY_TO.'],
    ['Resend Domains', 'https://resend.com/domains', 'Verify domain SPF/DKIM/DMARC for production.'],
    ['Vercel Dashboard', 'https://vercel.com/dashboard', 'Configure Preview/Production env vars and deploy.'],
  ];
  return <main className="wrap page-shell">
    <div className="breadcrumbs"><Link href="/admin">Admin</Link> / Setup</div>
    <div className="dashboard-title">
      <div>
        <p className="eyebrow">PRODUCTION SETUP</p>
        <h1>Credentials & <em>readiness.</em></h1>
        <p className="lead">Open the dashboards below, provide credentials in <code>.env.local</code> (local) and Vercel environment variables (deploy). Rotate any secrets previously shared in chat.</p>
      </div>
    </div>
    <section className="panel">
      <h2>Readiness</h2>
      <pre className="code-block">{JSON.stringify({ ready: status.ready, env: checks, db }, null, 2)}</pre>
      <p className="micro">Ready requires database, Firebase Admin credentials, and a working database connection. Razorpay, Resend, and Supabase Storage are required for full production flows.</p>
    </section>
    <section className="panel">
      <h2>Credential links</h2>
      <ul className="simple-list">
        {links.map(([name, href, description]) => (
          <li key={href}>
            <a href={href} target="_blank" rel="noreferrer"><strong>{name}</strong></a>
            <div className="micro">{description}</div>
          </li>
        ))}
      </ul>
    </section>
    <section className="panel">
      <h2>After credentials</h2>
      <pre className="code-block">{`npm run db:migrate
npm run db:seed
npm run dev
npm run worker  # separate terminal
# verify http://localhost:3000/api/status`}</pre>
    </section>
  </main>;
}
