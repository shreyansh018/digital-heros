'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FONT_STACKS,
  type DesignDocument,
  type DesignObject,
  type TextObject,
} from '@/lib/designs/types';

type Props = {
  orderId: string | null;
  orderNumber?: string | null;
  initialDocument: DesignDocument;
  initialDesignId: string | null;
  initialVersion: number;
  productName: string;
  versions: { id: string; version: number; createdAt: string | null }[];
};

type SelectedState = {
  id: string;
  type: 'text' | 'image' | 'rect';
  text?: string;
  fontFamily?: string;
  fontSizePt?: number;
  fontWeight?: number;
  fill?: string;
  align?: 'left' | 'center' | 'right';
  letterSpacingPt?: number;
  lineHeight?: number;
  placeholder?: string | null;
  rotation: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
} | null;

type FabricModule = typeof import('fabric');

const MIN_PX_PER_MM = 1.6;
const MAX_PX_PER_MM = 9;

function round(n: number, dp = 2) {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

export default function Studio({
  orderId,
  orderNumber,
  initialDocument,
  initialDesignId,
  initialVersion,
  productName,
  versions,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const fabricRef = useRef<any>(null);
  const fabricModuleRef = useRef<FabricModule | null>(null);
  const pxPerMmRef = useRef(4);
  const metaRef = useRef<Map<string, Record<string, any>>>(new Map());
  const docRef = useRef<DesignDocument>(initialDocument);

  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<SelectedState>(null);
  const [layers, setLayers] = useState<{ id: string; type: string; label: string }[]>([]);
  const [showGuides, setShowGuides] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [designId, setDesignId] = useState<string | null>(initialDesignId);
  const [version, setVersion] = useState(initialVersion);
  const [busyImage, setBusyImage] = useState(false);

  const canvas = initialDocument.canvas;

  /* ------------------------------------------------------------------ */
  /* Coordinate helpers                                                  */
  /* ------------------------------------------------------------------ */

  const pxPerMm = useCallback(() => pxPerMmRef.current, []);
  const toPx = useCallback((mm: number) => mm * pxPerMmRef.current, []);
  const fromPx = useCallback((px: number) => px / pxPerMmRef.current, []);
  const ptToPx = useCallback(
    (pt: number) => (pt * 25.4 * pxPerMmRef.current) / 72,
    [],
  );
  const pxToPt = useCallback(
    (px: number) => (px / pxPerMmRef.current / 25.4) * 72,
    [],
  );

  const trimLeftPx = useCallback(() => toPx(canvas.bleedMm), [canvas.bleedMm, toPx]);
  const trimTopPx = useCallback(() => toPx(canvas.bleedMm), [canvas.bleedMm, toPx]);

  /* ------------------------------------------------------------------ */
  /* Serialisation                                                       */
  /* ------------------------------------------------------------------ */

  const serialize = useCallback((): DesignDocument => {
    const cv = fabricRef.current;
    if (!cv) return docRef.current;
    const objects: DesignObject[] = [];

    for (const obj of cv.getObjects()) {
      if (obj.get?.('dhGuide')) continue;
      const id = String(obj.get?.('dhId') || '');
      if (!id) continue;

      const widthMm = fromPx(Math.abs(obj.width * obj.scaleX));
      const heightMm = fromPx(Math.abs(obj.height * obj.scaleY));
      const xMm = fromPx(obj.left) - canvas.bleedMm - widthMm / 2;
      const yMm = fromPx(obj.top) - canvas.bleedMm - heightMm / 2;
      const base = {
        id,
        xMm: round(xMm),
        yMm: round(yMm),
        rotation: round(Number(obj.angle) || 0),
        opacity: round(Number(obj.opacity ?? 1)),
        locked: !!obj.get?.('dhLocked'),
      };

      const type = obj.get?.('dhType');

      if (type === 'text') {
        objects.push({
          ...base,
          type: 'text',
          text: String(obj.text ?? ''),
          widthMm: Math.max(1, round(widthMm)),
          fontFamily: (obj.fontFamily as any) ?? 'Manrope',
          fontSizePt: round(pxToPt(obj.fontSize), 1),
          fontWeight: Number(obj.fontWeight) || 700,
          fill: String(obj.fill || '#121412'),
          align: (obj.textAlign === 'center' || obj.textAlign === 'right' ? obj.textAlign : 'left') as any,
          lineHeight: Number(obj.lineHeight) || 1.15,
          letterSpacingPt: round(((Number(obj.charSpacing) || 0) / 1000) * pxToPt(obj.fontSize), 2),
          placeholder: (obj.get?.('dhPlaceholder') as string | null) ?? null,
        } as TextObject);
      } else if (type === 'image') {
        const meta = metaRef.current.get(id) || {};
        objects.push({
          ...base,
          type: 'image',
          src: String(meta.srcPath || obj.get?.('dhSrc') || ''),
          widthMm: Math.max(1, round(widthMm)),
          heightMm: Math.max(1, round(heightMm)),
          fit: (obj.get?.('dhFit') as any) || 'contain',
          naturalWidthPx: meta.naturalWidthPx ?? null,
          naturalHeightPx: meta.naturalHeightPx ?? null,
        });
      } else if (type === 'rect') {
        objects.push({
          ...base,
          type: 'rect',
          widthMm: Math.max(0.5, round(widthMm)),
          heightMm: Math.max(0.5, round(heightMm)),
          fill: String(obj.fill || '#f2f0e8'),
          stroke: obj.stroke ? String(obj.stroke) : null,
          strokeWidthMm: round(fromPx(Number(obj.strokeWidth) || 0)),
          radiusMm: round(fromPx(Number(obj.rx) || 0)),
        });
      }
    }

    return { schema: 1, canvas: { ...canvas, background: String(cv.backgroundColor || canvas.background) }, objects };
  }, [canvas, fromPx, pxToPt]);

  /* ------------------------------------------------------------------ */
  /* Layer list                                                          */
  /* ------------------------------------------------------------------ */

  const refreshLayers = useCallback(() => {
    const cv = fabricRef.current;
    if (!cv) return;
    setLayers(
      cv
        .getObjects()
        .filter((o: any) => !o.get?.('dhGuide'))
        .map((o: any) => {
          const type = o.get?.('dhType') || 'object';
          const label =
            type === 'text'
              ? String(o.text || '').slice(0, 28) || 'Text'
              : type === 'image'
                ? 'Image'
                : 'Shape';
          return { id: String(o.get?.('dhId')), type, label };
        })
        .reverse(),
    );
  }, []);

  const describeSelected = useCallback(
    (obj: any | null): SelectedState => {
      if (!obj) return null;
      const id = String(obj.get?.('dhId') || '');
      if (!id) return null;
      const widthMm = fromPx(Math.abs(obj.width * obj.scaleX));
      const heightMm = fromPx(Math.abs(obj.height * obj.scaleY));
      return {
        id,
        type: obj.get?.('dhType'),
        text: obj.text,
        fontFamily: obj.fontFamily,
        fontSizePt: obj.fontSize ? round(pxToPt(obj.fontSize), 1) : undefined,
        fontWeight: Number(obj.fontWeight) || undefined,
        fill: typeof obj.fill === 'string' ? obj.fill : undefined,
        align: obj.textAlign,
        letterSpacingPt: obj.charSpacing ? round(((Number(obj.charSpacing) || 0) / 1000) * pxToPt(obj.fontSize), 2) : 0,
        lineHeight: obj.lineHeight,
        placeholder: obj.get?.('dhPlaceholder') ?? null,
        rotation: round(Number(obj.angle) || 0),
        xMm: round(fromPx(obj.left) - canvas.bleedMm - widthMm / 2),
        yMm: round(fromPx(obj.top) - canvas.bleedMm - heightMm / 2),
        widthMm: round(widthMm),
        heightMm: round(heightMm),
      };
    },
    [canvas.bleedMm, fromPx, pxToPt],
  );

  /* ------------------------------------------------------------------ */
  /* Guides                                                              */
  /* ------------------------------------------------------------------ */

  const drawGuides = useCallback(() => {
    const cv = fabricRef.current;
    const fabric = fabricModuleRef.current;
    if (!cv || !fabric) return;

    for (const obj of [...cv.getObjects()]) {
      if (obj.get?.('dhGuide')) cv.remove(obj);
    }
    if (!showGuides) {
      cv.requestRenderAll();
      return;
    }

    const { Rect } = fabric as any;
    const guides: any[] = [];

    const trim = new Rect({
      left: trimLeftPx(),
      top: trimTopPx(),
      width: toPx(canvas.widthMm),
      height: toPx(canvas.heightMm),
      fill: 'transparent',
      stroke: '#e48b48',
      strokeWidth: 1,
      strokeDashArray: [6, 4],
      selectable: false,
      evented: false,
      hoverCursor: 'default',
    });
    trim.set({ dhGuide: true, excludeFromExport: true });
    guides.push(trim);

    const safe = new Rect({
      left: trimLeftPx() + toPx(canvas.safeMarginMm),
      top: trimTopPx() + toPx(canvas.safeMarginMm),
      width: Math.max(1, toPx(canvas.widthMm - canvas.safeMarginMm * 2)),
      height: Math.max(1, toPx(canvas.heightMm - canvas.safeMarginMm * 2)),
      fill: 'transparent',
      stroke: '#7a9b8e',
      strokeWidth: 1,
      strokeDashArray: [2, 4],
      selectable: false,
      evented: false,
      hoverCursor: 'default',
    });
    safe.set({ dhGuide: true, excludeFromExport: true });
    guides.push(safe);

    cv.add(...guides);
    cv.sendObjectToBack?.(safe);
    cv.sendObjectToBack?.(trim);
    cv.requestRenderAll();
  }, [canvas.heightMm, canvas.safeMarginMm, canvas.widthMm, showGuides, toPx, trimLeftPx, trimTopPx]);

  /* ------------------------------------------------------------------ */
  /* Clamping — keep artwork inside the bleed box                        */
  /* ------------------------------------------------------------------ */

  const clampObject = useCallback((obj: any) => {
    const cv = fabricRef.current;
    if (!cv || !obj) return;
    obj.setCoords();
    const br = obj.getBoundingRect();
    const W = cv.getWidth();
    const H = cv.getHeight();
    if (br.width > W || br.height > H) return;

    let dx = 0;
    let dy = 0;
    if (br.left < 0) dx = -br.left;
    if (br.top < 0) dy = -br.top;
    if (br.left + br.width > W) dx = W - (br.left + br.width);
    if (br.top + br.height > H) dy = H - (br.top + br.height);

    if (dx || dy) {
      obj.set({ left: obj.left + dx, top: obj.top + dy });
      obj.setCoords();
    }
  }, []);

  /** Fold a non-uniform text scale back into font size / box width. */
  const normalizeTextScale = useCallback(
    (obj: any) => {
      if (!obj || obj.get?.('dhType') !== 'text') return;
      const sx = Number(obj.scaleX) || 1;
      const sy = Number(obj.scaleY) || 1;
      if (Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) < 0.001) return;
      obj.set({
        width: obj.width * sx,
        fontSize: obj.fontSize * sy,
        scaleX: 1,
        scaleY: 1,
      });
      obj.setCoords();
    },
    [],
  );

  /* ------------------------------------------------------------------ */
  /* Canvas construction                                                 */
  /* ------------------------------------------------------------------ */

  const buildDocument = useCallback(
    (doc: DesignDocument) => {
      const cv = fabricRef.current;
      const fabric = fabricModuleRef.current;
      if (!cv || !fabric) return;
      const { Textbox, Rect } = fabric as any;

      for (const obj of [...cv.getObjects()]) {
        if (!obj.get?.('dhGuide')) cv.remove(obj);
      }
      metaRef.current.clear();

      for (const o of doc.objects) {
        const widthPx = toPx(o.widthMm);
        const left = toPx(canvas.bleedMm + o.xMm + o.widthMm / 2);

        let obj: any;

        if (o.type === 'text') {
          obj = new Textbox(o.text, {
            left,
            top: 0,
            width: widthPx,
            fontSize: ptToPx(o.fontSizePt),
            fontFamily: o.fontFamily,
            fontWeight: o.fontWeight,
            fill: o.fill,
            textAlign: o.align,
            lineHeight: o.lineHeight,
            charSpacing: (o.letterSpacingPt / o.fontSizePt) * 1000,
            originX: 'center',
            originY: 'center',
            angle: o.rotation,
            opacity: o.opacity,
          });
          // Text height depends on wrapping, so position it after measuring.
          obj.set({ top: toPx(canvas.bleedMm + o.yMm) + obj.height / 2 });
          obj.set({ dhType: 'text', dhId: o.id, dhPlaceholder: o.placeholder });
        } else if (o.type === 'rect') {
          const top = toPx(canvas.bleedMm + o.yMm + o.heightMm / 2);
          obj = new Rect({
            left,
            top,
            width: widthPx,
            height: toPx(o.heightMm),
            fill: o.fill,
            stroke: o.stroke || undefined,
            strokeWidth: toPx(o.strokeWidthMm),
            rx: toPx(o.radiusMm),
            ry: toPx(o.radiusMm),
            originX: 'center',
            originY: 'center',
            angle: o.rotation,
            opacity: o.opacity,
          });
          obj.set({ dhType: 'rect', dhId: o.id });
        } else {
          // Image: rendered asynchronously once the signed URL resolves.
          const top = toPx(canvas.bleedMm + o.yMm + o.heightMm / 2);
          const placeholder = new Rect({
            left,
            top,
            width: widthPx,
            height: toPx(o.heightMm),
            fill: '#e9e6dc',
            stroke: '#c9c5b8',
            strokeWidth: 1,
            originX: 'center',
            originY: 'center',
            angle: o.rotation,
            opacity: o.opacity,
          });
          placeholder.set({ dhType: 'image', dhId: o.id, dhPending: true });
          cv.add(placeholder);
          metaRef.current.set(o.id, {
            srcPath: o.src,
            naturalWidthPx: o.naturalWidthPx,
            naturalHeightPx: o.naturalHeightPx,
            fit: o.fit,
          });
          void hydrateImage(o, placeholder);
          continue;
        }

        cv.add(obj);
      }

      cv.requestRenderAll();
      drawGuides();
      refreshLayers();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canvas.bleedMm, drawGuides, ptToPx, refreshLayers, toPx],
  );

  const hydrateImage = useCallback(
    async (o: any, placeholder: any) => {
      const fabric = fabricModuleRef.current;
      const cv = fabricRef.current;
      if (!fabric || !cv) return;
      try {
        let url = o.src;
        if (!url.startsWith('data:') && !url.startsWith('http')) {
          const res = await fetch(`/api/uploads?path=${encodeURIComponent(o.src)}`);
          if (!res.ok) throw new Error('image unavailable');
          const json = await res.json();
          url = json.url;
        }
        const img = await (fabric as any).FabricImage.fromURL(url, { crossOrigin: 'anonymous' });
        img.set({
          left: placeholder.left,
          top: placeholder.top,
          originX: 'center',
          originY: 'center',
          angle: placeholder.angle,
          opacity: placeholder.opacity,
        });
        const boxW = placeholder.width;
        const boxH = placeholder.height;
        const ratio = Math.min(boxW / img.width, boxH / img.height);
        img.scale(ratio);
        img.set({
          dhType: 'image',
          dhId: o.id,
          dhFit: o.fit,
          dhSrc: o.src,
        });
        cv.remove(placeholder);
        cv.add(img);
        cv.requestRenderAll();
        refreshLayers();
      } catch {
        // Leave the placeholder visible so the user can see something is wrong.
        placeholder.set({ fill: '#f6dede', stroke: '#d98c8c' });
        cv.requestRenderAll();
      }
    },
    [refreshLayers],
  );

  /* ------------------------------------------------------------------ */
  /* Mount                                                               */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    let disposed = false;

    (async () => {
      const fabric = await import('fabric');
      if (disposed) return;
      fabricModuleRef.current = fabric;

      const host = hostRef.current;
      const el = canvasElRef.current;
      if (!host || !el) return;

      const totalMm = Math.max(canvas.widthMm + canvas.bleedMm * 2, canvas.heightMm + canvas.bleedMm * 2);
      const available = Math.min(host.clientWidth || 640, 720);
      pxPerMmRef.current = Math.min(MAX_PX_PER_MM, Math.max(MIN_PX_PER_MM, available / totalMm));

      const width = Math.round(toPx(canvas.widthMm + canvas.bleedMm * 2));
      const height = Math.round(toPx(canvas.heightMm + canvas.bleedMm * 2));

      const { Canvas, Rect } = fabric as any;
      const cv = new Canvas(el, {
        width,
        height,
        backgroundColor: canvas.background,
        preserveObjectStacking: true,
        selection: true,
      });
      fabricRef.current = cv;

      // Hard clip so nothing can render outside the bleed box.
      const clip = new Rect({ left: 0, top: 0, width, height, absolutePositioned: true });
      cv.clipPath = clip;

      cv.on('selection:created', (e: any) => setSelected(describeSelected(e.selected?.[0] ?? null)));
      cv.on('selection:updated', (e: any) => setSelected(describeSelected(e.selected?.[0] ?? null)));
      cv.on('selection:cleared', () => setSelected(null));

      cv.on('object:modified', (e: any) => {
        const obj = e.target;
        if (!obj) return;
        normalizeTextScale(obj);
        clampObject(obj);
        setSelected(describeSelected(obj));
        refreshLayers();
      });

      cv.on('object:moving', (e: any) => {
        if (e.target) clampObject(e.target);
      });

      cv.on('object:added', () => refreshLayers());
      cv.on('object:removed', () => refreshLayers());

      buildDocument(initialDocument);
      setReady(true);
    })();

    return () => {
      disposed = true;
      const cv = fabricRef.current;
      fabricRef.current = null;
      try {
        cv?.dispose?.();
      } catch {
        /* ignore */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    drawGuides();
  }, [ready, showGuides, drawGuides]);

  /* ------------------------------------------------------------------ */
  /* Object creation                                                     */
  /* ------------------------------------------------------------------ */

  const newId = () => (globalThis.crypto?.randomUUID?.() ?? `id_${Date.now()}_${Math.random().toString(36).slice(2)}`);

  const addText = useCallback(() => {
    const cv = fabricRef.current;
    const fabric = fabricModuleRef.current;
    if (!cv || !fabric) return;
    const { Textbox } = fabric as any;
    const id = newId();
    const obj = new Textbox('Your text', {
      left: toPx(canvas.bleedMm + canvas.widthMm / 2),
      top: toPx(canvas.bleedMm + canvas.heightMm / 2),
      width: toPx(Math.max(10, canvas.widthMm - canvas.safeMarginMm * 2)),
      fontSize: ptToPx(18),
      fontFamily: 'Manrope',
      fontWeight: 700,
      fill: '#121412',
      textAlign: 'center',
      originX: 'center',
      originY: 'center',
    });
    obj.set({ dhType: 'text', dhId: id, dhPlaceholder: null });
    cv.add(obj);
    cv.setActiveObject(obj);
    cv.requestRenderAll();
    setSelected(describeSelected(obj));
    refreshLayers();
  }, [canvas, describeSelected, ptToPx, refreshLayers, toPx]);

  const addRect = useCallback(() => {
    const cv = fabricRef.current;
    const fabric = fabricModuleRef.current;
    if (!cv || !fabric) return;
    const { Rect } = fabric as any;
    const id = newId();
    const size = Math.min(canvas.widthMm, canvas.heightMm) / 3;
    const obj = new Rect({
      left: toPx(canvas.bleedMm + canvas.widthMm / 2),
      top: toPx(canvas.bleedMm + canvas.heightMm / 2),
      width: toPx(size),
      height: toPx(size),
      fill: '#e48b48',
      originX: 'center',
      originY: 'center',
    });
    obj.set({ dhType: 'rect', dhId: id });
    cv.add(obj);
    cv.setActiveObject(obj);
    cv.requestRenderAll();
    setSelected(describeSelected(obj));
    refreshLayers();
  }, [canvas, describeSelected, refreshLayers, toPx]);

  const addImage = useCallback(
    async (file: File) => {
      const cv = fabricRef.current;
      const fabric = fabricModuleRef.current;
      if (!cv || !fabric) return;
      setBusyImage(true);
      setError('');
      try {
        const form = new FormData();
        form.append('file', file);
        if (orderId) form.append('orderId', orderId);
        const res = await fetch('/api/uploads', { method: 'POST', body: form });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Upload failed');

        const img = await (fabric as any).FabricImage.fromURL(data.url, { crossOrigin: 'anonymous' });
        const maxBox = Math.min(canvas.widthMm, canvas.heightMm) * 0.6;
        const ratioMmPerPx = Math.min(maxBox / img.width, maxBox / img.height);
        const wPx = img.width * ratioMmPerPx * pxPerMm();
        const hPx = img.height * ratioMmPerPx * pxPerMm();
        const id = newId();

        img.set({
          left: toPx(canvas.bleedMm + canvas.widthMm / 2),
          top: toPx(canvas.bleedMm + canvas.heightMm / 2),
          originX: 'center',
          originY: 'center',
          dhType: 'image',
          dhId: id,
          dhSrc: data.path,
          dhFit: 'contain',
        });
        // Normalise to a 1:1 scale whose on-canvas size matches wPx/hPx.
        img.scaleX = wPx / img.width;
        img.scaleY = hPx / img.height;

        metaRef.current.set(id, {
          srcPath: data.path,
          naturalWidthPx: data.widthPx,
          naturalHeightPx: data.heightPx,
          fit: 'contain',
        });

        cv.add(img);
        cv.setActiveObject(img);
        cv.requestRenderAll();
        setSelected(describeSelected(img));
        refreshLayers();
      } catch (e: any) {
        setError(e?.message || 'Could not add the image.');
      } finally {
        setBusyImage(false);
      }
    },
    [canvas, describeSelected, orderId, pxPerMm, refreshLayers, toPx],
  );

  const deleteSelected = useCallback(() => {
    const cv = fabricRef.current;
    if (!cv) return;
    const active = cv.getActiveObject();
    if (!active) return;
    cv.remove(active);
    cv.discardActiveObject();
    cv.requestRenderAll();
    setSelected(null);
    refreshLayers();
  }, [refreshLayers]);

  const selectById = useCallback((id: string) => {
    const cv = fabricRef.current;
    if (!cv) return;
    const obj = cv.getObjects().find((o: any) => o.get?.('dhId') === id);
    if (!obj) return;
    cv.setActiveObject(obj);
    cv.requestRenderAll();
    setSelected(describeSelected(obj));
  }, [describeSelected]);

  /* ------------------------------------------------------------------ */
  /* Property editing                                                    */
  /* ------------------------------------------------------------------ */

  const updateSelected = useCallback(
    (patch: Record<string, any>) => {
      const cv = fabricRef.current;
      if (!cv) return;
      const obj = cv.getActiveObject();
      if (!obj) return;

      const mapped: Record<string, any> = {};
      if (patch.text !== undefined) mapped.text = patch.text;
      if (patch.fontFamily !== undefined) mapped.fontFamily = patch.fontFamily;
      if (patch.fontSizePt !== undefined) mapped.fontSize = ptToPx(patch.fontSizePt);
      if (patch.fontWeight !== undefined) mapped.fontWeight = patch.fontWeight;
      if (patch.fill !== undefined) mapped.fill = patch.fill;
      if (patch.align !== undefined) mapped.textAlign = patch.align;
      if (patch.lineHeight !== undefined) mapped.lineHeight = patch.lineHeight;
      if (patch.rotation !== undefined) mapped.angle = patch.rotation;
      if (patch.letterSpacingPt !== undefined && obj.get?.('dhType') === 'text') {
        mapped.charSpacing = (patch.letterSpacingPt / (patch.fontSizePt ?? pxToPt(obj.fontSize))) * 1000;
      }
      if (patch.placeholder !== undefined) obj.set({ dhPlaceholder: patch.placeholder || null });
      if (patch.widthMm !== undefined) {
        const newW = toPx(patch.widthMm);
        mapped.scaleX = newW / obj.width;
      }
      if (patch.heightMm !== undefined && obj.get?.('dhType') !== 'text') {
        const newH = toPx(patch.heightMm);
        mapped.scaleY = newH / obj.height;
      }

      obj.set(mapped);
      obj.setCoords();
      clampObject(obj);
      cv.requestRenderAll();
      setSelected(describeSelected(obj));
      refreshLayers();
    },
    [clampObject, describeSelected, pxToPt, ptToPx, refreshLayers, toPx],
  );

  /* ------------------------------------------------------------------ */
  /* Save                                                                */
  /* ------------------------------------------------------------------ */

  const save = useCallback(async () => {
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const document = serialize();
      if (document.objects.length === 0) throw new Error('Add at least one element before saving.');

      const res = await fetch('/api/designs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: orderId ?? undefined,
          designDocumentId: designId ?? undefined,
          title: `${productName}${orderNumber ? ` #${orderNumber}` : ''}`,
          document,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save the design.');

      setDesignId(data.designDocumentId);
      setVersion(data.version);
      setMessage(`Saved as version ${data.version}.${orderId ? ' Artwork submitted for proofing.' : ''}`);
      docRef.current = document;
    } catch (e: any) {
      setError(e?.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  }, [designId, orderId, orderNumber, productName, serialize]);

  /* ------------------------------------------------------------------ */
  /* Render                                                              */
  /* ------------------------------------------------------------------ */

  const totalMmW = canvas.widthMm + canvas.bleedMm * 2;
  const totalMmH = canvas.heightMm + canvas.bleedMm * 2;

  return (
    <div className="studio">
      <div className="studio-toolbar">
        <div className="studio-toolgroup">
          <button className="button secondary sm" onClick={addText} type="button">+ Text</button>
          <button className="button secondary sm" onClick={addRect} type="button">+ Shape</button>
          <label className="button secondary sm file-button">
            {busyImage ? 'Uploading…' : '+ Image'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,application/pdf,.pdf,.ai"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void addImage(f);
                e.target.value = '';
              }}
            />
          </label>
          <button className="button ghost sm" onClick={deleteSelected} type="button" disabled={!selected}>
            Delete
          </button>
        </div>
        <div className="studio-toolgroup">
          <button
            className={`button ghost sm ${showGuides ? 'active' : ''}`}
            onClick={() => setShowGuides((v) => !v)}
            type="button"
          >
            {showGuides ? 'Guides on' : 'Guides off'}
          </button>
          <button className="button primary sm" onClick={save} disabled={saving || !ready} type="button">
            {saving ? 'Saving…' : orderId ? 'Save & submit artwork' : 'Save design'}
          </button>
        </div>
      </div>

      {error && <p className="error-text">{error}</p>}
      {message && <p className="success-text">{message}</p>}

      <div className="studio-grid">
        <div className="studio-canvas-column">
          <div className="studio-canvas-wrap" ref={hostRef}>
            <canvas ref={canvasElRef} />
          </div>
          <div className="studio-canvas-meta">
            <span>
              Trim {canvas.widthMm}×{canvas.heightMm} mm
            </span>
            <span>Bleed {canvas.bleedMm} mm</span>
            <span>Safe {canvas.safeMarginMm} mm</span>
            <span>{canvas.dpi} DPI</span>
            <span>{canvas.colorMode}</span>
            <span>Total {round(totalMmW)}×{round(totalMmH)} mm</span>
          </div>
          <p className="micro">
            The orange dashed line is the trim edge. Keep all text and logos inside the green dotted
            safe area. Artwork is clipped to the bleed box, so nothing unprintable can be created.
          </p>
        </div>

        <aside className="studio-panel">
          <section>
            <h3>Properties</h3>
            {!selected && <p className="muted small">Select an element to edit it.</p>}
            {selected?.type === 'text' && (
              <div className="studio-fields">
                <label>
                  Text
                  <textarea
                    rows={3}
                    value={selected.text ?? ''}
                    onChange={(e) => updateSelected({ text: e.target.value })}
                  />
                </label>
                <label>
                  Font
                  <select
                    value={selected.fontFamily}
                    onChange={(e) => updateSelected({ fontFamily: e.target.value })}
                  >
                    {FONT_STACKS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </label>
                <div className="studio-two">
                  <label>
                    Size (pt)
                    <input
                      type="number"
                      min={4}
                      max={400}
                      value={selected.fontSizePt ?? 18}
                      onChange={(e) => updateSelected({ fontSizePt: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    Weight
                    <select
                      value={selected.fontWeight ?? 700}
                      onChange={(e) => updateSelected({ fontWeight: Number(e.target.value) })}
                    >
                      {[300, 400, 500, 600, 700, 800, 900].map((w) => (
                        <option key={w} value={w}>{w}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="studio-two">
                  <label>
                    Colour
                    <input
                      type="color"
                      value={selected.fill || '#121412'}
                      onChange={(e) => updateSelected({ fill: e.target.value })}
                    />
                  </label>
                  <label>
                    Align
                    <select
                      value={selected.align ?? 'left'}
                      onChange={(e) => updateSelected({ align: e.target.value })}
                    >
                      <option value="left">Left</option>
                      <option value="center">Centre</option>
                      <option value="right">Right</option>
                    </select>
                  </label>
                </div>
                <label>
                  Tracking (pt)
                  <input
                    type="number"
                    step={0.5}
                    value={selected.letterSpacingPt ?? 0}
                    onChange={(e) => updateSelected({ letterSpacingPt: Number(e.target.value) })}
                  />
                </label>
                <label>
                  VDP placeholder
                  <input
                    placeholder="e.g. name"
                    value={selected.placeholder ?? ''}
                    onChange={(e) => updateSelected({ placeholder: e.target.value })}
                  />
                  <small className="micro">Binds this text to a CSV column during variable-data runs.</small>
                </label>
              </div>
            )}

            {selected?.type === 'rect' && (
              <div className="studio-fields">
                <label>
                  Fill
                  <input
                    type="color"
                    value={selected.fill || '#e48b48'}
                    onChange={(e) => updateSelected({ fill: e.target.value })}
                  />
                </label>
              </div>
            )}

            {selected && (
              <div className="studio-two">
                <label>
                  Width (mm)
                  <input
                    type="number"
                    step={0.5}
                    value={selected.widthMm}
                    onChange={(e) => updateSelected({ widthMm: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Height (mm)
                  <input
                    type="number"
                    step={0.5}
                    value={selected.heightMm}
                    disabled={selected.type === 'text'}
                    onChange={(e) => updateSelected({ heightMm: Number(e.target.value) })}
                  />
                </label>
              </div>
            )}

            {selected && (
              <label>
                Rotation ({selected.rotation}°)
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={selected.rotation}
                  onChange={(e) => updateSelected({ rotation: Number(e.target.value) })}
                />
              </label>
            )}
          </section>

          <section>
            <h3>Layers</h3>
            {layers.length === 0 && <p className="muted small">No elements yet.</p>}
            <ul className="studio-layers">
              {layers.map((l) => (
                <li key={l.id}>
                  <button
                    type="button"
                    className={`studio-layer ${selected?.id === l.id ? 'active' : ''}`}
                    onClick={() => selectById(l.id)}
                  >
                    <span className="layer-type">{l.type}</span>
                    <span className="layer-label">{l.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3>Versions</h3>
            <p className="muted small">
              Current: v{version}. Every save creates an immutable revision.
            </p>
            <ul className="studio-versions">
              {versions.slice(0, 6).map((v) => (
                <li key={v.id}>
                  <strong>v{v.version}</strong>
                  <span>
                    {v.createdAt ? new Date(v.createdAt).toLocaleString('en-IN') : '—'}
                  </span>
                </li>
              ))}
              {versions.length === 0 && <li className="muted">No saved versions yet.</li>}
            </ul>
          </section>
        </aside>
      </div>

    </div>
  );
}
