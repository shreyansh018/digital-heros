import { createHash } from 'crypto';
import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { files, orders, payments, products, users } from '@/lib/db/schema';
import { hasRole, type SessionUser } from '@/lib/rbac';
import { createSignedDownloadUrl, uploadPrivateFile } from '@/lib/storage';
import { buildInvoicePdf } from './pdf';
import {
  INVOICE_BUCKET,
  INVOICE_FILE_KIND,
  type InvoiceFile,
  type InvoiceMetadata,
  type InvoiceRecord,
} from './types';

type OrderRow = typeof orders.$inferSelect;
type PaymentRow = typeof payments.$inferSelect;

function invoiceError(message: string, status: number) {
  return Object.assign(new Error(message), { status });
}

function assertInvoiceAccess(actor: SessionUser, order: OrderRow) {
  if (order.customerId !== actor.id && !hasRole(actor, 'admin')) {
    throw invoiceError('Forbidden', 403);
  }
}

export function buildInvoiceNumber(orderNumber: number, paymentId: string) {
  const paymentPart = paymentId.replace(/-/g, '').slice(0, 8).toUpperCase();
  return `DH-${String(orderNumber).padStart(6, '0')}-${paymentPart}`;
}

async function getOrder(orderId: string, actor: SessionUser) {
  const order = await getDb().query.orders.findFirst({ where: eq(orders.id, orderId) });
  if (!order) throw invoiceError('Order not found', 404);
  assertInvoiceAccess(actor, order);
  return order;
}

async function getCapturedPayment(orderId: string, paymentId?: string) {
  const db = getDb();
  const payment = paymentId
    ? await db.query.payments.findFirst({ where: and(eq(payments.id, paymentId), eq(payments.orderId, orderId)) })
    : await db.query.payments.findFirst({
        where: and(eq(payments.orderId, orderId), eq(payments.status, 'captured')),
        orderBy: [desc(payments.capturedAt), desc(payments.createdAt)],
      });

  if (payment?.status === 'captured') return payment;
  if (!payment && paymentId) throw invoiceError('Captured payment record not found', 404);

  const existingPayment = payment ?? await db.query.payments.findFirst({ where: eq(payments.orderId, orderId) });
  if (!existingPayment) throw invoiceError('Payment record not found', 404);
  throw invoiceError('A captured payment is required before accessing an invoice', 409);
}

async function findInvoiceFile(orderId: string) {
  return getDb().query.files.findFirst({
    where: and(
      eq(files.orderId, orderId),
      eq(files.kind, INVOICE_FILE_KIND),
      eq(files.bucket, INVOICE_BUCKET),
    ),
    orderBy: [desc(files.createdAt)],
  });
}

function metadataOf(file: InvoiceFile) {
  return file.metadata as Partial<InvoiceMetadata>;
}

async function withDownloadUrl(file: InvoiceFile, fallbackPayment: PaymentRow, order: OrderRow): Promise<InvoiceRecord> {
  const metadata = metadataOf(file);
  const invoiceNumber = metadata.invoiceNumber ?? buildInvoiceNumber(order.orderNumber, fallbackPayment.id);
  const downloadUrl = await createSignedDownloadUrl(INVOICE_BUCKET, file.path, 60 * 10);
  return { ...file, invoiceNumber, url: downloadUrl, downloadUrl };
}

function decimal(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount.toFixed(2) : '0.00';
}

