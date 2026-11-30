# Credentials & Setup Links

> **Security**: Rotate any secrets previously shared in chat. Never commit `.env.local` or paste secrets into source.

## 1) Firebase Auth (identity only)
- Console: https://console.firebase.google.com/
- Create/select project for Digital Heroes, enable **Authentication > Sign-in method**: Email/Password + Google.
- Add authorized domains: `localhost`, your Vercel domain.
- Create Web App and copy client config to `.env.local` `NEXT_PUBLIC_FIREBASE_*`.
- Create service account key (Project settings > Service accounts > Firebase Admin SDK) and set:
  - `FIREBASE_PROJECT_ID`
  - `FIREBASE_CLIENT_EMAIL`
  - `FIREBASE_PRIVATE_KEY` (keep `\n` escaped in env)
- Enable Email verification template/action URL as needed.

## 2) Supabase (Postgres + Storage)
- Dashboard: https://supabase.com/dashboard
- Project settings/API: copy `NEXT_PUBLIC_SUPABASE_URL`, anon key, service role key.
- Database connection string: set `DATABASE_URL` (use pooler/transaction string for serverless; direct for migrations if needed).
- After credentials:
  ```bash
  npm run db:migrate
  npm run db:seed
  ```
- Storage: create **private** buckets: `artwork-originals`, `proofs`, `print-ready`, `invoices`, `vdp-inputs`, `vdp-outputs`.
- Apply RLS/policies so only server service role or authorized signed paths access private files; customer downloads via signed URLs from server.

## 3) Razorpay (TEST mode now; rotate exposed keys)
- Dashboard: https://dashboard.razorpay.com/
- Rotate/regenerate test Key ID/Secret if ever exposed.
- Set in `.env.local`: `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`.
- Create webhook secret and set `RAZORPAY_WEBHOOK_SECRET`.
- Configure webhook URL: `https://<your-domain>/api/webhooks/razorpay` (for local, use tunnel). Enable payment/refund events.
- Live cutover later: replace with live keys, complete KYC, verify webhook, run end-to-end tests; no code change required.

## 4) Resend (transactional email)
- Dashboard/API keys: https://resend.com/api-keys
- Domains: https://resend.com/domains (verify SPF/DKIM/DMARC for production sender)
- Set `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`.

## 5) Vercel (deployment)
- Project/dashboard: https://vercel.com/dashboard
- Add all env vars from `.env.example` to Preview/Production.
- Set build command `npm run build`, install `npm install`.
- Deploy worker separately (cron/VM/container) running `npm run worker` with same DB/env.

## 6) Local run after credentials
```bash
cp .env.example .env.local  # fill values
npm install
npm run db:migrate
npm run db:seed
npm run dev
npm run worker  # separate terminal
```
Check readiness: http://localhost:3000/api/status
