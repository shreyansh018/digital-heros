import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { hasRole } from '@/lib/rbac';
import { listOrdersForUser } from '@/lib/orders/queries';
import { getDb } from '@/lib/db';
import { orders as ordersTable } from '@/lib/db/schema';
import { sql } from 'drizzle-orm';
import { AdminManagement } from '@/components/admin-management';
import { getAdminManagementData, type AdminManagementData } from '@/lib/admin/service';

export default async function Admin() {
  const user = await requireUser().catch(() => null);
  if (!user) redirect('/login?next=/admin');
  if (!hasRole(user, 'admin')) redirect('/account');
  const recentOrders = await listOrdersForUser(user);
  let managementData: AdminManagementData | null = null;
  let managementError = '';
  try {
    managementData = await getAdminManagementData();
  } catch (error: unknown) {
    managementError = error instanceof Error ? error.message : 'Management data could not be loaded.';
  }
  const [totals] = await getDb().select({
    count: sql<number>`count(*)`,
    revenue: sql<string>`coalesce(sum(${ordersTable.total}), 0)`,
  }).from(ordersTable);
  return (
    <main className="wrap page-shell">
      <div className="breadcrumbs"><Link href="/">Home</Link> / Admin</div>
      <div className="dashboard-title">
        <div><p className="eyebrow">ADMIN OPERATIONS</p><h1>Platform <em>control.</em></h1><p className="lead">Manage users, products, proofs, payments, staff, and production readiness.</p></div>
      </div>
      <AdminManagement initialData={managementData} initialError={managementError} />
      <div className="stats-row admin-stats">
        <div><small>Total orders</small><strong>{Number(totals?.count ?? 0).toLocaleString('en-IN')}</strong></div>
        <div><small>Awaiting payment</small><strong>{recentOrders.filter((order: any) => order.status === 'proof_approval').length}</strong></div>
        <div><small>In production</small><strong>{recentOrders.filter((order: any) => order.status === 'production').length}</strong></div>
        <div><small>Revenue booked</small><strong>₹{Number(totals?.revenue ?? 0).toLocaleString('en-IN')}</strong></div>
      </div>
      <div className="admin-orders">{recentOrders.map((order: any) => <article className="admin-order" key={order.id}>
        <div className="admin-order-top"><span className={`status status-${String(order.status).replace(/_/g, '-')}`}>{String(order.status).replace(/_/g, ' ')}</span><small>#{String(order.orderNumber ?? '')}</small></div>
        <h3>{order.productName || 'Order'}</h3><p>{order.customerName} · {order.customerEmail}</p>
        <p>Proof: {order.approvedProofVersion ? `approved v${order.approvedProofVersion}` : order.currentProofVersion ? `v${order.currentProofVersion}` : 'none'} · Payment: {order.paymentStatus}</p>
        <div className="admin-order-bottom"><strong>₹{Math.round(Number(order.total || 0)).toLocaleString('en-IN')}</strong><Link className="button secondary" href={`/account/orders/${order.id}`}>Open</Link></div>
      </article>)}</div>
    </main>
  );
}
