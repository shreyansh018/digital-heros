export const ROLES = ['customer', 'admin', 'designer', 'production'] as const;
export type Role = typeof ROLES[number];

export type SessionUser = {
  id: string;
  firebaseUid: string;
  email: string;
  name: string;
  roles: Role[];
  emailVerified: boolean;
  status?: string;
};

export function hasRole(user: SessionUser | null | undefined, ...roles: Role[]) {
  if (!user) return false;
  return roles.some((r) => user.roles.includes(r));
}

export function isStaff(user: SessionUser | null | undefined) {
  return hasRole(user, 'admin', 'designer', 'production');
}

/** Customer-only actions must never be available to staff accounts, even if a
 * legacy account also has the customer role. */
export function canActAsCustomer(user: SessionUser | null | undefined) {
  return hasRole(user, 'customer') && !isStaff(user);
}

export function assertRole(user: SessionUser | null | undefined, ...roles: Role[]) {
  if (!hasRole(user, ...roles)) {
    const err = new Error('Forbidden');
    (err as any).status = 403;
    throw err;
  }
}

export function canAccessOrder(user: SessionUser, order: { customerId: string; assignedDesignerId?: string | null }) {
  if (hasRole(user, 'admin')) return true;
  if (hasRole(user, 'customer') && order.customerId === user.id) return true;
  if (hasRole(user, 'designer') && order.assignedDesignerId === user.id) return true;
  if (hasRole(user, 'production')) return true;
  return false;
}

const PRODUCTION_FILE_KINDS = new Set([
  'print_png',
  'print_pdf',
  'vdp_zip',
  'vdp_manifest',
  'artwork_pdf',
]);

/** Customers may download proofs/invoices, never production-only assets. */
export function canAccessFileKind(user: SessionUser, kind: string) {
  if (!PRODUCTION_FILE_KINDS.has(kind)) return true;
  return isStaff(user);
}
