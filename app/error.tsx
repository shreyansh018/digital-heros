'use client';

export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  const staleBundle = /ChunkLoadError|Loading chunk|dynamically imported module/i.test(error.message);
  return (
    <main className="wrap page-shell">
      <section className="panel error-panel">
        <p className="eyebrow">SOMETHING WENT WRONG</p>
        <h1>{staleBundle ? 'A fresh page load is needed.' : 'We could not load this page.'}</h1>
        <p className="lead">
          {staleBundle
            ? 'The application was updated while this page was open. Reload to fetch the latest files.'
            : 'Your order and artwork are safe. Try the request again or return to your account.'}
        </p>
        <div className="actions">
          <button className="button primary" onClick={() => staleBundle ? window.location.reload() : reset()}>
            {staleBundle ? 'Reload page' : 'Try again'}
          </button>
          <a className="button secondary" href="/account">Go to my account</a>
        </div>
      </section>
    </main>
  );
}
