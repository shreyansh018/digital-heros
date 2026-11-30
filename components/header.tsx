 'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { SessionUser } from '@/lib/rbac/shared';
import { hasRole } from '@/lib/rbac/shared';
import MobileNav from '@/components/mobile-nav';

export default function Header() {
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' })
      .then((response) => response.ok ? response.json() : { user: null })
      .then((data) => {
        if (active) setUser(data.user ?? null);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  return (
    <header className="site-header">
      <Link href="/" className="brand"><span className="brand-mark">dh.</span> DIGITAL HEROES</Link>
      <nav>
        <Link href="/products/custom-stickers">Configure</Link>
        {user && <Link href="/account">My orders</Link>}
        {user && <Link href="/designs">Saved designs</Link>}
        {user && <Link href="/notifications">Notifications</Link>}
        {hasRole(user, 'designer', 'admin') && <Link href="/designer">Designer</Link>}
        {hasRole(user, 'production', 'admin') && <Link href="/production">Production</Link>}
        {hasRole(user, 'admin') && <Link href="/admin">Admin</Link>}
        {!user ? <Link href="/login">Sign in</Link> : <form action="/api/auth/logout" method="post"><button className="link-button" type="submit">Sign out</button></form>}
      </nav>
      <Link className="header-cta" href="/products">Start a project ↗</Link>
      <MobileNav user={user} />
    </header>
  );
}
