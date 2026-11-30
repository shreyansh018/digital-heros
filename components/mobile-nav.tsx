'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { SessionUser } from '@/lib/rbac/shared';
import { hasRole } from '@/lib/rbac/shared';

export default function MobileNav({ user }: { user?: SessionUser | null }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <div className="mobile-nav">
      <button
        className="mobile-nav-toggle"
        type="button"
        aria-expanded={open}
        aria-controls="mobile-navigation"
        aria-label={open ? 'Close navigation' : 'Open navigation'}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? '×' : '☰'}
      </button>
      {open && (
        <nav id="mobile-navigation" className="mobile-nav-menu" aria-label="Mobile navigation">
          <Link href="/products" onClick={close}>Products</Link>
          <Link href="/products/custom-stickers" onClick={close}>Configure</Link>
          {user && <Link href="/account" onClick={close}>My orders</Link>}
          {user && <Link href="/designs" onClick={close}>Saved designs</Link>}
          {user && <Link href="/notifications" onClick={close}>Notifications</Link>}
          {hasRole(user, 'designer', 'admin') && <Link href="/designer" onClick={close}>Designer</Link>}
          {hasRole(user, 'production', 'admin') && <Link href="/production" onClick={close}>Production</Link>}
          {hasRole(user, 'admin') && <Link href="/admin" onClick={close}>Admin</Link>}
          {!user ? (
            <Link href="/login" onClick={close}>Sign in</Link>
          ) : (
            <form action="/api/auth/logout" method="post">
              <button className="link-button" type="submit">Sign out</button>
            </form>
          )}
        </nav>
      )}
    </div>
  );
}
