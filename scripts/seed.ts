import { existsSync } from 'node:fs';

for (const file of ['.env.local', '.env']) {
  if (existsSync(file)) {
    try { process.loadEnvFile(file); } catch { /* runtime may already provide env */ }
  }
}

import { getDb } from '../lib/db';
import { productDivisions, printSpecs, products } from '../lib/db/schema';
import { eq } from 'drizzle-orm';
import { catalogDivisions, catalogProducts } from '../lib/catalog/data';

async function main() {
  const db = getDb();

  for (const division of catalogDivisions) {
    await db.insert(productDivisions).values({
      slug: division.slug,
      name: division.name,
      description: division.description,
      sortOrder: division.sortOrder,
      active: true,
    }).onConflictDoUpdate({
      target: productDivisions.slug,
      set: {
        name: division.name,
        description: division.description,
        sortOrder: division.sortOrder,
        active: true,
      },
    });
  }

  let [spec] = await db.select().from(printSpecs).where(eq(printSpecs.name, 'Default Sticker Print Spec'));
  if (!spec) {
    [spec] = await db.insert(printSpecs).values({
      name: 'Default Sticker Print Spec',
      dpi: 300,
      bleedMm: '3',
      safeMarginMm: '5',
      colorMode: 'RGB',
      trimMarks: true,
      cropMarks: true,
      allowedFormats: ['png', 'jpg', 'jpeg', 'svg', 'pdf'],
    }).returning();
  }

  for (const product of catalogProducts) {
    const [division] = await db.select().from(productDivisions).where(eq(productDivisions.slug, product.divisionSlug));
    if (!division || !spec) throw new Error(`Seed dependency missing for ${product.slug}`);

    const values = {
      divisionId: division.id,
      printSpecId: spec.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      basePrice: String(product.basePrice),
      active: true,
      configSchema: product.configSchema,
      pricingRules: product.pricingRules,
    };

    await db.insert(products).values(values).onConflictDoUpdate({
      target: products.slug,
      set: {
        divisionId: values.divisionId,
        printSpecId: values.printSpecId,
        name: values.name,
        description: values.description,
        basePrice: values.basePrice,
        active: values.active,
        configSchema: values.configSchema,
        pricingRules: values.pricingRules,
      },
    });
  }

  console.log(`Seed complete: ${catalogDivisions.length} divisions, ${catalogProducts.length} configurable products`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
