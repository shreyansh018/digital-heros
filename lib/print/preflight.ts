import type { DesignDocument } from '@/lib/designs/types';

export type PreflightIssue = {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  objectId?: string;
};

export type PreflightResult = {
  ok: boolean;
  issues: PreflightIssue[];
  stats: {
    objectCount: number;
    imageCount: number;
    textCount: number;
    dpi: number;
    bleedMm: number;
  };
};

export function preflightDesign(doc: DesignDocument): PreflightResult {
  const issues: PreflightIssue[] = [];
  const { canvas, objects } = doc;

  if (canvas.dpi < 150) {
    issues.push({ severity: 'error', code: 'DPI_TOO_LOW', message: `Output DPI ${canvas.dpi} is below 150.` });
  } else if (canvas.dpi < 300) {
    issues.push({ severity: 'warning', code: 'DPI_BELOW_300', message: `Output DPI ${canvas.dpi} is below the 300 DPI print default.` });
  }

  if (canvas.bleedMm < 0) {
    issues.push({ severity: 'error', code: 'BLEED_INVALID', message: 'Bleed cannot be negative.' });
  }

  let imageCount = 0;
  let textCount = 0;

  for (const obj of objects) {
    if (obj.type === 'image') {
      imageCount++;
      if (!obj.src) {
        issues.push({ severity: 'error', code: 'IMAGE_MISSING_SRC', message: 'Image object has no source.', objectId: obj.id });
      }
    }
    if (obj.type === 'text') {
      textCount++;
      if (!obj.text.trim()) {
        issues.push({ severity: 'warning', code: 'EMPTY_TEXT', message: 'Text object is empty.', objectId: obj.id });
      }
    }

    // Safe-area warning: flag objects whose bounding box spills outside safe margin.
    const safeLeft = canvas.safeMarginMm;
    const safeTop = canvas.safeMarginMm;
    const safeRight = canvas.widthMm - canvas.safeMarginMm;
    const safeBottom = canvas.heightMm - canvas.safeMarginMm;
    const right = obj.xMm + obj.widthMm;
    const bottom = obj.yMm + ('heightMm' in obj ? obj.heightMm : 0);

    if (obj.xMm < safeLeft || obj.yMm < safeTop || right > safeRight || ('heightMm' in obj && bottom > safeBottom)) {
      issues.push({
        severity: 'warning',
        code: 'OUTSIDE_SAFE_AREA',
        message: `${obj.type} extends outside the safe margin.`,
        objectId: obj.id,
      });
    }
  }

  if (objects.length === 0) {
    issues.push({ severity: 'error', code: 'EMPTY_DESIGN', message: 'Design has no objects.' });
  }

  return {
    ok: !issues.some((i) => i.severity === 'error'),
    issues,
    stats: { objectCount: objects.length, imageCount, textCount, dpi: canvas.dpi, bleedMm: canvas.bleedMm },
  };
}
