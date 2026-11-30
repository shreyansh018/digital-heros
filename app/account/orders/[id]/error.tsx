'use client';

export default function OrderError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isChunkError =
    error?.name === 'ChunkLoadError' ||
    /Loading chunk|ChunkLoadError|Failed to fetch dynamically imported module/i.test(error?.message || '');

  return (
    <main className="wrap page-shell">
      <div className="panel">
        <p className="eyebrow">ORDER DETAIL</p>
        <h1>{isChunkError ? 'App updated — reload needed' : 'Could not load order'}</h1>
        <p className="muted">
          {isChunkError
            ? 'The dev server was restarted or rebuilt. Reloading will fetch the latest page bundle.'
            : error?.message || 'Something went wrong while loading this order.'}
        </p>
        <div className="actions-stack" style={{ flexDirection: 'row', gap: 8 }}>
          <button className="button primary" onClick={() => (isChunkError ? window.location.reload() : reset())}>
            {isChunkError ? 'Reload page' : 'Try again'}
          </button>
          <a className="button secondary" href="/account">Back to orders</a>
        </div>
      </div>
    </main>
  );
}
