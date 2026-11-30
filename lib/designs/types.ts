import { z } from 'zod';

/**
 * Canonical design document.
 *
 * This is the single contract shared by three consumers:
 *   1. the Fabric.js editor (produces it)
 *   2. the server renderer  (consumes it -> PNG/PDF)
 *   3. the VDP engine       (consumes it + CSV rows)
 *
 * All geometry is in MILLIMETRES with the origin at the TRIM top-left corner.
 * That keeps the editor, the renderer and the PDF writer in the same coordinate
 * space, and makes 300 DPI output a single multiplication.
 */

export const DESIGN_SCHEMA_VERSION = 1 as const;

/** Hard limits — protect the renderer from hostile or accidental input. */
export const DESIGN_LIMITS = {
  maxCanvasMm: 1000,
  minCanvasMm: 5,
  maxObjects: 200,
  maxTextLength: 5000,
  maxImageBytes: 12 * 1024 * 1024,
  maxDpi: 600,
  minDpi: 72,
} as const;

export const FONT_STACKS = [
  'Manrope',
  'Inter',
  'DM Mono',
  'Georgia',
  'Times New Roman',
  'Arial',
  'Helvetica',
  'Courier New',
  'Impact',
] as const;

export type FontStack = (typeof FONT_STACKS)[number];

const hexColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'Expected a hex colour such as #121412');

const baseObject = {
  id: z.string().min(1).max(64),
  xMm: z.number().min(-500).max(1500),
  yMm: z.number().min(-500).max(1500),
  rotation: z.number().min(-360).max(360).default(0),
  opacity: z.number().min(0).max(1).default(1),
  locked: z.boolean().default(false),
};

export const textObjectSchema = z.object({
  ...baseObject,
  type: z.literal('text'),
  text: z.string().max(DESIGN_LIMITS.maxTextLength).default(''),
  widthMm: z.number().min(1).max(DESIGN_LIMITS.maxCanvasMm),
  fontFamily: z.enum(FONT_STACKS).default('Manrope'),
  fontSizePt: z.number().min(4).max(400).default(24),
  fontWeight: z.number().int().min(100).max(900).default(700),
  fill: hexColor.default('#121412'),
  align: z.enum(['left', 'center', 'right']).default('left'),
  lineHeight: z.number().min(0.6).max(3).default(1.15),
  letterSpacingPt: z.number().min(-20).max(80).default(0),
  /** Optional VDP binding, e.g. "name" binds to the CSV column `name`. */
  placeholder: z.string().max(64).nullable().default(null),
});

export const imageObjectSchema = z.object({
  ...baseObject,
  type: z.literal('image'),
  /**
   * Either a Supabase storage path inside `artwork-originals`
   * (e.g. "designs/<uuid>/logo.png") or a data: URL for unsaved uploads.
   */
  src: z.string().min(1).max(8_000_000),
  widthMm: z.number().min(1).max(DESIGN_LIMITS.maxCanvasMm),
  heightMm: z.number().min(1).max(DESIGN_LIMITS.maxCanvasMm),
  fit: z.enum(['contain', 'cover']).default('contain'),
  /** Original pixel dimensions, used for the DPI preflight check. */
  naturalWidthPx: z.number().int().positive().nullable().default(null),
  naturalHeightPx: z.number().int().positive().nullable().default(null),
});

export const rectObjectSchema = z.object({
  ...baseObject,
  type: z.literal('rect'),
  widthMm: z.number().min(0.5).max(DESIGN_LIMITS.maxCanvasMm),
  heightMm: z.number().min(0.5).max(DESIGN_LIMITS.maxCanvasMm),
  fill: hexColor.default('#f2f0e8'),
  stroke: hexColor.nullable().default(null),
  strokeWidthMm: z.number().min(0).max(20).default(0),
  radiusMm: z.number().min(0).max(200).default(0),
});

export const designObjectSchema = z.discriminatedUnion('type', [
  textObjectSchema,
  imageObjectSchema,
  rectObjectSchema,
]);

export const designCanvasSchema = z.object({
  widthMm: z.number().min(DESIGN_LIMITS.minCanvasMm).max(DESIGN_LIMITS.maxCanvasMm),
  heightMm: z.number().min(DESIGN_LIMITS.minCanvasMm).max(DESIGN_LIMITS.maxCanvasMm),
  bleedMm: z.number().min(0).max(25).default(3),
  safeMarginMm: z.number().min(0).max(50).default(5),
  dpi: z.number().int().min(DESIGN_LIMITS.minDpi).max(DESIGN_LIMITS.maxDpi).default(300),
  colorMode: z.enum(['RGB', 'CMYK']).default('RGB'),
  background: hexColor.default('#ffffff'),
});

export const designDocumentSchema = z.object({
  schema: z.literal(DESIGN_SCHEMA_VERSION).default(DESIGN_SCHEMA_VERSION),
  canvas: designCanvasSchema,
  objects: z.array(designObjectSchema).max(DESIGN_LIMITS.maxObjects).default([]),
});

export type DesignCanvas = z.infer<typeof designCanvasSchema>;
export type TextObject = z.infer<typeof textObjectSchema>;
export type ImageObject = z.infer<typeof imageObjectSchema>;
export type RectObject = z.infer<typeof rectObjectSchema>;
export type DesignObject = z.infer<typeof designObjectSchema>;
export type DesignDocument = z.infer<typeof designDocumentSchema>;

/** Millimetres -> device pixels at a given DPI. */
export function mmToPx(mm: number, dpi: number) {
  return (mm / 25.4) * dpi;
}

/** Millimetres -> PDF points (1pt = 1/72in). */
export function mmToPt(mm: number) {
  return (mm / 25.4) * 72;
}

/** Pixel dimensions of the full output page (trim + bleed on all sides). */
export function outputPixelSize(canvas: DesignCanvas) {
  const widthMm = canvas.widthMm + canvas.bleedMm * 2;
  const heightMm = canvas.heightMm + canvas.bleedMm * 2;
  return {
    widthMm,
    heightMm,
    widthPx: Math.round(mmToPx(widthMm, canvas.dpi)),
    heightPx: Math.round(mmToPx(heightMm, canvas.dpi)),
  };
}

export function emptyDesignDocument(canvas: Partial<DesignCanvas> = {}): DesignDocument {
  return designDocumentSchema.parse({
    canvas: {
      widthMm: 70,
      heightMm: 70,
      bleedMm: 3,
      safeMarginMm: 5,
      dpi: 300,
      colorMode: 'RGB',
      background: '#ffffff',
      ...canvas,
    },
    objects: [],
  });
}
