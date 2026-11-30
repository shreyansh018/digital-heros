import { z } from 'zod';

// Empty env vars (`FOO=`) mean "not configured", not "invalid". Without this,
// `.min(1).optional()` rejects `''` and every request 500s with a validation error.
const optionalString = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().min(1).optional(),
);

const optionalEmail = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().email().optional(),
);

const optionalUrl = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().url().optional(),
);

const serverSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: optionalString,
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  FIREBASE_PROJECT_ID: optionalString,
  FIREBASE_CLIENT_EMAIL: optionalEmail,
  FIREBASE_PRIVATE_KEY: optionalString,
  RAZORPAY_MODE: z.enum(['test', 'live']).default('test'),
  RAZORPAY_KEY_ID: optionalString,
  RAZORPAY_KEY_SECRET: optionalString,
  RAZORPAY_WEBHOOK_SECRET: optionalString,
  NEXT_PUBLIC_RAZORPAY_KEY_ID: optionalString,
  RESEND_API_KEY: optionalString,
  EMAIL_FROM: optionalString,
  EMAIL_REPLY_TO: optionalEmail,
  SESSION_SECRET: z.string().min(32).default('dev-insecure-session-secret-change-me-please-123456'),
  PRINT_DEFAULT_DPI: z.coerce.number().int().positive().default(300),
  PRINT_DEFAULT_BLEED_MM: z.coerce.number().positive().default(3),
  PRINT_DEFAULT_COLOR_MODE: z.enum(['RGB', 'CMYK']).default('RGB'),
  JOB_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(5000),
  CRON_SECRET: optionalString,
});

export type ServerEnv = z.infer<typeof serverSchema>;

function formatIssues(error: z.ZodError) {
  return error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
}

export function getServerEnv(): ServerEnv {
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) throw new Error(`Invalid server env: ${formatIssues(parsed.error)}`);
  if (
    process.env.NODE_ENV === 'production' &&
    parsed.data.SESSION_SECRET === 'dev-insecure-session-secret-change-me-please-123456'
  ) {
    throw new Error('SESSION_SECRET must be explicitly configured in production.');
  }
  return parsed.data;
}

export function hasDatabase() { return !!process.env.DATABASE_URL; }
export function hasFirebaseAdmin() { return !!(process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY); }
export function hasRazorpay() { return !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET); }
export function hasResend() { return !!process.env.RESEND_API_KEY; }
export function hasSupabaseStorage() { return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY); }
