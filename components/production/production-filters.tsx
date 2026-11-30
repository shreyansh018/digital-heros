import Link from 'next/link';
import type {
  ProductionProductOption,
  ProductionReportFilters,
  ProductionStatusFilter,
} from '@/lib/orders/reporting';
import styles from './production.module.css';

const tabs: { value: ProductionStatusFilter; label: string }[] = [
  { value: 'all', label: 'All jobs' },
  { value: 'active', label: 'Active queue' },
  { value: 'archive', label: 'Completed & shipped archive' },
];

function filterHref(filters: ProductionReportFilters, status: ProductionStatusFilter) {
  const params = new URLSearchParams();
  if (status !== 'all') params.set('status', status);
  if (filters.q) params.set('q', filters.q);
  if (filters.product) params.set('product', filters.product);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  const query = params.toString();
  return query ? `/production?${query}` : '/production';
}

export function ProductionFilters({
  filters,
  products,
}: {
  filters: ProductionReportFilters;
  products: ProductionProductOption[];
}) {
  return (
    <section className={styles.filtersPanel} aria-label="Find production jobs">
      <nav className={styles.tabs} aria-label="Job views">
        {tabs.map((tab) => (
          <Link
            key={tab.value}
            href={filterHref(filters, tab.value)}
            className={styles.tab}
            data-active={filters.status === tab.value}
            aria-current={filters.status === tab.value ? 'page' : undefined}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      <form className={styles.filters} action="/production" method="get">
        <label className={styles.searchField}>
          <span>Customer or order</span>
          <input
            type="search"
            name="q"
            defaultValue={filters.q}
            placeholder="Name, email or order #"
            maxLength={100}
          />
        </label>

        <label>
          <span>Status</span>
          <select name="status" defaultValue={filters.status}>
            <option value="all">All production jobs</option>
            <option value="active">Active queue</option>
            <option value="payment">Awaiting production</option>
            <option value="production">In production</option>
            <option value="archive">Completed & shipped</option>
            <option value="completed">Completed</option>
            <option value="shipped">Shipped</option>
          </select>
        </label>

        <label>
          <span>Product type</span>
          <select name="product" defaultValue={filters.product}>
            <option value="">All product types</option>
            {products.map((product) => (
              <option key={product.slug} value={product.slug}>
                {product.familyName} — {product.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Created from</span>
          <input type="date" name="from" defaultValue={filters.from} />
        </label>

        <label>
          <span>Created to</span>
          <input type="date" name="to" defaultValue={filters.to} />
        </label>

        <div className={styles.filterActions}>
          <button className="button primary" type="submit">
            Apply filters
          </button>
          <Link className={styles.resetLink} href="/production">
            Reset
          </Link>
        </div>
      </form>
    </section>
  );
}
