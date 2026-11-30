'use client';
import { useState } from 'react';

export function AdminJobControls({ orderId, hasApprovedProof }: { orderId: string; hasApprovedProof: boolean }) {
  const [message, setMessage] = useState('');
  async function queue(type: 'render_proof' | 'render_print') {
    setMessage('Queuing…');
    const response = await fetch('/api/admin/jobs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId, type }) });
    const data = await response.json() as { error?: string };
    setMessage(response.ok ? `${type === 'render_print' ? 'Print output' : 'Proof'} queued.` : (data.error ?? 'Unable to queue job'));
  }
  return <div className="order-actions"><button className="button secondary" onClick={() => void queue('render_proof')}>Regenerate proof</button><button className="button secondary" disabled={!hasApprovedProof} onClick={() => void queue('render_print')}>Regenerate print files</button>{message && <span className="micro" role="status">{message}</span>}</div>;
}
