import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lt,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getDb } from '@/lib/db';
import {
  files,
  orders,
  productDivisions,
  products,
  users,
} from '@/lib/db/schema';

export const PRODUCTION_ORDER_STATUSES = [
  'payment',
  'production',
  'completed',
  'shipped',
] as const;

export type ProductionOrderStatus = (typeof PRODUCTION_ORDER_STATUSES)[number];
export type ProductionStatusFilter =
  | 'all'
  | 'active'
  | 'archive'
  | ProductionOrderStatus;

export type ProductionReportFilters = {
  q: string;
  status: ProductionStatusFilter;
  product: string;
  from: string;
  to: string;
  page: number;
};

export type ProductionSearchParams = Record<
  string,
  string | string[] | undefined
>;

export type ProductionReportOrder = {
  id: string;
  orderNumber: number;
  status: ProductionOrderStatus;
  total: number;
  currency: string;
  paymentStatus: string;
  approvedProofVersion: number | null;
  createdAt: Date;
  customerName: string;
  customerEmail: string;
  productName: string;
  productFamily: string;
  quantity: number;
  printFileCount: number;
  hasApprovedProof: boolean;
  hasCapturedPayment: boolean;
  hasPrintFile: boolean;
  readyForProduction: boolean;
};

export type ProductionProductOption = {
  slug: string;
  name: string;
  familyName: string;
};

const ACTIVE_STATUSES = ['payment', 'production'] as const;
const ARCHIVE_STATUSES = ['completed', 'shipped'] as const;
const PAGE_SIZE = 12;
const MAX_PAGE = 10_000;

const printFileExists = sql<boolean>`exists (
  select 1 from ${files}
  where ${files.orderId} = ${orders.id}
    and ${files.kind} in ('print_pdf', 'print_png')
)`;

