'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function ReorderButton({
  orderId,
  designDocumentId,
  className = 'button secondary',
  children = 'Reorder',
}: {
  orderId?: string;
  designDocumentId?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, designDocumentId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not reorder');
      router.push(`/account/orders/${data.order.id}`);
      router.refresh();
    } catch (cause: any) {
      setError(cause?.message || 'Could not reorder');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="reorder-control">
      <button className={className} type="button" disabled={busy} onClick={submit}>
        {busy ? 'Creating order…' : children}
      </button>
      {error && <small className="error-text">{error}</small>}
    </span>
  );
}
