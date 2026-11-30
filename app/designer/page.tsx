import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { getOrderDetail } from '@/lib/orders/queries';
import { getDesignForOrder, resolveCanvasForOrder } from '@/lib/designs/service';
import { emptyDesignDocument, type DesignCanvas } from '@/lib/designs/types';
import Studio from '@/components/designer/studio-loader';

type SearchParams = Promise<{
  orderId?: string;
  widthCm?: string;
  heightCm?: string;
  material?: string;
  qty?: string;
}>;

function num(v: string | undefined, fallback: number) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export default async function DesignerPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser().catch(() => null);
  const sp = await searchParams;

  if (!user) {
    const next = sp.orderId ? `/designer?orderId=${sp.orderId}` : '/designer';
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }

  let canvas: DesignCanvas;
  let designId: string | null = null;
  let version = 0;
  let versions: { id: string; version: number; createdAt: string | null }[] = [];
  let productName = 'Custom stickers';
  let orderNumber: string | null = null;
  let initialDocument = emptyDesignDocument();

  if (sp.orderId) {
    const order = await getOrderDetail(sp.orderId, user);
    if (!order) redirect('/account');

    orderNumber = String(order.orderNumber ?? '');
    canvas = await resolveCanvasForOrder(order.id);

    const existing = await getDesignForOrder(order.id);
    if (existing) {
      designId = existing.document.id;
      version = existing.document.currentVersion;
      versions = existing.versions.map((v) => ({
        id: v.id,
        version: v.version,
        createdAt: v.createdAt ? v.createdAt.toISOString() : null,
      }));
      initialDocument = {
        schema: 1,
        canvas: { ...canvas, ...((existing.document.documentJson as any)?.canvas ?? {}) },
        objects: (existing.document.documentJson as any)?.objects ?? [],
      };
    } else {
      initialDocument = emptyDesignDocument(canvas);
    }
    productName = String(order.configuration?.productName ?? 'Custom order');
  } else {
    const widthCm = num(sp.widthCm, 5);
    const heightCm = num(sp.heightCm, 5);
    canvas = {
      widthMm: widthCm * 10,
      heightMm: heightCm * 10,
      bleedMm: 3,
      safeMarginMm: 5,
      dpi: 300,
      colorMode: 'RGB',
      background: '#ffffff',
    };
    initialDocument = emptyDesignDocument(canvas);
  }

  return (
    <main className="wrap page-shell">
      <div className="breadcrumbs">
        <Link href="/">Home</Link> / <Link href="/account">Account</Link> / Print studio
      </div>
      <div className="dashboard-title">
        <div>
          <p className="eyebrow">WEB-TO-PRINT STUDIO</p>
          <h1>
            Make your <em>mark.</em>
          </h1>
          <p className="lead">
            {sp.orderId
              ? `Editing artwork for order #${orderNumber}. Saves create a new version and submit the artwork for proofing.`
              : 'Build artwork inside the print area. Saving stores a versioned design you can reuse on a future order.'}
          </p>
        </div>
        {sp.orderId && (
          <div className="actions-stack">
            <Link className="button ghost" href={`/account/orders/${sp.orderId}`}>
              Back to order
            </Link>
          </div>
        )}
      </div>

      <Studio
        orderId={sp.orderId ?? null}
        orderNumber={orderNumber}
        initialDocument={initialDocument}
        initialDesignId={designId}
        initialVersion={version}
        productName={productName}
        versions={versions}
      />
    </main>
  );
}