const orderQuantity = sql<number>`case
  when jsonb_typeof(${orders.configuration} -> 'quantity') = 'number'
    then (${orders.configuration} ->> 'quantity')::numeric
  else 0
end`;

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function cleanText(value: string | string[] | undefined, maxLength: number) {
  return (firstValue(value) ?? '').trim().slice(0, maxLength);
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validStatus(value: string): value is ProductionStatusFilter {
  return (
    value === 'all' ||
    value === 'active' ||
    value === 'archive' ||
    (PRODUCTION_ORDER_STATUSES as readonly string[]).includes(value)
  );
}

export function parseProductionReportFilters(
  searchParams: ProductionSearchParams,
): ProductionReportFilters {
  const requestedStatus = cleanText(searchParams.status, 20);
  const requestedFrom = cleanText(searchParams.from, 10);
  const requestedTo = cleanText(searchParams.to, 10);
  const requestedPage = Number(firstValue(searchParams.page));

  return {
    q: cleanText(searchParams.q, 100),
    status: validStatus(requestedStatus) ? requestedStatus : 'all',
    product: cleanText(searchParams.product, 100),
    from: validDate(requestedFrom) ? requestedFrom : '',
    to: validDate(requestedTo) ? requestedTo : '',
    page: Number.isSafeInteger(requestedPage)
      ? Math.min(MAX_PAGE, Math.max(1, requestedPage))
      : 1,
  };
}

function dateStart(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

function nextDateStart(value: string) {
  const date = dateStart(value);
  date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function buildConditions(filters: ProductionReportFilters): SQL[] {
  const conditions: SQL[] = [
    inArray(orders.status, PRODUCTION_ORDER_STATUSES),
  ];

  if (filters.status === 'active') {
    conditions.push(inArray(orders.status, ACTIVE_STATUSES));
  } else if (filters.status === 'archive') {
    conditions.push(inArray(orders.status, ARCHIVE_STATUSES));
  } else if (filters.status !== 'all') {
    conditions.push(eq(orders.status, filters.status));
  }

  if (filters.product) {
    conditions.push(eq(products.slug, filters.product));
  }

  if (filters.q) {
    const pattern = `%${escapeLike(filters.q)}%`;
    const search = or(
      ilike(users.name, pattern),
      ilike(users.email, pattern),
      sql`cast(${orders.orderNumber} as text) ilike ${pattern}`,
    );
    if (search) conditions.push(search);
  }

  if (filters.from) conditions.push(gte(orders.createdAt, dateStart(filters.from)));
  if (filters.to) conditions.push(lt(orders.createdAt, nextDateStart(filters.to)));

  return conditions;
}

export async function getProductionReport(filters: ProductionReportFilters) {
  const db = getDb();
  const conditions = buildConditions(filters);
  const where = and(...conditions);
  const offset = (filters.page - 1) * PAGE_SIZE;

  const [jobRows, summaryRows, throughputRows, productRows] = await Promise.all([
    db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        status: orders.status,
        total: orders.total,
        currency: orders.currency,
        paymentStatus: orders.paymentStatus,
        approvedProofVersion: orders.approvedProofVersion,
        createdAt: orders.createdAt,
        customerName: users.name,
        customerEmail: users.email,
        productName: products.name,
        productFamily: productDivisions.name,
        quantity: orderQuantity,
        printFileCount: sql<number>`(
          select cast(count(*) as integer) from ${files}
          where ${files.orderId} = ${orders.id}
            and ${files.kind} in ('print_pdf', 'print_png')
        )`,
      })
      .from(orders)
      .innerJoin(users, eq(orders.customerId, users.id))
      .leftJoin(products, eq(orders.productId, products.id))
      .leftJoin(productDivisions, eq(products.divisionId, productDivisions.id))
      .where(where)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(PAGE_SIZE)
      .offset(offset),

    db
      .select({
        orderCount: sql<number>`cast(count(*) as integer)`,
        orderValue: sql<string>`coalesce(sum(${orders.total}), 0)::text`,
        capturedRevenue: sql<string>`coalesce(sum(case
          when ${orders.paymentStatus} = 'captured' then ${orders.total}
          else 0
        end), 0)::text`,
        activeOrders: sql<number>`cast(count(*) filter (
          where ${inArray(orders.status, ACTIVE_STATUSES)}
        ) as integer)`,
        archivedOrders: sql<number>`cast(count(*) filter (
          where ${inArray(orders.status, ARCHIVE_STATUSES)}
        ) as integer)`,
        readyOrders: sql<number>`cast(count(*) filter (
          where ${orders.status} = 'payment'
            and ${orders.approvedProofVersion} is not null
            and ${orders.paymentStatus} = 'captured'
            and ${printFileExists}
        ) as integer)`,
      })
      .from(orders)
      .innerJoin(users, eq(orders.customerId, users.id))
      .leftJoin(products, eq(orders.productId, products.id))
      .where(where),

    db
      .select({
        familyName: sql<string>`coalesce(${productDivisions.name}, ${products.name}, 'Other products')`,
        orderCount: sql<number>`cast(count(*) as integer)`,
        units: sql<string>`coalesce(sum(${orderQuantity}), 0)::text`,
        orderValue: sql<string>`coalesce(sum(${orders.total}), 0)::text`,
      })
      .from(orders)
      .innerJoin(users, eq(orders.customerId, users.id))
      .leftJoin(products, eq(orders.productId, products.id))
      .leftJoin(productDivisions, eq(products.divisionId, productDivisions.id))
      .where(where)
      .groupBy(
        sql`coalesce(${productDivisions.name}, ${products.name}, 'Other products')`,
      )
      .orderBy(
        desc(sql`count(*)`),
        sql`coalesce(${productDivisions.name}, ${products.name}, 'Other products')`,
      )
      .limit(12),

    db
      .selectDistinct({
        slug: products.slug,
        name: products.name,
        familyName: productDivisions.name,
      })
      .from(orders)
      .innerJoin(products, eq(orders.productId, products.id))
      .leftJoin(productDivisions, eq(products.divisionId, productDivisions.id))
      .where(inArray(orders.status, PRODUCTION_ORDER_STATUSES))
      .orderBy(products.name, products.slug),
  ]);

  const summary = summaryRows[0];
  const totalOrders = Number(summary?.orderCount ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalOrders / PAGE_SIZE));

  const jobs: ProductionReportOrder[] = jobRows.map((job) => {
    const hasApprovedProof = job.approvedProofVersion !== null;
    const hasCapturedPayment = job.paymentStatus === 'captured';
    const hasPrintFile = Number(job.printFileCount) > 0;

    return {
      ...job,
      status: job.status as ProductionOrderStatus,
      total: Number(job.total),
      customerName: job.customerName || 'Unnamed customer',
      customerEmail: job.customerEmail,
      productName: job.productName ?? 'Custom order',
      productFamily: job.productFamily ?? job.productName ?? 'Other products',
      quantity: Number(job.quantity),
      printFileCount: Number(job.printFileCount),
      hasApprovedProof,
      hasCapturedPayment,
      hasPrintFile,
      readyForProduction: hasApprovedProof && hasCapturedPayment && hasPrintFile,
    };
  });

  const productOptions: ProductionProductOption[] = productRows.map((product) => ({
    slug: product.slug,
    name: product.name,
    familyName: product.familyName ?? 'Other products',
  }));

  return {
    jobs,
    productOptions,
    summary: {
      totalOrders,
      orderValue: Number(summary?.orderValue ?? 0),
      capturedRevenue: Number(summary?.capturedRevenue ?? 0),
      activeOrders: Number(summary?.activeOrders ?? 0),
      archivedOrders: Number(summary?.archivedOrders ?? 0),
      readyOrders: Number(summary?.readyOrders ?? 0),
    },
    throughput: throughputRows.map((row) => ({
      familyName: row.familyName || 'Other products',
      orderCount: Number(row.orderCount),
      units: Number(row.units),
      orderValue: Number(row.orderValue),
    })),
    pagination: {
      page: filters.page,
      pageSize: PAGE_SIZE,
      totalOrders,
      totalPages,
      from: totalOrders === 0 || offset >= totalOrders ? 0 : offset + 1,
      to: offset >= totalOrders ? 0 : Math.min(offset + PAGE_SIZE, totalOrders),
    },
  };
}

export type ProductionReport = Awaited<ReturnType<typeof getProductionReport>>;
