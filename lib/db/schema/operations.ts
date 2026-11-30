import { pgTable, text, timestamp, uuid, integer, jsonb, numeric, index, boolean } from 'drizzle-orm/pg-core';
import { orders, users, proofStatusEnum, paymentStatusEnum, jobStatusEnum } from './core';

export const designDocuments = pgTable('design_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').notNull().references(() => users.id),
  title: text('title').notNull().default('Untitled design'),
  currentVersion: integer('current_version').notNull().default(1),
  documentJson: jsonb('document_json').$type<Record<string, unknown>>().notNull().default({}),
  widthMm: numeric('width_mm', { precision: 10, scale: 2 }),
  heightMm: numeric('height_mm', { precision: 10, scale: 2 }),
  bleedMm: numeric('bleed_mm', { precision: 8, scale: 2 }).default('3'),
  dpi: integer('dpi').default(300),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('design_documents_order_idx').on(t.orderId), index('design_documents_customer_idx').on(t.customerId)]);

export const designVersions = pgTable('design_versions', {
  id: uuid('id').defaultRandom().primaryKey(),
  designDocumentId: uuid('design_document_id').notNull().references(() => designDocuments.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  documentJson: jsonb('document_json').$type<Record<string, unknown>>().notNull(),
  previewPath: text('preview_path'),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('design_versions_doc_idx').on(t.designDocumentId)]);

export const files = pgTable('files', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').references(() => users.id),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
  kind: text('kind').notNull(), // upload, proof_preview, print_pdf, print_png, vdp_manifest, vdp_zip
  bucket: text('bucket').notNull(),
  path: text('path').notNull(),
  originalName: text('original_name'),
  mimeType: text('mime_type'),
  sizeBytes: integer('size_bytes'),
  checksum: text('checksum'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('files_order_idx').on(t.orderId), index('files_owner_idx').on(t.ownerId)]);

export const proofs = pgTable('proofs', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  status: proofStatusEnum('status').notNull().default('pending'),
  designVersionId: uuid('design_version_id').references(() => designVersions.id),
  fileId: uuid('file_id').references(() => files.id),
  customerNote: text('customer_note'),
  reviewedBy: uuid('reviewed_by').references(() => users.id),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  approvedBy: uuid('approved_by').references(() => users.id),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('proofs_order_idx').on(t.orderId)]);

export const payments = pgTable('payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull().default('razorpay'),
  providerOrderId: text('provider_order_id'),
  providerPaymentId: text('provider_payment_id'),
  providerSignature: text('provider_signature'),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  currency: text('currency').notNull().default('INR'),
  status: paymentStatusEnum('status').notNull().default('created'),
  receipt: text('receipt'),
  idempotencyKey: text('idempotency_key'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  capturedAt: timestamp('captured_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('payments_order_idx').on(t.orderId), index('payments_provider_order_idx').on(t.providerOrderId)]);

export const webhookEvents = pgTable('webhook_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  provider: text('provider').notNull(),
  eventId: text('event_id').notNull(),
  eventType: text('event_type').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }),
  status: text('status').notNull().default('received'),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('webhook_events_event_idx').on(t.provider, t.eventId)]);

export const refunds = pgTable('refunds', {
  id: uuid('id').defaultRandom().primaryKey(),
  paymentId: uuid('payment_id').notNull().references(() => payments.id, { onDelete: 'cascade' }),
  providerRefundId: text('provider_refund_id'),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  status: text('status').notNull().default('pending'),
  reason: text('reason'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('notifications_user_idx').on(t.userId)]);

export const notificationDeliveries = pgTable('notification_deliveries', {
  id: uuid('id').defaultRandom().primaryKey(),
  notificationId: uuid('notification_id').references(() => notifications.id, { onDelete: 'set null' }),
  channel: text('channel').notNull().default('email'),
  provider: text('provider').notNull().default('resend'),
  recipient: text('recipient').notNull(),
  template: text('template').notNull(),
  status: text('status').notNull().default('queued'),
  providerMessageId: text('provider_message_id'),
  error: text('error'),
  attempts: integer('attempts').notNull().default(0),
  lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const auditLog = pgTable('audit_log', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorId: uuid('actor_id').references(() => users.id),
  actorRole: text('actor_role'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
  before: jsonb('before').$type<Record<string, unknown>>(),
  after: jsonb('after').$type<Record<string, unknown>>(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('audit_log_order_idx').on(t.orderId), index('audit_log_entity_idx').on(t.entityType, t.entityId)]);

export const jobs = pgTable('jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  type: text('type').notNull(), // render_proof, render_print, vdp_batch, email_retry
  status: jobStatusEnum('status').notNull().default('queued'),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  result: jsonb('result').$type<Record<string, unknown>>(),
  error: text('error'),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(5),
  runAfter: timestamp('run_after', { withTimezone: true }).defaultNow().notNull(),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index('jobs_status_run_after_idx').on(t.status, t.runAfter)]);

export const vdpBatches = pgTable('vdp_batches', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').references(() => users.id),
  status: jobStatusEnum('status').notNull().default('queued'),
  inputFileId: uuid('input_file_id').references(() => files.id),
  outputFileId: uuid('output_file_id').references(() => files.id),
  rowCount: integer('row_count').notNull().default(0),
  errorCount: integer('error_count').notNull().default(0),
  manifest: jsonb('manifest').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
