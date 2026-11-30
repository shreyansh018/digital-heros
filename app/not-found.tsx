import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="wrap page-shell">
      <section className="panel empty-state">
        <p className="eyebrow">404 / NOT FOUND</p>
        <h1>That page is off the press.</h1>
        <p>The page or order may have moved, or you may not have access to it.</p>
        <div className="actions">
          <Link className="button primary" href="/">Return home</Link>
          <Link className="button secondary" href="/account">My orders</Link>
        </div>
      </section>
    </main>
  );
}
