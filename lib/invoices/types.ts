import type { files } from '@/lib/db/schema';

export const INVOICE_BUCKET = 'invoices';
export const INVOICE_FILE_KIND = 'invoice_pdf';

export type InvoiceFile = typeof files.$inferSelect;

export type InvoiceLineItem = {
  lineId: string;
  productId: string | null;
  description: string;
  quantity: number;
  unitAmount: string;
  subtotal: string;
  taxAmount: string;
  total: string;
  configuration: Record<string, unknown>;
};

export type InvoiceTaxLine = {
  name: string;
  ratePercent: string;
  amount: string;
  inclusive: boolean;
};

/** Stable, accounting-friendly data retained with the invoice file for exports. */
export type InvoiceMetadata = {
  schemaVersion: 1;
  invoiceNumber: string;
  invoiceDate: string;
  orderId: string;
  orderNumber: string;
  paymentId: string;
  customer: {
    id: string;
    name: string;
    email: string;
  };
  currency: string;
  lineItems: InvoiceLineItem[];
  taxLines: InvoiceTaxLine[];
  totals: {
    subtotal: string;
    taxAmount: string;
    total: string;
    currency: string;
  };
  payment: {
    provider: string;
    providerOrderId: string | null;
    providerPaymentId: string | null;
    receipt: string | null;
    amount: string;
    currency: string;
    capturedAt: string | null;
  };
};

export type InvoiceRecord = InvoiceFile & {
  invoiceNumber: string;
  url: string;
  downloadUrl: string;
};
