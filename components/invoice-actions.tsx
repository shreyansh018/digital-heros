'use client';

import { useEffect, useState } from 'react';

export type InvoiceActionsInvoice = {
  id: string;
  invoiceNumber?: string | null;
  originalName?: string | null;
  metadata?: Record<string, unknown> | null;
};

type InvoiceActionsProps = {
  orderId: string;
  initialInvoice?: InvoiceActionsInvoice | null;
};

function invoiceNumber(invoice: InvoiceActionsInvoice | null) {
  if (!invoice) return '';
  const fromMetadata = invoice.metadata?.invoiceNumber;
  return invoice.invoiceNumber || (typeof fromMetadata === 'string' ? fromMetadata : '');
}

export function InvoiceActions({ orderId, initialInvoice = null }: InvoiceActionsProps) {
  const [invoice, setInvoice] = useState<InvoiceActionsInvoice | null>(initialInvoice);
  const [busy, setBusy] = useState<'generate' | 'download' | ''>('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (initialInvoice) return;
    let active = true;
    fetch(`/api/invoices?orderId=${encodeURIComponent(orderId)}`)
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json();
      })
      .then((data) => {
        if (active && data?.invoice) setInvoice(data.invoice);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [initialInvoice, orderId]);

  async function generate() {
    setBusy('generate');
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not generate invoice');
      setInvoice(data.invoice);
      setMessage(`Invoice ${invoiceNumber(data.invoice)} is ready to download.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not generate invoice');
    } finally {
      setBusy('');
    }
  }

  async function download() {
    if (!invoice) return;
    setBusy('download');
    setError('');
    setMessage('');
    try {
      const response = await fetch(`/api/invoices/${encodeURIComponent(invoice.id)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not download invoice');
      const url = data.downloadUrl || data.invoice?.downloadUrl || data.invoice?.url;
      if (!url) throw new Error('Invoice download is unavailable');

      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.download = invoice.originalName || `${invoiceNumber(invoice) || 'invoice'}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not download invoice');
    } finally {
      setBusy('');
    }
  }

  const number = invoiceNumber(invoice);
  return (
    <div className="actions-stack">
      {invoice ? (
        <>
          {number && <p className="muted small" style={{ margin: 0 }}>Invoice {number}</p>}
          <button className="button secondary" type="button" disabled={!!busy} onClick={download}>
            {busy === 'download' ? 'Preparing download…' : 'Download invoice'}
          </button>
        </>
      ) : (
        <button className="button secondary" type="button" disabled={!!busy} onClick={generate}>
          {busy === 'generate' ? 'Generating invoice…' : 'Generate invoice'}
        </button>
      )}
      {message && <p className="success-text" role="status">{message}</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
    </div>
  );
}