function invoiceMetadata(args: {
  order: OrderRow;
  payment: PaymentRow;
  customer: typeof users.$inferSelect | undefined;
  product: typeof products.$inferSelect | null | undefined;
  invoiceNumber: string;
  invoiceDate: Date;
}): InvoiceMetadata {
  const { order, payment, customer, product, invoiceNumber, invoiceDate } = args;
  const subtotal = decimal(order.subtotal);
  const taxAmount = decimal(order.taxAmount);
  const total = decimal(order.total);
  const currency = (order.currency || payment.currency || 'INR').toUpperCase();
  const configuredQuantity = Number(order.configuration?.quantity ?? 1);
  const quantity = Number.isFinite(configuredQuantity) && configuredQuantity > 0
    ? Math.floor(configuredQuantity)
    : 1;
  const subtotalNumber = Number(subtotal);
  const taxNumber = Number(taxAmount);
  const totalNumber = Number(total);
  const inclusive = taxNumber > 0 && Math.abs(totalNumber - subtotalNumber) < 0.01;
  const taxableAmount = inclusive ? subtotalNumber - taxNumber : subtotalNumber;
  const ratePercent = taxableAmount > 0 && taxNumber > 0
    ? ((taxNumber / taxableAmount) * 100).toFixed(4)
    : '0.0000';

  return {
    schemaVersion: 1,
    invoiceNumber,
    invoiceDate: invoiceDate.toISOString(),
    orderId: order.id,
    orderNumber: String(order.orderNumber),
    paymentId: payment.id,
    customer: {
      id: order.customerId,
      name: customer?.name || 'Customer',
      email: customer?.email || '',
    },
    currency,
    lineItems: [{
      lineId: `${order.id}:1`,
      productId: order.productId,
      description: product?.name || 'Custom print order',
      quantity,
      unitAmount: decimal(subtotalNumber / quantity),
      subtotal,
      taxAmount,
      total,
      configuration: order.configuration,
    }],
    taxLines: [{
      name: 'GST',
      ratePercent,
      amount: taxAmount,
      inclusive,
    }],
    totals: { subtotal, taxAmount, total, currency },
    payment: {
      provider: payment.provider,
      providerOrderId: payment.providerOrderId,
      providerPaymentId: payment.providerPaymentId,
      receipt: payment.receipt,
      amount: decimal(payment.amount),
      currency: (payment.currency || currency).toUpperCase(),
      capturedAt: payment.capturedAt?.toISOString() ?? null,
    },
  };
}

export async function generateInvoice(orderId: string, actor: SessionUser) {
  const db = getDb();
  const order = await getOrder(orderId, actor);
  const payment = await getCapturedPayment(orderId);
  const existing = await findInvoiceFile(orderId);
  if (existing) {
    return { invoice: await withDownloadUrl(existing, payment, order), created: false };
  }

  const [customer, product] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, order.customerId) }),
    order.productId
      ? db.query.products.findFirst({ where: eq(products.id, order.productId) })
      : Promise.resolve(undefined),
  ]);
  const invoiceNumber = buildInvoiceNumber(order.orderNumber, payment.id);
  const invoiceDate = payment.capturedAt ?? payment.updatedAt ?? payment.createdAt;
  const metadata = invoiceMetadata({ order, payment, customer, product, invoiceNumber, invoiceDate });
  const pdf = await buildInvoicePdf(metadata);
  const path = `orders/${order.id}/${invoiceNumber}.pdf`;

  await uploadPrivateFile({
    bucket: INVOICE_BUCKET,
    path,
    body: pdf,
    contentType: 'application/pdf',
    upsert: true,
  });

  const [file] = await db.insert(files).values({
    ownerId: order.customerId,
    orderId: order.id,
    kind: INVOICE_FILE_KIND,
    bucket: INVOICE_BUCKET,
    path,
    originalName: `${invoiceNumber}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: pdf.byteLength,
    checksum: createHash('sha256').update(pdf).digest('hex'),
    metadata,
  }).returning();

  return { invoice: await withDownloadUrl(file, payment, order), created: true };
}

export async function getOrderInvoice(orderId: string, actor: SessionUser) {
  const order = await getOrder(orderId, actor);
  const payment = await getCapturedPayment(orderId);
  const file = await findInvoiceFile(orderId);
  if (!file) return null;
  return withDownloadUrl(file, payment, order);
}

export async function getInvoiceById(fileId: string, actor: SessionUser) {
  const db = getDb();
  const file = await db.query.files.findFirst({
    where: and(
      eq(files.id, fileId),
      eq(files.kind, INVOICE_FILE_KIND),
      eq(files.bucket, INVOICE_BUCKET),
    ),
  });
  if (!file?.orderId) throw invoiceError('Invoice not found', 404);

  const order = await getOrder(file.orderId, actor);
  const paymentId = metadataOf(file).paymentId;
  const payment = await getCapturedPayment(order.id, paymentId);
  return withDownloadUrl(file, payment, order);
}
