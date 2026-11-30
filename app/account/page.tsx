import Link from 'next/link';
import { requireUser } from '@/lib/auth/server';
import { listOrdersForUser } from '@/lib/orders/queries';
import { ReorderButton } from '@/components/reorder-button';
import { ProfileForm } from '@/components/profile-form';
import { redirect } from 'next/navigation';

export default async function Account() {
  const user = await requireUser().catch(() => null);
  if (!user) redirect('/login?next=/account');
  const orders = await listOrdersForUser(user);
  return <main className="wrap page-shell">
    <div className="breadcrumbs"><Link href="/">Home</Link> / Customer account</div>
    <div className="dashboard-title"><div><p className="eyebrow">CUSTOMER SPACE</p><h1>Your orders.</h1><p className="lead">Track orders, proofs, payments, and production status. Signed in as {user.email}.</p></div><Link className="button primary" href="/products/custom-stickers">Start a new order ↗</Link></div>
    <ProfileForm initialName={user.name} email={user.email} />
    <div className="stats-row"><div><small>Total orders</small><strong>{orders.length}</strong></div><div><small>Awaiting proof/payment</small><strong>{orders.filter((order: any) => ['proof_generated', 'proof_approval', 'payment'].includes(order.status)).length}</strong></div><div><small>Completed/Shipped</small><strong>{orders.filter((order: any) => ['completed', 'shipped'].includes(order.status)).length}</strong></div></div>
    <div className="orders-list">{orders.map((order: any) => <article className="order-card" key={order.id}><div className="order-card-top"><div><small>{String(order.orderNumber ?? order.id)}</small><h3>{order.productName || 'Order'}</h3><p>{order.configuration?.widthCm} × {order.configuration?.heightCm} cm · {order.configuration?.material} · Qty {order.configuration?.quantity}</p></div><span className={`status status-${String(order.status).replace(/_/g, '-')}`}>{String(order.status).replace(/_/g, ' ')}</span></div><div className="order-meta"><div><small>Total</small><strong>₹{Math.round(Number(order.total || 0)).toLocaleString('en-IN')}</strong></div><div><small>Payment</small><strong>{order.paymentStatus}</strong></div><div><small>Proof</small><strong>{order.approvedProofVersion ? `Approved v${order.approvedProofVersion}` : order.currentProofVersion ? `v${order.currentProofVersion}` : 'Not generated'}</strong></div></div><div className="order-actions"><Link className="button secondary" href={`/account/orders/${order.id}`}>View details</Link>{!['quote', 'cancelled'].includes(order.status) && <ReorderButton orderId={order.id}>Reorder</ReorderButton>}</div></article>)}{orders.length === 0 && <div className="empty-state"><h3>No orders yet</h3><p>Create your first order from the configurator.</p><Link className="button primary" href="/products/custom-stickers">Configure stickers</Link></div>}</div>
  </main>;
}
