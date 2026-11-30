import { describe, expect, it } from 'vitest';
import type { Role, SessionUser } from '@/lib/rbac/shared';
import { canAccessVdpOrder } from '@/lib/vdp/access';
import { escapeCsvFormula, parseVdpCsv, VdpCsvError } from '@/lib/vdp/csv';
import {
  fitTextToBox,
  getVdpTextFitConfig,
  type MeasureVdpText,
  type TextObjectWithVdpFit,
} from '@/lib/vdp/fit-text';
import { VDP_LIMITS } from '@/lib/vdp/shared';

const measure: MeasureVdpText = (text, fontSizePt, trackingPt) => {
  const characters = Array.from(text).length;
  return Math.max(0, characters * fontSizePt * 0.5 + Math.max(0, characters - 1) * trackingPt);
};

function user(roles: Role[], id = 'user-1'): SessionUser {
  return {
    id,
    firebaseUid: `firebase-${id}`,
    email: `${id}@example.test`,
    name: id,
    roles,
    emailVerified: true,
  };
}

describe('VDP CSV handling', () => {
  it('parses quoted values as literal text and never evaluates formulas', () => {
    const rows = parseVdpCsv('\ufeffname,notes\r\n"=1+1","Hello, ""world"""\r\n');
    expect(rows).toEqual([{ name: '=1+1', notes: 'Hello, "world"' }]);
  });

  it('protects formula prefixes only when exporting to CSV', () => {
    expect(escapeCsvFormula('=1+1')).toBe("'=1+1");
    expect(escapeCsvFormula('  @SUM(A1:A2)')).toBe("'  @SUM(A1:A2)");
    expect(escapeCsvFormula('\t=1+1')).toBe("'\t=1+1");
    expect(escapeCsvFormula('Ordinary text')).toBe('Ordinary text');
  });

  it('enforces the row limit without an off-by-one error', () => {
    const csv = (count: number) => `name\n${Array.from({ length: count }, (_, i) => `name-${i}`).join('\n')}`;
    expect(parseVdpCsv(csv(VDP_LIMITS.maxRows))).toHaveLength(VDP_LIMITS.maxRows);
    expect(() => parseVdpCsv(csv(VDP_LIMITS.maxRows + 1))).toThrowError(VdpCsvError);
  });

  it('rejects oversized input, duplicate headers and inconsistent rows', () => {
    expect(() => parseVdpCsv(Buffer.alloc(VDP_LIMITS.maxCsvBytes + 1))).toThrow(/file-size limit/);
    expect(() => parseVdpCsv('name,name\nA,B')).toThrow(/duplicate/);
    expect(() => parseVdpCsv('name,notes\nA')).toThrow(/Invalid CSV/);
  });
});

describe('fitTextToBox', () => {
  it('leaves text unchanged when it already fits', () => {
    const result = fitTextToBox({
      text: 'abcd',
      boxWidthPt: 50,
      fontSizePt: 20,
      letterSpacingPt: 1,
      measureText: measure,
    });
    expect(result).toMatchObject({ fontSizePt: 20, letterSpacingPt: 1, fits: true });
  });

  it('compresses horizontal tracking before shrinking', () => {
    const result = fitTextToBox({
      text: '12345678',
      boxWidthPt: 60,
      fontSizePt: 20,
      config: { minTrackingPt: -5, shrinkToFit: false },
      measureText: measure,
    });
    expect(result.fontSizePt).toBe(20);
    expect(result.letterSpacingPt).toBeLessThan(0);
    expect(result.letterSpacingPt).toBeGreaterThanOrEqual(-5);
    expect(result.widthPt).toBeLessThanOrEqual(60);
    expect(result.fits).toBe(true);
  });

  it('shrinks to the largest font size that fits when tracking is disabled', () => {
    const result = fitTextToBox({
      text: '1234567890',
      boxWidthPt: 50,
      fontSizePt: 20,
      config: { adjustTracking: false, minFontSizePt: 4 },
      measureText: measure,
    });
    expect(result.fontSizePt).toBeCloseTo(10, 2);
    expect(result.letterSpacingPt).toBe(0);
    expect(result.fits).toBe(true);
  });

  it('reports overflow at the configured minimum instead of looping forever', () => {
    const result = fitTextToBox({
      text: '1234567890',
      boxWidthPt: 50,
      fontSizePt: 20,
      config: { adjustTracking: false, minFontSizePt: 12 },
      measureText: measure,
    });
    expect(result.fontSizePt).toBe(12);
    expect(result.fits).toBe(false);
    expect(result.widthPt).toBeGreaterThan(50);
  });

  it('uses safe per-object metadata limits without changing the design schema', () => {
    const config = getVdpTextFitConfig({
      metadata: { vdpFit: { maxFontSizePt: 20, minFontSizePt: 8, shrinkToFit: true } },
    } as TextObjectWithVdpFit);
    expect(config).toEqual({ maxFontSizePt: 20, minFontSizePt: 8, shrinkToFit: true });

    const result = fitTextToBox({
      text: 'ab',
      boxWidthPt: 100,
      fontSizePt: 30,
      config,
      measureText: measure,
    });
    expect(result.fontSizePt).toBe(20);
  });
});

describe('VDP order authorization', () => {
  const order = { customerId: 'owner', assignedDesignerId: 'assigned' };

  it('allows admins, production staff and the assigned designer', () => {
    expect(canAccessVdpOrder(user(['admin'], 'someone'), order)).toBe(true);
    expect(canAccessVdpOrder(user(['production'], 'operator'), order)).toBe(true);
    expect(canAccessVdpOrder(user(['designer'], 'assigned'), order)).toBe(true);
  });

  it('denies customers and unassigned designers because VDP archives are production assets', () => {
    expect(canAccessVdpOrder(user(['customer'], 'owner'), order)).toBe(false);
    expect(canAccessVdpOrder(user(['customer'], 'other'), order)).toBe(false);
    expect(canAccessVdpOrder(user(['designer'], 'other'), order)).toBe(false);
  });
});
