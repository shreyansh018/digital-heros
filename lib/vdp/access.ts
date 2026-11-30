import { hasRole, type SessionUser } from '@/lib/rbac/shared';

export type VdpOrderAccess = {
  customerId: string;
  assignedDesignerId?: string | null;
};

export function canAccessVdpOrder(user: SessionUser, order: VdpOrderAccess): boolean {
  if (hasRole(user, 'admin', 'production')) return true;
  if (hasRole(user, 'designer') && order.assignedDesignerId === user.id) return true;
  // VDP archives are production assets, not customer proof downloads.
  return false;
}

export function assertVdpOrderAccess(user: SessionUser, order: VdpOrderAccess): void {
  if (canAccessVdpOrder(user, order)) return;
  throw Object.assign(new Error('Forbidden'), { status: 403 });
}
