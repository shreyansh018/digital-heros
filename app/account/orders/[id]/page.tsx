import Link from 'next/link';
import Image from 'next/image';
import { redirect, notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { hasRole } from '@/lib/rbac';
import { getOrderDetail } from '@/lib/orders/queries';
import { getDesignForOrder } from '@/lib/designs/service';
import { designDocumentSchema, type TextObject } from '@/lib/designs/types';
import { OrderActions } from '@/components/order-actions';
import { InvoiceActions } from '@/components/invoice-actions';
import { VdpPanel } from '@/components/vdp-panel';
import { AdminJobControls } from '@/components/admin-job-controls';

type OrderDetailData = NonNullable<Awaited<ReturnType<typeof getOrderDetail>>>;
type OrderFile = OrderDetailData['files'][number];

export default async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser().catch(() => null);
  if (!user) redirect('/login');
  const { id } = await params;
  const order = await getOrderDetail(id, user);
  if (!order) notFound();

  const files: OrderFile[] = order.files;
  const isStaff = hasRole(user, 'admin', 'designer', 'production');
  const canViewInvoice = hasRole(user, 'admin') || (hasRole(user, 'customer') && order.customerId === user.id);
  const printFiles = isStaff ? files.filter((file) => file.kind === 'print_png' || file.kind === 'print_pdf') : [];
  const proofFiles = files.filter((file) => file.kind === 'proof_preview' || file.kind === 'proof_pdf');
  const design = await getDesignForOrder(order.id);
  const parsedDesign = design ? designDocumentSchema.safeParse(design.document.documentJson).data : undefined;
  const textObjects = parsedDesign?.objects.filter((object): object is TextObject => object.type === 'text') ?? [];
  const placeholders = Array.from(new Set(
    textObjects
      .map((object) => object.placeholder?.trim() ?? '')
      .filter((placeholder) => placeholder.length > 0),
  ));

  return <main className="wrap page-shell">
    <div className="breadcrumbs"><Link href="/account">Account</Link> / Order #{String(order.orderNumber ?? '')}</div>
    <div className="dashboard-title">
      <div>
        <p className="eyebrow">ORDER DETAIL</p>
        <h1>Order #{String(order.orderNumber ?? '')}</h1>
        <p className="lead">Status: {String(order.status).replace(/_/g,' ')} • Payment: {order.paymentStatus} • Proof: {order.approvedProofVersion ? `approved v${order.approvedProofVersion}` : order.currentProofVersion ? `v${order.currentProofVersion}` : 'none'}</p>
      </div>
      <div className="actions-stack">
        <Link className="button secondary" href={`/designer?orderId=${order.id}`}>Open in Print Studio</Link>
      </div>
    </div>

    <div className="stats-row"><div><small>Total</small><strong>₹{Math.round(Number(order.total||0)).toLocaleString('en-IN')}</strong></div><div><small>Subtotal</small><strong>₹{Math.round(Number(order.subtotal||0)).toLocaleString('en-IN')}</strong></div><div><small>Tax</small><strong>₹{Math.round(Number(order.taxAmount||0)).toLocaleString('en-IN')}</strong></div></div>

    <section className="panel"><h2>Configuration</h2><pre className="code-block">{JSON.stringify(order.configuration, null, 2)}</pre></section>

    <section className="panel">
      <h2>Proofs</h2>
      {order.proofs?.length ? (
        <ul className="simple-list">
           {order.proofs.map((proof) => (
             <li key={proof.id} style={{ display: 'grid', gap: 8 }}>
               <div><strong>v{proof.version}</strong> — {proof.status} {proof.customerNote ? `• Note: ${proof.customerNote}` : ''}</div>
               {proof.previewUrl && (
                 <a href={proof.previewUrl} target="_blank" rel="noreferrer">
                   <Image
                     src={proof.previewUrl}
                     alt={`Proof v${proof.version}`}
                     width={320}
                     height={320}
                     unoptimized
                     style={{ maxWidth: 320, height: 'auto', border: '1px solid var(--line)', borderRadius: 8 }}
                   />
                 </a>
               )}
             </li>
          ))}
        </ul>
      ) : <p className="muted">No proofs yet.</p>}
    </section>

    <section className="panel">
      <h2>Proof files</h2>
      {proofFiles.length ? <ul className="simple-list">{proofFiles.map((file) => <li key={file.id}><a href={file.url || '#'} target="_blank" rel="noreferrer">{file.originalName || file.path}</a> <span className="muted">({file.kind})</span></li>)}</ul> : <p className="muted">No proof files yet.</p>}
    </section>

     {isStaff && <section className="panel">
       <h2>Print-ready files</h2>
        {printFiles.length ? <ul className="simple-list">{printFiles.map((file) => <li key={file.id}><a href={file.url || '#'} target="_blank" rel="noreferrer">{file.originalName || file.path}</a> <span className="muted">({file.kind})</span></li>)}</ul> : <p className="muted">No print-ready files yet. They are generated after proof approval/payment flow.</p>}
       {hasRole(user, 'admin') && <AdminJobControls orderId={order.id} hasApprovedProof={Boolean(order.approvedProofVersion)} />}
     </section>}

    {isStaff && <VdpPanel orderId={order.id} placeholders={placeholders} />}

    <section className="panel">
      <h2>Invoice / receipt</h2>
      {!canViewInvoice
        ? <p className="muted">Invoices are available to the order owner and administrators.</p>
        : order.paymentStatus === 'captured'
          ? <InvoiceActions orderId={order.id} />
          : <p className="muted">Your invoice becomes available after payment is captured.</p>}
    </section>

    <section className="panel"><h2>Payments</h2>{order.payments?.length ? <ul className="simple-list">{order.payments.map((payment)=><li key={payment.id}><strong>{payment.status}</strong> — ₹{Number(payment.amount).toLocaleString('en-IN')} • {payment.provider} {payment.providerPaymentId ? `• ${payment.providerPaymentId}` : ''}</li>)}</ul> : <p className="muted">No payments yet.</p>}</section>

    <OrderActions order={{ ...order, files: isStaff ? files : proofFiles }} user={user} />
  </main>;
}
