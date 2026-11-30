import Link from 'next/link';
import { desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { getDb } from '@/lib/db';
import { designDocuments, orders } from '@/lib/db/schema';
import { ReorderButton } from '@/components/reorder-button';

export default async function SavedDesignsPage() {
  const user = await requireUser().catch(() => null);
  if (!user) redirect('/login?next=/designs');

  const db = getDb();
  const designs = await db
    .select({
      id: designDocuments.id,
      title: designDocuments.title,
      currentVersion: designDocuments.currentVersion,
      widthMm: designDocuments.widthMm,
      heightMm: designDocuments.heightMm,
      dpi: designDocuments.dpi,
      updatedAt: designDocuments.updatedAt,
      orderId: designDocuments.orderId,
      orderNumber: orders.orderNumber,
      orderStatus: orders.status,
    })
    .from(designDocuments)
    .leftJoin(orders, eq(designDocuments.orderId, orders.id))
    .where(eq(designDocuments.customerId, user.id))
    .orderBy(desc(designDocuments.updatedAt))
    .limit(100);

  return (
    <main className="wrap page-shell">
      <div className="breadcrumbs">
        <Link href="/account">Account</Link> / Saved designs
      </div>
      <div className="dashboard-title">
        <div>
          <p className="eyebrow">SAVED ARTWORK</p>
          <h1>Design once. <em>Print again.</em></h1>
          <p className="lead">
            Your canonical, versioned artwork is stored here. Reordering copies the artwork and
            configuration into a new order; payment and proof approval are always fresh.
          </p>
        </div>
        <Link className="button primary" href="/designer">Create a design</Link>
      </div>

      {designs.length === 0 ? (
        <section className="panel empty-state">
          <h2>No saved designs yet</h2>
          <p>Create artwork in the Print Studio or save artwork against an order.</p>
          <Link className="button primary" href="/designer">Open Print Studio</Link>
        </section>
      ) : (
        <div className="admin-orders">
          {designs.map((design) => (
            <article className="admin-order" key={design.id}>
              <div className="admin-order-top">
                <span className="status status-artwork-submitted">v{design.currentVersion}</span>
                <small>{design.orderNumber ? `Order #${design.orderNumber}` : 'Standalone design'}</small>
              </div>
              <h3>{design.title}</h3>
              <p>
                {Number(design.widthMm ?? 0).toFixed(0)} × {Number(design.heightMm ?? 0).toFixed(0)} mm
                {' · '}{design.dpi ?? 300} DPI
              </p>
              <p>Updated {new Date(design.updatedAt).toLocaleString('en-IN')}</p>
              <div className="order-actions">
                {design.orderId && (
                  <Link className="button ghost" href={`/designer?orderId=${design.orderId}`}>
                    Edit artwork
                  </Link>
                )}
                <ReorderButton designDocumentId={design.id}>
                  Reorder with this artwork
                </ReorderButton>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
