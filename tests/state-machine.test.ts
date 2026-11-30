import { describe, it, expect } from 'vitest';
import { canTransition } from '@/lib/orders/state-machine';

describe('order state machine', () => {
  it('allows valid transitions', () => {
    expect(canTransition('quote', 'order_created')).toBe(true);
    expect(canTransition('proof_approval', 'payment')).toBe(true);
    expect(canTransition('payment', 'production')).toBe(true);
  });
  it('blocks invalid transitions', () => {
    expect(canTransition('quote', 'production')).toBe(false);
    expect(canTransition('shipped', 'completed')).toBe(false);
  });
});
