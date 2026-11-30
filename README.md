# Digital Heroes Web-to-Print — Production Foundation

This repository is a production-oriented web-to-print application. It includes Firebase identity, PostgreSQL/Supabase business data, Razorpay test-mode payments, Resend notifications, RBAC, proof/payment-gated workflow, and print/render jobs.

> **Important:** Secrets previously shared in chat must be rotated before use. Never commit real secrets.

## Target stack

- **Frontend/App:** Next.js 15 App Router, React 19, TypeScript
- **Identity:** Firebase Authentication (email/password + Google), Firebase Admin SDK server verification
- **Data:** Supabase PostgreSQL via Drizzle ORM and SQL migrations
- **Storage:** Supabase Storage private buckets (signed server-authorized downloads)
- **Payments:** Razorpay **test mode** architecture (server order creation, signature verification, webhooks, idempotency, refunds, status handling)
- **Email:** Resend transactional emails + in-app notification center
- **Editor/Print:** Fabric.js (editor foundation), versioned JSON design docs, Sharp, Playwright/PDF renderer pipeline (background jobs)

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Configure env**
   ```bash
   cp .env.example .env.local
   ```
   Fill required values. For local dev without all services, UI may load but protected/DB-backed flows require config.
3. **Database migrations (Supabase Postgres)**
   - Configure `DATABASE_URL` for the target Supabase project.
   - Run:
   ```bash
   npm run db:migrate
   ```
   Or apply `supabase/migrations/0001_production_schema.sql` and `supabase/migrations/0002_admin_management.sql` in order through your migration process.
4. **Seed/admin bootstrap**
   ```bash
   npm run db:seed
   ```
5. **Run app**
   ```bash
   npm run dev
   ```
6. **Run worker** (background jobs)
   ```bash
   npm run worker
   ```

## Required environment variables

See `.env.example`. Minimum production set:
- App: `NEXT_PUBLIC_APP_URL`, `SESSION_SECRET`
- Firebase client + admin: `NEXT_PUBLIC_FIREBASE_*`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
- Supabase/Postgres: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`
- Razorpay test: `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`
- Resend: `RESEND_API_KEY`, `EMAIL_FROM`

## Order workflow (server-enforced)

`Quote → Order Created → Artwork Submitted → Proof Generated → Proof Approval → Payment → Production → Completed → Shipped`

Gates:
- Payment only after proof approval.
- Production only after approved proof + verified captured payment.
- Artwork/design change after approval invalidates approval and requires a new proof.
- All transitions audited in `order_status_history` and `audit_log`.

## RBAC

Roles are stored in Postgres (`user_roles`), not trusted from client.
- **Customer:** own profile/designs/orders/proofs/payments/reorder.
- **Admin:** full platform access.
- **Designer:** assigned jobs, proofs, revisions, final artwork, versions.
- **Production:** production-eligible orders, authorized file downloads, stage updates.

## Razorpay (test mode)

- Server creates Razorpay orders with authoritative DB amount.
- Checkout signature verified server-side.
- Webhook endpoint `/api/webhooks/razorpay` verifies `x-razorpay-signature`.
- `webhook_events` provides idempotency/dedupe.
- Refund API supports admin refund creation; webhook reconciliation updates status.
- Live cutover is env/config only after live keys, KYC, webhook, and E2E verification.

## Print defaults / specs

Defaults (product-overridable in `print_specs`):
- 300 DPI
- 3mm bleed
- RGB now, CMYK-extensible pipeline
- Trim/crop marks configurable
- mm physical dimensions
- Allowed formats: PNG/JPG/JPEG/SVG/PDF

## Security notes

- Rotate any credentials exposed in chat.
- Firebase Admin private key and Razorpay/Resend/Supabase service keys are server-only.
- HTTP-only session cookie is used for app session after Firebase token verification.
- RBAC enforced in middleware + route handlers + DB queries.
- Validate all inputs with Zod; audit sensitive actions.

## Scripts

- `npm run dev` - dev server
- `npm run build` / `npm run start`
- `npm run lint` / `npm run typecheck`
- `npm run test` / `npm run test:e2e`
- `npm run db:generate` / `npm run db:migrate` / `npm run db:push` / `npm run db:seed`
- `npm run worker` - background job worker

## Admin capabilities

`/admin` includes user status/role management, product creation and template creation. `/production` carries the searchable pipeline, readiness checks, reports, archive and print-file downloads; `POST /api/admin/jobs` (with UI controls on the order page) requeues proof or print regeneration.

## Deployment

Follow **`docs/DEPLOYMENT.md`** for the reproducible deployment procedure.

Checklist:
- Supabase project: apply `0001_production_schema.sql` and `0002_admin_management.sql`, run `npm run db:seed`, and run `scripts/setup-storage.mjs`.
- Vercel project: configure every `.env.example` variable, including a fresh `SESSION_SECRET`, then deploy.
- Firebase: enable Email/Password + Google and authorize the production domain.
- Resend: verify the sending domain (SPF/DKIM/DMARC).
- Razorpay: configure the test webhook to `/api/webhooks/razorpay`.
- Run jobs: `npm run worker` as an always-on service, or schedule `/api/jobs/run` with `CRON_SECRET`.
- Verify: `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`, then the manual customer/admin journey.

## Project structure

- `app/` — Next.js pages, layouts, and API route handlers
- `components/` — client UI and workflow components
- `lib/` — domain services, validation, RBAC, storage, payments, print, and jobs
- `supabase/migrations/` — versioned database migrations
- `tests/` — unit and domain tests
- `e2e/` — Playwright browser tests
- `scripts/` — seed, worker, user bootstrap, role, storage, and service setup utilities

## Quality gates

Run these before opening a pull request or deploying:

```bash
npm ci
npm run typecheck
npm test -- --run
npm run lint
npm run build
npx playwright test
```

Never commit `.env.local`, QA credentials, generated build output, or service credentials. Safe templates live in `.env.example` and `.env.deploy.local.example`.
