# Architecture & Implementation Notes

## Finalized decisions implemented
- Razorpay **test mode** architecture with env-driven cutover (`RAZORPAY_MODE`).
- Firebase Auth (email/password + Google) for identity; Firebase Admin SDK server verification; HTTP-only app session cookie.
- PostgreSQL/Supabase as system of record for profiles, roles, orders, proofs, payments, notifications, audit, jobs.
- RBAC roles: `customer`, `admin`, `designer`, `production` with server-side enforcement.
- Order workflow: `quote -> order_created -> artwork_submitted -> proof_generated -> proof_approval -> payment -> production -> completed -> shipped`.
- Production gate: approved proof + verified captured payment required.
- Resend notification service foundation + in-app notifications.
- Print spec defaults: 300 DPI, 3mm bleed, RGB now/CMYK extensible, trim/crop marks, mm dimensions, allowed formats PNG/JPG/JPEG/SVG/PDF.

## Important operational constraints
- **Secrets in chat must be rotated.** Do not use exposed Razorpay keys.
- Supabase PostgreSQL is the system of record; the project identifier belongs in deployment configuration, not source code.
- This pass creates a production-oriented foundation; heavy rendering (Playwright/PDF/VDP) should run in a dedicated worker deployment.
- Before live production: apply migrations, configure Firebase/Supabase/Resend/Razorpay env vars, set webhook secrets, verify domains, run tests, and complete security review.
