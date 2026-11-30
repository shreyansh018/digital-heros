import { pgEnum, pgTable, text, timestamp, uuid, boolean, integer, numeric, jsonb, bigint, index, uniqueIndex, primaryKey } from 'drizzle-orm/pg-core';

export const roleEnum = pgEnum('app_role', ['customer', 'admin', 'designer', 'production']);
export const orderStatusEnum = pgEnum('order_status', ['quote', 'order_created', 'artwork_submitted', 'proof_generated', 'proof_approval', 'payment', 'production', 'completed', 'shipped', 'cancelled']);
export const proofStatusEnum = pgEnum('proof_status', ['pending', 'changes_requested', 'approved', 'superseded']);
export const paymentStatusEnum = pgEnum('payment_status', ['created', 'authorized', 'captured', 'failed', 'refunded', 'partially_refunded']);
export const jobStatusEnum = pgEnum('job_status', ['queued', 'processing', 'completed', 'failed']);

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  firebaseUid: text('firebase_uid').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull().default(''),
  emailVerified: boolean('email_verified').notNull().default(false),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('users_firebase_uid_idx').on(t.firebaseUid)]);

export const userRoles = pgTable('user_roles', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: roleEnum('role').notNull(),
  assignedBy: uuid('assigned_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.role] }), index('user_roles_role_idx').on(t.role)]);

export const staffInvites = pgTable('staff_invites', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull(),
  role: roleEnum('role').notNull(),
  invitedBy: uuid('invited_by').notNull().references(() => users.id),
  token: text('token').notNull().unique(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const productDivisions = pgTable('product_divisions', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const printSpecs = pgTable('print_specs', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  dpi: integer('dpi').notNull().default(300),
  bleedMm: numeric('bleed_mm', { precision: 8, scale: 2 }).notNull().default('3'),
  safeMarginMm: numeric('safe_margin_mm', { precision: 8, scale: 2 }).notNull().default('5'),
  trimWidthMm: numeric('trim_width_mm', { precision: 10, scale: 2 }),
  trimHeightMm: numeric('trim_height_mm', { precision: 10, scale: 2 }),
  colorMode: text('color_mode').notNull().default('RGB'),
  trimMarks: boolean('trim_marks').notNull().default(true),
  cropMarks: boolean('crop_marks').notNull().default(true),
  allowedFormats: jsonb('allowed_formats').$type<string[]>().notNull().default(['png','jpg','jpeg','svg','pdf']),
  fontPolicy: jsonb('font_policy').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: uuid('id').defaultRandom().primaryKey(),
  divisionId: uuid('division_id').references(() => productDivisions.id),
  printSpecId: uuid('print_spec_id').references(() => printSpecs.id),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  basePrice: numeric('base_price', { precision: 12, scale: 2 }).notNull().default('0'),
  active: boolean('active').notNull().default(true),
  configSchema: jsonb('config_schema').$type<Record<string, unknown>>().notNull().default({}),
  pricingRules: jsonb('pricing_rules').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const templates = pgTable('templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  productId: uuid('product_id').references(() => products.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  document: jsonb('document').$type<Record<string, unknown>>().notNull().default({}),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('templates_product_idx').on(t.productId)]);

export const orders = pgTable('orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderNumber: bigint('order_number', { mode: 'number' }).generatedAlwaysAsIdentity(),
  customerId: uuid('customer_id').notNull().references(() => users.id),
  productId: uuid('product_id').references(() => products.id),
  assignedDesignerId: uuid('assigned_designer_id').references(() => users.id),
  status: orderStatusEnum('status').notNull().default('quote'),
  configuration: jsonb('configuration').$type<Record<string, unknown>>().notNull().default({}),
  subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull().default('0'),
  taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull().default('0'),
  total: numeric('total', { precision: 12, scale: 2 }).notNull().default('0'),
  currency: text('currency').notNull().default('INR'),
  currentProofVersion: integer('current_proof_version').notNull().default(0),
  approvedProofVersion: integer('approved_proof_version'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  approvedBy: uuid('approved_by').references(() => users.id),
  paymentStatus: paymentStatusEnum('payment_status').notNull().default('created'),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  cancellationReason: text('cancellation_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('orders_customer_idx').on(t.customerId), index('orders_status_idx').on(t.status)]);

export const orderStatusHistory = pgTable('order_status_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  fromStatus: orderStatusEnum('from_status'),
  toStatus: orderStatusEnum('to_status').notNull(),
  actorId: uuid('actor_id').references(() => users.id),
  reason: text('reason'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('order_status_history_order_idx').on(t.orderId)]);
