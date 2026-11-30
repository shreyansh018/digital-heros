import type { TextObject } from '@/lib/designs/types';

export type VdpTextFitConfig = {
  /** Compress letter spacing before reducing the font size. Defaults to true. */
  adjustTracking?: boolean;
  /** Reduce the font size when tracking alone is insufficient. Defaults to true. */
  shrinkToFit?: boolean;
  minFontSizePt?: number;
  maxFontSizePt?: number;
  minTrackingPt?: number;
  maxTrackingPt?: number;
};

/**
 * Optional metadata can be attached by an editor integration without changing
 * the canonical design schema. Unknown or malformed values are ignored.
 */
export type TextObjectWithVdpFit = TextObject & {
  vdpFit?: VdpTextFitConfig | boolean;
  metadata?: { vdpFit?: VdpTextFitConfig | boolean } | null;
  data?: { vdpFit?: VdpTextFitConfig | boolean } | null;
};

export type MeasureVdpText = (
  text: string,
  fontSizePt: number,
  trackingPt: number,
) => number;

export type FitTextToBoxInput = {
  text: string;
  boxWidthPt: number;
  fontSizePt: number;
  letterSpacingPt?: number;
  config?: VdpTextFitConfig;
  /** Return the full rendered width, including tracking, in PDF points. */
  measureText: MeasureVdpText;
};

export type FitTextToBoxResult = {
  fontSizePt: number;
  letterSpacingPt: number;
  widthPt: number;
  fits: boolean;
};

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function roundDown(value: number) {
  return Math.floor(value * 1000) / 1000;
}

/** Pure, single-pass fitting with deterministic tracking/shrink decisions. */
export function fitTextToBox({
  text,
  boxWidthPt,
  fontSizePt,
  letterSpacingPt = 0,
  config = {},
  measureText,
}: FitTextToBoxInput): FitTextToBoxResult {
  if (!finite(boxWidthPt) || boxWidthPt <= 0) throw new Error('boxWidthPt must be positive');
  if (!finite(fontSizePt) || fontSizePt <= 0) throw new Error('fontSizePt must be positive');
  if (!finite(letterSpacingPt)) throw new Error('letterSpacingPt must be finite');

  const requestedMaxFont = finite(config.maxFontSizePt) ? config.maxFontSizePt : fontSizePt;
  const maxFont = clamp(requestedMaxFont, 4, 400);
  const requestedMinFont = finite(config.minFontSizePt)
    ? config.minFontSizePt
    : Math.max(4, Math.min(fontSizePt, fontSizePt * 0.6));
  const minFont = clamp(Math.min(requestedMinFont, maxFont), 4, maxFont);
  const initialFont = clamp(fontSizePt, minFont, maxFont);

  const requestedMaxTracking = finite(config.maxTrackingPt)
    ? config.maxTrackingPt
    : letterSpacingPt;
  const maxTracking = clamp(requestedMaxTracking, -20, 80);
  const defaultMinTracking = Math.min(letterSpacingPt, -initialFont * 0.08);
  const requestedMinTracking = finite(config.minTrackingPt)
    ? config.minTrackingPt
    : defaultMinTracking;
  const minTracking = clamp(Math.min(requestedMinTracking, maxTracking), -20, maxTracking);
  const initialTracking = clamp(letterSpacingPt, minTracking, maxTracking);

  const adjustTracking = config.adjustTracking !== false;
  const shrinkToFit = config.shrinkToFit !== false;
  const lines = String(text ?? '').split(/\r?\n/);
  const widthAt = (font: number, tracking: number) => {
    let width = 0;
    for (const line of lines) {
      const measured = measureText(line, font, tracking);
      if (!Number.isFinite(measured) || measured < 0) {
        throw new Error('measureText must return a finite, non-negative width');
      }
      width = Math.max(width, measured);
    }
    return width;
  };
  const fitsAt = (font: number, tracking: number) => widthAt(font, tracking) <= boxWidthPt + 1e-7;

  const result = (font: number, tracking: number): FitTextToBoxResult => {
    const fittedFont = roundDown(font);
    const fittedTracking = roundDown(tracking);
    const widthPt = widthAt(fittedFont, fittedTracking);
    return {
      fontSizePt: fittedFont,
      letterSpacingPt: fittedTracking,
      widthPt,
      fits: widthPt <= boxWidthPt + 1e-7,
    };
  };

  if (fitsAt(initialFont, initialTracking)) return result(initialFont, initialTracking);

  const compressedTracking = adjustTracking ? minTracking : initialTracking;
  if (adjustTracking && fitsAt(initialFont, compressedTracking)) {
    // Preserve as much of the original tracking as possible.
    let low = minTracking;
    let high = initialTracking;
    for (let i = 0; i < 24; i++) {
      const middle = (low + high) / 2;
      if (fitsAt(initialFont, middle)) low = middle;
      else high = middle;
    }
    return result(initialFont, low);
  }

  if (shrinkToFit) {
    if (fitsAt(minFont, compressedTracking)) {
      let low = minFont;
      let high = initialFont;
      for (let i = 0; i < 24; i++) {
        const middle = (low + high) / 2;
        if (fitsAt(middle, compressedTracking)) low = middle;
        else high = middle;
      }
      const fittedFont = low;

      if (adjustTracking && fitsAt(fittedFont, initialTracking)) {
        return result(fittedFont, initialTracking);
      }
      if (adjustTracking) {
        let trackingLow = minTracking;
        let trackingHigh = initialTracking;
        for (let i = 0; i < 24; i++) {
          const middle = (trackingLow + trackingHigh) / 2;
          if (fitsAt(fittedFont, middle)) trackingLow = middle;
          else trackingHigh = middle;
        }
        return result(fittedFont, trackingLow);
      }
      return result(fittedFont, compressedTracking);
    }
    return result(minFont, compressedTracking);
  }

  return result(initialFont, compressedTracking);
}

