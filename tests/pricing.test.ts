import { describe, it, expect } from 'vitest';
import { calculateStickerPrice } from '@/lib/pricing';

describe('pricing', () => {
  it('calculates sticker price with discount', () => {
    const r = calculateStickerPrice({ widthCm: 5, heightCm: 5, material: 'vinyl', quantity: 1000 });
    expect(r.total).toBeGreaterThan(0);
    expect(r.discountRate).toBe(0.2);
    expect(r.currency).toBe('INR');
  });
});
