'use client';
import { useState } from 'react';
import type { SessionUser } from '@/lib/rbac/shared';
import { canActAsCustomer, hasRole } from '@/lib/rbac/shared';
import { ReorderButton } from '@/components/reorder-button';

function loadRazorpay() {
  if ((window as any).Razorpay) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-razorpay]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Could not load Razorpay')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpay = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load Razorpay'));
    document.head.appendChild(script);
  });
}

export function OrderActions({ order, user }: { order: any; user: SessionUser }) {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function post(url: string, body: any) {
    setBusy(url+body.action); setMsg(''); setErr('');
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setMsg('Updated successfully. Refreshing...');
      setTimeout(()=>window.location.reload(), 600);
      return data;
    } catch (e: any) { setErr(e.message || 'Request failed'); } finally { setBusy(''); }
  }

  async function pay() {
    setBusy('pay'); setErr(''); setMsg('');
    try {
      const res = await fetch('/api/payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId: order.id }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create payment');
      await loadRazorpay();
      const options = {
        key: data.keyId,
        amount: data.razorpayOrder.amount,
        currency: data.razorpayOrder.currency,
        name: 'Digital Heroes',
        description: `Order #${order.orderNumber}`,
        order_id: data.razorpayOrder.id,
        handler: async function (response: any) {
          await post('/api/payments', { action: 'verify', orderId: order.id, ...response });
        },
        prefill: { email: user.email, name: user.name },
        theme: { color: '#173c30' },
      };
      const rzp = new (window as any).Razorpay(options);
      rzp.open();
    } catch (e: any) { setErr(e.message || 'Payment failed'); } finally { setBusy(''); }
  }

  const canCustomerApprove = canActAsCustomer(user) && order.customerId === user.id && order.currentProofVersion > 0 && order.status !== 'cancelled';
  const canPay = canActAsCustomer(user) && order.customerId === user.id && order.approvedProofVersion && order.paymentStatus !== 'captured';
  const canGenerateProof = hasRole(user, 'admin', 'designer');
  const canMoveProduction = hasRole(user, 'admin', 'production');
  const canReorder = hasRole(user, 'admin') || (hasRole(user, 'customer') && order.customerId === user.id);

  return <section className="panel"><h2>Actions</h2><div className="actions-stack">
    {canReorder && !['quote', 'cancelled'].includes(order.status) && <ReorderButton orderId={order.id}>One-click reorder</ReorderButton>}
    {canGenerateProof && <button className="button secondary" disabled={!!busy} onClick={()=>post('/api/proofs', { action:'generate', orderId: order.id })}>Generate proof v{(order.currentProofVersion||0)+1}</button>}
    {canCustomerApprove && <button className="button primary" disabled={!!busy} onClick={()=>post('/api/proofs', { action:'approve', orderId: order.id, proofVersion: order.currentProofVersion })}>Approve proof v{order.currentProofVersion}</button>}
    {canCustomerApprove && <button className="button ghost" disabled={!!busy} onClick={()=>{ const note = prompt('What changes are needed?') || ''; post('/api/proofs', { action:'request_changes', orderId: order.id, proofVersion: order.currentProofVersion, note }); }}>Request changes</button>}
    {canPay && <button className="button primary" disabled={!!busy} onClick={pay}>Pay with Razorpay (Test)</button>}
    {canMoveProduction && order.status === 'payment' && order.paymentStatus === 'captured' && order.approvedProofVersion && <button className="button secondary" disabled={!!busy} onClick={()=>fetch(`/api/orders/${order.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'production'})}).then(async r=>{if(!r.ok) throw new Error((await r.json()).error); window.location.reload();}).catch(e=>setErr(e.message))}>Move to Production</button>}
    {canMoveProduction && order.status === 'production' && <button className="button secondary" disabled={!!busy} onClick={()=>fetch(`/api/orders/${order.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'completed'})}).then(()=>window.location.reload())}>Mark Completed</button>}
    {canMoveProduction && order.status === 'completed' && <button className="button secondary" disabled={!!busy} onClick={()=>fetch(`/api/orders/${order.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'shipped'})}).then(()=>window.location.reload())}>Mark Shipped</button>}
    {err && <p className="error-text">{err}</p>}{msg && <p className="success-text">{msg}</p>}
  </div></section>;
}
