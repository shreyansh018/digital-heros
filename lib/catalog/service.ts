import { eq } from 'drizzle-orm';
import { cache } from 'react';
import { getDb } from '@/lib/db';
import { productDivisions, products, orders, orderStatusHistory } from '@/lib/db/schema';
import {
  calculateConfiguredPrice,
  normalizeProductConfiguration,
} from '@/lib/pricing';
import { writeAudit } from '@/lib/audit';
import type { SessionUser } from '@/lib/rbac';
import {
  getCatalogDivision,
  getCatalogProductDefinition,
} from './data';
import type {
  CatalogProduct,
  ProductConfigSchema,
  ProductPricingRules,
} from './types';

export async function getProductBySlug(slug: string) {
  const db = getDb();
  return db.query.products.findFirst({ where: eq(products.slug, slug) });
}

export async function listProducts() {
  const db = getDb();
  return db.select().from(products).where(eq(products.active, true));
}

function fallbackProduct(slug: string): CatalogProduct | null {
  const definition = getCatalogProductDefinition(slug);
  if (!definition) return null;
  return {
    ...definition,
    divisionName: getCatalogDivision(definition.divisionSlug)?.name ?? definition.divisionSlug,
  };
}

/** DB values win; the seed definitions keep catalogue pages useful before setup or during local UI work. */
export const getCatalogProduct = cache(async (slug: string): Promise<CatalogProduct | null> => {
  const fallback = fallbackProduct(slug);
  try {
    const product = await getProductBySlug(slug);
    if (!product) return fallback;
    if (!product.active) return null;

    const definition = getCatalogProductDefinition(slug);
    let divisionSlug = definition?.divisionSlug;
    let divisionName = definition ? getCatalogDivision(definition.divisionSlug)?.name : undefined;
    if (product.divisionId && (!divisionSlug || !divisionName)) {
      const db = getDb();
      const division = await db.query.productDivisions.findFirst({
        where: eq(productDivisions.id, product.divisionId),
      });
      divisionSlug = division?.slug as CatalogProduct['divisionSlug'] | undefined;
      divisionName = division?.name;
    }

    return {
      id: product.id,
      slug: product.slug,
      divisionSlug: divisionSlug ?? 'labels-stickers',
      divisionName: divisionName ?? 'Digital Heroes catalogue',
      name: product.name,
      description: product.description,
      basePrice: Number(product.basePrice),
      configSchema: (product.configSchema ?? definition?.configSchema) as ProductConfigSchema,
      pricingRules: resolvePricingRules(definition?.pricingRules, product.pricingRules)!,
    };
  } catch {
    return fallback;
  }
});

type PriceableProduct = {
  configSchema?: unknown;
  pricingRules?: unknown;
};

function resolvePricingRules(
  fallback: ProductPricingRules | undefined,
  stored: unknown,
): ProductPricingRules | undefined {
  if (!stored) return fallback;
  const rules = stored as ProductPricingRules;
  return {
    ...fallback,
    ...rules,
    // The first sticker seed pre-dates explicit tiers; retain its established discounts.
    volumeDiscounts: rules.volumeDiscounts ?? fallback?.volumeDiscounts,
  };
}

export function calculateProductPrice(
  slug: string,
  configuration: Record<string, any>,
  product?: PriceableProduct,
) {
  const definition = getCatalogProductDefinition(slug);
  const schema = product?.configSchema ?? definition?.configSchema;

  const rules = resolvePricingRules(definition?.pricingRules, product?.pricingRules);
  if (!rules) throw Object.assign(new Error('Product pricing rules are not configured.'), { status: 400 });
  const normalized = normalizeProductConfiguration(schema, configuration);
  return calculateConfiguredPrice(normalized, rules);
}

export async function createQuoteOrOrder(args: {
  actor: SessionUser;
  productSlug: string;
  configuration: Record<string, any>;
}) {
  const db = getDb();
  const product = await getProductBySlug(args.productSlug);
  if (!product || !product.active) throw Object.assign(new Error('Product not found'), { status: 404 });

  // Only canonical configuration reaches pricing/storage; client-supplied totals are never read.
  const configuration = normalizeProductConfiguration(product.configSchema, args.configuration);
  const price = calculateProductPrice(args.productSlug, configuration, product);
  const [order] = await db.insert(orders).values({
    customerId: args.actor.id,
    productId: product.id,
    status: 'order_created',
    configuration,
    subtotal: String(price.subtotal ?? price.total),
    taxAmount: String(price.tax ?? 0),
    total: String(price.total),
    currency: price.currency ?? 'INR',
  }).returning();
  await db.insert(orderStatusHistory).values({
    orderId: order.id,
    fromStatus: null,
    toStatus: 'order_created',
    actorId: args.actor.id,
    reason: 'Order created from configurator',
  });
  await writeAudit({
    actorId: args.actor.id,
    actorRole: args.actor.roles[0],
    action: 'order.created',
    entityType: 'order',
    entityId: order.id,
    orderId: order.id,
    after: { status: order.status, total: order.total },
  });
  return order;
}
