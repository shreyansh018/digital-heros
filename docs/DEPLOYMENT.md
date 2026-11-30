# Deployment

This is the exact, reproducible deployment path for a Vercel project and Supabase database, with no committed secrets. It works for a new project or an existing project that has been rotated and prepared for this application.

## 1. Supabase project

1. Create or select the Supabase project dedicated to this application.
2. Copy from **Project Settings → API**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
3. Copy the **pooler** connection string (**Project Settings → Database → Connection pooling**) into `DATABASE_URL`. Use port `6543` for the app and the direct/session connection for migrations if the pooler rejects DDL.
4. Apply migrations in order:

```bash
# with the new project's DATABASE_URL exported
psql "$DATABASE_URL" -f supabase/migrations/0001_production_schema.sql
psql "$DATABASE_URL" -f supabase/migrations/0002_admin_management.sql
# or, if the migration history matches the schema:
npm run db:migrate
```

5. Create the private storage buckets:

```bash
node --env-file=.env.local scripts/setup-storage.mjs
```

6. Seed the catalogue:

```bash
npm run db:seed
```

## 2. Firebase (identity only)

Firebase stays the identity provider; no data lives there.

1. **Authentication → Sign-in method**: enable Email/Password and Google.
2. **Authentication → Settings → Authorized domains**: add the Vercel production domain and the preview wildcard if needed.
3. Keep the existing service account values (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`).

## 3. Vercel project

1. Create or select the Vercel project connected to this repository.
2. Framework preset: Next.js. Build command `npm run build`. Install `npm install`.
3. Add every variable from `.env.example` under **Production** (and Preview if used):
   - `NEXT_PUBLIC_APP_URL` = the production URL
   - Firebase client + admin values
   - Supabase URL/anon/service-role and `DATABASE_URL`
   - rotated `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`
   - `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`
   - a fresh `SESSION_SECRET` (the app refuses to boot in production with the development default)
   - `CRON_SECRET` if the HTTP job runner is used
4. Deploy, then set `NEXT_PUBLIC_APP_URL` to the final domain and redeploy.

## 4. Background jobs

Proof/print rendering, VDP batches and email retries are queued in the `jobs` table. One of these must run:

- **Persistent worker (preferred):** deploy `npm run worker` as a small always-on service (Railway/Render/Fly/VM) with the same env vars.
- **HTTP runner:** call `GET /api/jobs/run` with `Authorization: Bearer $CRON_SECRET` from a scheduler every minute. Vercel Hobby cron only runs daily, so use an external pinger (for example cron-job.org or a Supabase `pg_cron` + `pg_net` job) if the account is not on Pro.

Without one of these, proofs, print files and emails stay queued.

## 5. Payment webhook

In Razorpay, set the webhook to:

```
https://<production-domain>/api/webhooks/razorpay
```

Enable payment and refund events and use the same `RAZORPAY_WEBHOOK_SECRET` as the environment.

## 6. Resend

Verify a sending domain (SPF/DKIM/DMARC) and set `EMAIL_FROM` to an address on that domain. Until then, Resend test mode only delivers to the account owner's address.

The repository's default `EMAIL_FROM` value is an example only. Do not use it for production delivery.

## 7. Provision test accounts

Create the Firebase users, then grant roles in Postgres:

```bash
node --env-file=.env.local scripts/bootstrap-user.mjs <firebaseUid> <email> "Admin Name" admin
node --env-file=.env.local scripts/bootstrap-user.mjs <firebaseUid> <email> "Customer Name" customer
```

Do not grant `customer` to staff; the app separates staff from customer-only actions even when legacy roles exist.

Existing accounts can be granted a role without creating a new user:

```bash
node --env-file=.env.local scripts/grant-role.mjs <email> admin
```

### Optional setup utilities

- `scripts/setup-firebase-domains.mjs <domain>` — authorize a Firebase Auth domain.
- `scripts/setup-razorpay-webhook.mjs [base-url]` — create/update the Razorpay webhook.
- `scripts/setup-job-scheduler.mjs <base-url>` — schedule the HTTP job runner through Supabase `pg_cron`/`pg_net`.

## 8. Post-deploy verification

```bash
curl -s https://<domain>/api/status
npx playwright test
```

Then run the manual journey: signup/login → configure → design/upload → proof approval → payment → production advance → print file download → invoice → reorder, as both customer and admin.
