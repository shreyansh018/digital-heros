'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { ProductionOrderStatus } from '@/lib/orders/reporting';
import styles from './production.module.css';

const nextStep = {
  payment: { status: 'production', label: 'Start production' },
  production: { status: 'completed', label: 'Mark completed' },
  completed: { status: 'shipped', label: 'Mark shipped' },
} as const;

export function AdvancePipelineButton({
  orderId,
  status,
}: {
  orderId: string;
  status: Exclude<ProductionOrderStatus, 'shipped'>;
}) {
  const router = useRouter();
  const [isRefreshing, startTransition] = useTransition();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const step = nextStep[status];
  const busy = isSubmitting || isRefreshing;

  async function advance() {
    setIsSubmitting(true);
    setError('');
    try {
      const response = await fetch(`/api/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: step.status }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not update this order');
      startTransition(() => router.refresh());
      setIsSubmitting(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update this order');
      setIsSubmitting(false);
    }
  }

  return (
    <div className={styles.advanceAction}>
      <button
        className="button primary sm"
        type="button"
        onClick={advance}
        disabled={busy}
      >
        {busy ? 'Updating…' : step.label}
      </button>
      {error && (
        <p className={styles.actionError} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
