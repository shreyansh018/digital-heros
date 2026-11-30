import { describe, expect, it } from 'vitest';
import { canActAsCustomer, type Role, type SessionUser } from '@/lib/rbac';

function user(roles: Role[]): SessionUser {
  return {
    id: 'user-1',
    firebaseUid: 'firebase-1',
    email: 'test@example.com',
    name: 'Test user',
    roles,
    emailVerified: true,
  };
}

describe('customer-only capabilities', () => {
  it('allows a customer to review and pay for their own order', () => {
    expect(canActAsCustomer(user(['customer']))).toBe(true);
  });

  it('does not treat staff accounts with legacy customer roles as customers', () => {
    expect(canActAsCustomer(user(['customer', 'admin']))).toBe(false);
    expect(canActAsCustomer(user(['customer', 'designer']))).toBe(false);
    expect(canActAsCustomer(user(['customer', 'production']))).toBe(false);
  });
});
