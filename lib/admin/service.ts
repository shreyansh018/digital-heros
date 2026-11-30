import { desc } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { productDivisions, products, templates, userRoles, users } from '@/lib/db/schema';
import type { Role } from '@/lib/rbac';

export type AdminManagementData = {
  users: Array<{
    id: string;
    name: string;
    email: string;
    status: string;
    roles: Role[];
  }>;
  products: Array<{
    id: string;
    slug: string;
    name: string;
    description: string;
    basePrice: string;
    active: boolean;
  }>;
  divisions: Array<{
    id: string;
    name: string;
  }>;
  templates: Array<{
    id: string;
    name: string;
    description: string;
    active: boolean;
  }>;
};

export async function getAdminManagementData(): Promise<AdminManagementData> {
  const db = getDb();
  const [userRows, roleRows, productRows, divisionRows, templateRows] = await Promise.all([
    db.select({
      id: users.id,
      name: users.name,
      email: users.email,
      status: users.status,
    }).from(users).orderBy(desc(users.createdAt)),
    db.select({ userId: userRoles.userId, role: userRoles.role }).from(userRoles),
    db.select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      description: products.description,
      basePrice: products.basePrice,
      active: products.active,
    }).from(products).orderBy(desc(products.updatedAt)),
    db.select({
      id: productDivisions.id,
      name: productDivisions.name,
    }).from(productDivisions).orderBy(productDivisions.sortOrder),
    db.select({
      id: templates.id,
      name: templates.name,
      description: templates.description,
      active: templates.active,
    }).from(templates).orderBy(desc(templates.updatedAt)),
  ]);

  return {
    users: userRows.map((user) => ({
      ...user,
      roles: roleRows
        .filter((role) => role.userId === user.id)
        .map((role) => role.role),
    })),
    products: productRows,
    divisions: divisionRows,
    templates: templateRows,
  };
}
