# Implementation status

## Implemented
- Six-division responsive storefront with database-backed, parameter-driven products.
- Server-authoritative pricing, volume discounts, GST-inclusive totals and Xero-ready order data.
- Fabric.js designer with printable-area constraints, bleed/safe guides, text, fonts, colour, image upload and versioned saved designs.
- PNG/JPG/WebP/SVG/PDF and PDF-compatible AI artwork ingestion.
- Server-side proof and print PDF/PNG generation, approved-version binding and CSV variable-data merge.
- Firebase authentication, HTTP-only sessions, role-based authorization and customer/staff data isolation.
- Proof versioning, approval/change requests, payment gating, Razorpay integration and invoice downloads.
- Customer dashboard, profile settings, order history, saved designs, reorder, notifications and receipts.
- Production dashboard with filters, search, pagination, readiness checks, pipeline, reports and archive.
- Admin user status/role management and product/template management API and UI.
- Supabase/Postgres schema, private storage and queued email/print jobs.
- Production deployment at `https://digital-heroes-eight-wheat.vercel.app` on the existing Vercel/Supabase accounts (new-account constraint knowingly waived).
- Supabase `pg_cron`/`pg_net` queue drain scheduled every minute; Firebase production domain authorized; Razorpay test webhook configured.
- Customer artwork submission transition corrected and redeployed; owning customer accounts can now save artwork without staff privileges.

## Remaining operational work
- Configure a verified Resend sending domain and SPF/DKIM/DMARC records; production currently uses `onboarding@resend.dev`, and the restricted API key cannot enumerate domains.
- Verify Firebase Google sign-in with a real Google account; the project-level Google provider is enabled.
- Optionally replace the HTTP queue runner with a persistent worker service if render volume exceeds the scheduled drain capacity.
- Replace concept gallery artwork with approved real-work imagery when supplied.

## Verification
- `npm run typecheck` passes.
- `npm test -- --run` passes: 5 files, 19 tests.
- `npm run build` passes.
- `npx playwright test` passes locally: 8 tests.
- Live public storefront QA passes across all six products, including mobile no-overflow checks and client-side pricing recalculation.
- Live authenticated customer/admin QA passes: role isolation, order creation, design save/readback, proof approval, profile, notifications, uploads, signed downloads, reorder, and admin product/template management.
- Live payment pipeline QA passes in Razorpay test mode: payment-order creation, signed capture webhook, duplicate-event idempotency, invalid-signature rejection, invoice PDF download, queue drain, and print PNG/PDF generation.
- Live VDP QA passes: admin rendering/readback and customer access denial.
- Live file isolation QA passes: customers see proof files but not print-ready files; staff can access production files.
- All QA records and storage objects were cleaned up after each probe.
- Live `/api/status`, authorized `/api/jobs/run`, private storage bucket, `pg_cron`, and `pg_net` checks pass.
- Firebase Admin configuration check confirms the Vercel domain is authorized, Email/Password is enabled, and the `google.com` provider is enabled.
