import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/server';
import { getDb } from '@/lib/db';
import { products, productDivisions, templates, users, userRoles } from '@/lib/db/schema';
import { roleSchema } from '@/lib/validation';

const userPatchSchema = z.object({
  type: z.literal('user'),
  id: z.string().uuid(),
  status: z.enum(['active', 'suspended']),
  roles: z.array(roleSchema).min(1),
});
const productSchema = z.object({
  type: z.literal('product'),
  id: z.string().uuid().optional(),
  slug: z.string().regex(/^[a-z0-9-]+$/).min(2).max(100),
  name: z.string().min(1).max(160),
  description: z.string().max(2000).default(''),
  divisionId: z.string().uuid().nullable().optional(),
  basePrice: z.coerce.number().nonnegative(),
  configSchema: z.record(z.unknown()).default({}),
  pricingRules: z.record(z.unknown()).default({}),
  active: z.boolean().default(true),
});
const templateSchema = z.object({
  type: z.literal('template'),
  id: z.string().uuid().optional(),
  productId: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(160),
  description: z.string().max(2000).default(''),
  document: z.record(z.unknown()).default({}),
  active: z.boolean().default(true),
});

async function admin() {
  const actor = await requireUser();
  if (!actor.roles.includes('admin')) throw Object.assign(new Error('Forbidden'), { status: 403 });
  return actor;
}

export async function GET() {
  try {
    await admin();
    const db = getDb();
    const [userRows, roleRows, productRows, divisionRows, templateRows] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(userRoles),
      db.select().from(products).orderBy(desc(products.updatedAt)),
      db.select().from(productDivisions).orderBy(productDivisions.sortOrder),
      db.select().from(templates).orderBy(desc(templates.updatedAt)),
    ]);
    return NextResponse.json({
      users: userRows.map((user) => ({
        ...user,
        roles: roleRows.filter((role) => role.userId === user.id).map((role) => role.role),
      })),
      products: productRows,
      divisions: divisionRows,
      templates: templateRows,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number })?.status ?? 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Request failed' }, { status });
  }
}

export async function POST(request: Request) {
  try {
    await admin();
    const body = await request.json() as unknown;
    const input = z.discriminatedUnion('type', [productSchema, templateSchema]).parse(body);
    const db = getDb();
    if (input.type === 'product') {
      const [created] = await db.insert(products).values({
        slug: input.slug,
        name: input.name,
        description: input.description,
        divisionId: input.divisionId ?? null,
        basePrice: String(input.basePrice),
        configSchema: input.configSchema,
        pricingRules: input.pricingRules,
        active: input.active,
      }).returning();
      return NextResponse.json({ item: created }, { status: 201 });
    }
    const [created] = await db.insert(templates).values({
      productId: input.productId ?? null,
      name: input.name,
      description: input.description,
      document: input.document,
      active: input.active,
    }).returning();
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (error: unknown) {
    const status = (error as { status?: number })?.status ?? 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Request failed' }, { status });
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await admin();
    const input = userPatchSchema.parse(await request.json() as unknown);
    if (input.id === actor.id && (input.status !== 'active' || !input.roles.includes('admin'))) {
      return NextResponse.json({ error: 'You cannot remove your own active admin access' }, { status: 409 });
    }
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.update(users).set({ status: input.status, updatedAt: new Date() }).where(eq(users.id, input.id));
      await tx.delete(userRoles).where(eq(userRoles.userId, input.id));
      await tx.insert(userRoles).values(input.roles.map((role) => ({ userId: input.id, role, assignedBy: actor.id })));
    });
    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    const status = (error as { status?: number })?.status ?? 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Request failed' }, { status });
  }
}

export async function PUT(request: Request) {
  try {
    await admin();
    const input = z.discriminatedUnion('type', [productSchema.required({ id: true }), templateSchema.required({ id: true })]).parse(await request.json() as unknown);
    const db = getDb();
    if (input.type === 'product') {
      const [updated] = await db.update(products).set({
        slug: input.slug, name: input.name, description: input.description,
        divisionId: input.divisionId ?? null, basePrice: String(input.basePrice),
        configSchema: input.configSchema, pricingRules: input.pricingRules,
        active: input.active, updatedAt: new Date(),
      }).where(eq(products.id, input.id)).returning();
      return NextResponse.json({ item: updated });
    }
    const [updated] = await db.update(templates).set({
      productId: input.productId ?? null, name: input.name, description: input.description,
      document: input.document, active: input.active, updatedAt: new Date(),
    }).where(eq(templates.id, input.id)).returning();
    return NextResponse.json({ item: updated });
  } catch (error: unknown) {
    const status = (error as { status?: number })?.status ?? 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Request failed' }, { status });
  }
}
