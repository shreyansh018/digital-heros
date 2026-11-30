'use client';

import dynamic from 'next/dynamic';

/**
 * Fabric.js touches `window`/`document` at import time, so the editor is
 * loaded client-side only. This wrapper keeps the page a Server Component.
 */
const Studio = dynamic(() => import('./studio'), {
  ssr: false,
  loading: () => (
    <div className="studio-loading">
      <p className="muted">Loading the print studio…</p>
    </div>
  ),
});

export default Studio;