export function getVdpTextFitConfig(textObject: TextObjectWithVdpFit): VdpTextFitConfig {
  const raw = textObject.vdpFit ?? textObject.metadata?.vdpFit ?? textObject.data?.vdpFit;
  if (raw === false) return { adjustTracking: false, shrinkToFit: false };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const source = raw as Record<string, unknown>;
  const config: VdpTextFitConfig = {};
  if (typeof source.adjustTracking === 'boolean') config.adjustTracking = source.adjustTracking;
  if (typeof source.shrinkToFit === 'boolean') config.shrinkToFit = source.shrinkToFit;
  if (finite(source.minFontSizePt)) config.minFontSizePt = source.minFontSizePt;
  if (finite(source.maxFontSizePt)) config.maxFontSizePt = source.maxFontSizePt;
  if (finite(source.minTrackingPt)) config.minTrackingPt = source.minTrackingPt;
  if (finite(source.maxTrackingPt)) config.maxTrackingPt = source.maxTrackingPt;
  return config;
}

export function fitVdpTextObject<T extends TextObjectWithVdpFit>(
  textObject: T,
  measureText: MeasureVdpText,
  config = getVdpTextFitConfig(textObject),
): T {
  const fitted = fitTextToBox({
    text: textObject.text,
    boxWidthPt: (textObject.widthMm / 25.4) * 72,
    fontSizePt: textObject.fontSizePt,
    letterSpacingPt: textObject.letterSpacingPt,
    config,
    measureText,
  });
  return {
    ...textObject,
    fontSizePt: fitted.fontSizePt,
    letterSpacingPt: fitted.letterSpacingPt,
  };
}

/** Read editor-only fit metadata before the canonical Zod schema strips it. */
export function collectVdpTextFitConfigs(document: unknown): Map<string, VdpTextFitConfig> {
  const configs = new Map<string, VdpTextFitConfig>();
  if (!document || typeof document !== 'object') return configs;
  const objects = (document as { objects?: unknown }).objects;
  if (!Array.isArray(objects)) return configs;

  for (const object of objects) {
    if (!object || typeof object !== 'object') continue;
    const candidate = object as Partial<TextObjectWithVdpFit>;
    if (candidate.type !== 'text' || typeof candidate.id !== 'string') continue;
    const config = getVdpTextFitConfig(candidate as TextObjectWithVdpFit);
    if (Object.keys(config).length > 0) configs.set(candidate.id, config);
  }
  return configs;
}
