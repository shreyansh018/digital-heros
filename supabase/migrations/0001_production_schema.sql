-- Digital Heroes production schema (Supabase Postgres target: egigomejxdmpxlcjvlcs)
-- Identity: Firebase Auth; business data/roles in Postgres.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN CREATE TYPE app_role AS ENUM ('customer','admin','designer','production'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE order_status AS ENUM ('quote','order_created','artwork_submitted','proof_generated','proof_approval','payment','production','completed','shipped','cancelled'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE proof_status AS ENUM ('pending','changes_requested','approved','superseded'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE payment_status AS ENUM ('created','authorized','captured','failed','refunded','partially_refunded'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE job_status AS ENUM ('queued','processing','completed','failed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid text NOT NULL UNIQUE,
  email text NOT NULL UNIQUE,
  name text NOT NULL DEFAULT '',
  email_verified boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  assigned_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

CREATE TABLE IF NOT EXISTS staff_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  role app_role NOT NULL,
  invited_by uuid NOT NULL REFERENCES users(id),
  token text NOT NULL UNIQUE,
  accepted_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_divisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS print_specs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  dpi int NOT NULL DEFAULT 300,
  bleed_mm numeric(8,2) NOT NULL DEFAULT 3,
  safe_margin_mm numeric(8,2) NOT NULL DEFAULT 5,
  trim_width_mm numeric(10,2),
  trim_height_mm numeric(10,2),
  color_mode text NOT NULL DEFAULT 'RGB',
  trim_marks boolean NOT NULL DEFAULT true,
  crop_marks boolean NOT NULL DEFAULT true,
  allowed_formats jsonb NOT NULL DEFAULT '["png","jpg","jpeg","svg","pdf"]'::jsonb,
  font_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  division_id uuid REFERENCES product_divisions(id),
  print_spec_id uuid REFERENCES print_specs(id),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  base_price numeric(12,2) NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  config_schema jsonb NOT NULL DEFAULT '{}'::jsonb,
  pricing_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  customer_id uuid NOT NULL REFERENCES users(id),
  product_id uuid REFERENCES products(id),
  assigned_designer_id uuid REFERENCES users(id),
  status order_status NOT NULL DEFAULT 'quote',
  configuration jsonb NOT NULL DEFAULT '{}'::jsonb,
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  tax_amount numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'INR',
  current_proof_version int NOT NULL DEFAULT 0,
  approved_proof_version int,
  approved_at timestamptz,
  approved_by uuid REFERENCES users(id),
  payment_status payment_status NOT NULL DEFAULT 'created',
  cancelled_at timestamptz,
  cancellation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status order_status,
  to_status order_status NOT NULL,
  actor_id uuid REFERENCES users(id),
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS design_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES orders(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL DEFAULT 'Untitled design',
  current_version int NOT NULL DEFAULT 1,
  document_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  width_mm numeric(10,2),
  height_mm numeric(10,2),
  bleed_mm numeric(8,2) DEFAULT 3,
  dpi int DEFAULT 300,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS design_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  design_document_id uuid NOT NULL REFERENCES design_documents(id) ON DELETE CASCADE,
  version int NOT NULL,
  document_json jsonb NOT NULL,
  preview_path text,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(design_document_id, version)
);

CREATE TABLE IF NOT EXISTS files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES users(id),
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  kind text NOT NULL,
  bucket text NOT NULL,
  path text NOT NULL,
  original_name text,
  mime_type text,
  size_bytes int,
  checksum text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  version int NOT NULL,
  status proof_status NOT NULL DEFAULT 'pending',
  design_version_id uuid REFERENCES design_versions(id),
  file_id uuid REFERENCES files(id),
  customer_note text,
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(order_id, version)
);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'razorpay',
  provider_order_id text,
  provider_payment_id text,
  provider_signature text,
  amount numeric(12,2) NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  status payment_status NOT NULL DEFAULT 'created',
  receipt text,
  idempotency_key text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  captured_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  processed_at timestamptz,
  status text NOT NULL DEFAULT 'received',
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, event_id)
);

CREATE TABLE IF NOT EXISTS refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  provider_refund_id text,
  amount numeric(12,2) NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid REFERENCES notifications(id) ON DELETE SET NULL,
  channel text NOT NULL DEFAULT 'email',
  provider text NOT NULL DEFAULT 'resend',
  recipient text NOT NULL,
  template text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  provider_message_id text,
  error text,
  attempts int NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES users(id),
  actor_role text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  before jsonb,
  after jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  status job_status NOT NULL DEFAULT 'queued',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb,
  error text,
  attempts int NOT NULL DEFAULT 0,
  max_attempts int NOT NULL DEFAULT 5,
  run_after timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vdp_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES orders(id) ON DELETE CASCADE,
  created_by uuid REFERENCES users(id),
  status job_status NOT NULL DEFAULT 'queued',
  input_file_id uuid REFERENCES files(id),
  output_file_id uuid REFERENCES files(id),
  row_count int NOT NULL DEFAULT 0,
  error_count int NOT NULL DEFAULT 0,
  manifest jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS users_firebase_uid_idx ON users(firebase_uid);
CREATE INDEX IF NOT EXISTS orders_customer_idx ON orders(customer_id);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status);
CREATE INDEX IF NOT EXISTS order_status_history_order_idx ON order_status_history(order_id);
CREATE INDEX IF NOT EXISTS proofs_order_idx ON proofs(order_id);
CREATE INDEX IF NOT EXISTS payments_order_idx ON payments(order_id);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id);
CREATE INDEX IF NOT EXISTS jobs_status_run_after_idx ON jobs(status, run_after);
CREATE INDEX IF NOT EXISTS audit_log_order_idx ON audit_log(order_id);

-- Seed base data
INSERT INTO product_divisions (slug, name, description, sort_order) VALUES
('labels-stickers','Labels & Stickers','Custom sizes, materials and finishes',1),
('race-event-numbers','Race & Event Numbers','Variable names, numbers and bulk runs',2),
('mtb-boards','MTB Boards','Durable custom race plates',3),
('stamps','Stamps','Business and personal stamps',4),
('trophies','Trophies','Awards made for the moment',5),
('laser-cut-work','Laser-cut Work','Precision-cut custom pieces',6)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO print_specs (name, dpi, bleed_mm, safe_margin_mm, color_mode, trim_marks, crop_marks, allowed_formats)
VALUES ('Default Sticker Print Spec', 300, 3, 5, 'RGB', true, true, '["png","jpg","jpeg","svg","pdf"]'::jsonb)
ON CONFLICT DO NOTHING;

INSERT INTO products (division_id, print_spec_id, slug, name, description, base_price, active, config_schema, pricing_rules)
SELECT d.id, ps.id, 'custom-stickers', 'Custom Stickers', 'Custom-size stickers in paper or durable vinyl.', 0, true,
'{"widthCm":{"min":1,"max":100,"unit":"cm"},"heightCm":{"min":1,"max":100,"unit":"cm"},"materials":["paper","vinyl"],"quantity":{"min":50,"max":100000}}'::jsonb,
'{"type":"sticker_area","setupFee":100,"materials":{"paper":0.08,"vinyl":0.12},"discounts":[{"minQty":1000,"rate":0.2},{"minQty":500,"rate":0.1},{"minQty":100,"rate":0.05}]}'::jsonb
FROM product_divisions d, print_specs ps
WHERE d.slug='labels-stickers' AND ps.name='Default Sticker Print Spec'
ON CONFLICT (slug) DO NOTHING;
