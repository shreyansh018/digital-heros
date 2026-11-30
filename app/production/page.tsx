import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { hasRole } from '@/lib/rbac';
import {
  getProductionReport,
  parseProductionReportFilters,
  type ProductionReportFilters,
  type ProductionSearchParams,
} from '@/lib/orders/reporting';
import { AdvancePipelineButton } from '@/components/production/advance-pipeline-button';
import { ProductionFilters } from '@/components/production/production-filters';
import styles from '@/components/production/production.module.css';

const statusLabels = {
  payment: 'Awaiting production',
  production: 'In production',
  completed: 'Completed',
  shipped: 'Shipped',
} as const;

function pageHref(filters: ProductionReportFilters, page: number) {
  const params = new URLSearchParams();
  if (filters.status !== 'all') params.set('status', filters.status);
  if (filters.q) params.set('q', filters.q);
  if (filters.product) params.set('product', filters.product);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `/production?${query}` : '/production';
}

function formatMoney(value: number, currency = 'INR') {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${currency} ${Math.round(value).toLocaleString('en-IN')}`;
  }
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export default async function ProductionPage({
  searchParams,
}: {
  searchParams: Promise<ProductionSearchParams>;
}) {
  const user = await requireUser().catch(() => null);
  if (!user) redirect('/login?next=/production');
  if (!hasRole(user, 'production', 'admin')) redirect('/account');

  const filters = parseProductionReportFilters(await searchParams);
  const report = await getProductionReport(filters);
  const { jobs, summary, throughput, pagination, productOptions } = report;

  return (
    <main className={`wrap page-shell ${styles.page}`}>
      <div className="breadcrumbs">
        <Link href="/">Home</Link> / Production
      </div>

      <div className="dashboard-title">
        <div>
          <p className="eyebrow">PRODUCTION OPERATIONS</p>
          <h1>
            Production <em>queue.</em>
          </h1>
          <p className="lead">
            Find every production job, verify release requirements, advance the pipeline, and
            retain a searchable completed and shipped archive.
          </p>
        </div>
        <div className="actions-stack">
          <Link className="button secondary" href="#jobs">
            Jump to jobs
          </Link>
        </div>
      </div>

      <section className={styles.summary} aria-label="Totals for the current filters">
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Matching orders</span>
          <strong>{summary.totalOrders.toLocaleString('en-IN')}</strong>
          <small>Across active and archived jobs</small>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Active pipeline</span>
          <strong>{summary.activeOrders.toLocaleString('en-IN')}</strong>
          <small>Awaiting or in production</small>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Ready to release</span>
          <strong>{summary.readyOrders.toLocaleString('en-IN')}</strong>
          <small>Proof, payment and print file verified</small>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Archived orders</span>
          <strong>{summary.archivedOrders.toLocaleString('en-IN')}</strong>
          <small>Completed and shipped, retained</small>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Order value</span>
          <strong>{formatMoney(summary.orderValue)}</strong>
          <small>{formatMoney(summary.capturedRevenue)} with captured payment</small>
        </div>
      </section>

      <ProductionFilters filters={filters} products={productOptions} />

      <section className={styles.section} aria-labelledby="throughput-title">
        <div className={styles.sectionHeader}>
          <div>
            <h2 id="throughput-title">Product-family throughput</h2>
            <p>Order volume, units and value for the jobs matching the current filters.</p>
          </div>
        </div>
        {throughput.length > 0 ? (
          <div className={styles.throughputWrap}>
            <table className={styles.throughputTable}>
              <thead>
                <tr>
                  <th scope="col">Product family</th>
                  <th scope="col">Jobs</th>
                  <th scope="col">Units</th>
                  <th scope="col">Order value</th>
                </tr>
              </thead>
              <tbody>
                {throughput.map((family) => (
                  <tr key={family.familyName}>
                    <td>{family.familyName}</td>
                    <td>{family.orderCount.toLocaleString('en-IN')}</td>
                    <td>{family.units.toLocaleString('en-IN')}</td>
                    <td>{formatMoney(family.orderValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.compactEmpty}>
            No product-family throughput is available for these filters.
          </p>
        )}
      </section>

      <section className={styles.section} id="jobs" aria-labelledby="jobs-title">
        <div className={styles.sectionHeader}>
          <div>
            <h2 id="jobs-title">Job database</h2>
            <p>Production readiness requires an approved proof, captured payment and a print file.</p>
          </div>
          <span className={styles.resultCount} aria-live="polite">
            Showing {pagination.from}–{pagination.to} of {pagination.totalOrders}
          </span>
        </div>

        {jobs.length > 0 ? (
          <div className={styles.tableWrap}>
            <table className={styles.jobsTable}>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Customer & product</th>
                  <th scope="col">Status</th>
                  <th scope="col">Production readiness</th>
                  <th scope="col">Quantity / value</th>
                  <th scope="col">Pipeline</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <Link className={styles.orderLink} href={`/account/orders/${job.id}`}>
                        #{job.orderNumber}
                      </Link>
                      <span className={styles.cellMeta}>{formatDate(job.createdAt)}</span>
                    </td>
                    <td>
                      <span className={styles.cellMain}>{job.customerName}</span>
                      <span className={styles.cellSecondary}>{job.customerEmail}</span>
                      <span className={styles.cellMain}>{job.productName}</span>
                      <span className={styles.cellSecondary}>{job.productFamily}</span>
                    </td>
                    <td>
                      <span className={styles.status} data-status={job.status}>
                        {statusLabels[job.status]}
                      </span>
                    </td>
                    <td>
                      {job.readyForProduction && (
                        <span className={styles.readyBadge}>Ready for production</span>
                      )}
                      <ul className={styles.readiness} aria-label="Production readiness checks">
                        <li data-met={job.hasApprovedProof}>
                          <span className={styles.checkIcon} aria-hidden="true">
                            {job.hasApprovedProof ? '✓' : '—'}
                          </span>
                          {job.hasApprovedProof
                            ? `Proof approved (v${job.approvedProofVersion})`
                            : 'Proof not approved'}
                        </li>
                        <li data-met={job.hasCapturedPayment}>
                          <span className={styles.checkIcon} aria-hidden="true">
                            {job.hasCapturedPayment ? '✓' : '—'}
                          </span>
                          {job.hasCapturedPayment
                            ? 'Payment captured'
                            : `Payment ${job.paymentStatus.replace(/_/g, ' ')}`}
                        </li>
                        <li data-met={job.hasPrintFile}>
                          <span className={styles.checkIcon} aria-hidden="true">
                            {job.hasPrintFile ? '✓' : '—'}
                          </span>
                          {job.hasPrintFile
                            ? `Print file available (${job.printFileCount})`
                            : 'Print file missing'}
                        </li>
                      </ul>
                    </td>
                    <td>
                      <span className={styles.cellMain}>
                        {job.quantity.toLocaleString('en-IN')} units
                      </span>
                      <span className={`${styles.cellSecondary} ${styles.value}`}>
                        {formatMoney(job.total, job.currency)}
                      </span>
                    </td>
                    <td>
                      <div className={styles.rowActions}>
                        {job.status !== 'shipped' &&
                          (job.status !== 'payment' || job.readyForProduction) && (
                            <AdvancePipelineButton orderId={job.id} status={job.status} />
                          )}
                        <Link className="button secondary sm" href={`/account/orders/${job.id}`}>
                          {job.status === 'payment' && !job.readyForProduction
                            ? 'Review blockers'
                            : 'View details'}
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={styles.emptyState}>
            <h3>{pagination.totalOrders > 0 ? 'This page has no jobs' : 'No jobs found'}</h3>
            <p>
              {pagination.totalOrders > 0
                ? 'The requested page is beyond the current result set. Return to the last available page.'
                : 'No production, completed or shipped orders match these filters. Try a broader date range, another status, or clear the search.'}
            </p>
            <Link
              className="button secondary"
              href={
                pagination.totalOrders > 0
                  ? pageHref(filters, pagination.totalPages)
                  : '/production'
              }
            >
              {pagination.totalOrders > 0 ? 'Go to last page' : 'Clear filters'}
            </Link>
          </div>
        )}

        {(pagination.totalPages > 1 || pagination.page > 1) && (
          <nav className={styles.pagination} aria-label="Production job pages">
            <span>
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <div className={styles.paginationLinks}>
              {pagination.page > 1 ? (
                <Link href={pageHref(filters, pagination.page - 1)} rel="prev">
                  ← Previous
                </Link>
              ) : (
                <span className={styles.disabledPage} aria-disabled="true">
                  ← Previous
                </span>
              )}
              {pagination.page < pagination.totalPages ? (
                <Link href={pageHref(filters, pagination.page + 1)} rel="next">
                  Next →
                </Link>
              ) : (
                <span className={styles.disabledPage} aria-disabled="true">
                  Next →
                </span>
              )}
            </div>
          </nav>
        )}

        <p className={styles.archiveNote}>
          Completed and shipped orders stay in this database. Use the archive view or an individual
          status filter to retrieve them at any time.
        </p>
      </section>
    </main>
  );
}
