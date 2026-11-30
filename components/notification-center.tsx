'use client';

import { useEffect, useState } from 'react';

type Notification = {
  id: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
  orderId?: string | null;
};

export default function NotificationCenter() {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load notifications');
      setItems(data.notifications ?? []);
    } catch (e: any) {
      setError(e.message || 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function markRead(id: string) {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }

  async function markAllRead() {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ all: true }),
    });
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
  }

  const unread = items.filter((n) => !n.read).length;

  return (
    <div className="panel">
      <div className="panel-head">
        <div>
          <h2>Notifications</h2>
          <p className="muted">{unread} unread</p>
        </div>
        <div className="actions-stack" style={{ flexDirection: 'row', gap: 8 }}>
          <button className="button ghost sm" onClick={load} type="button">Refresh</button>
          <button className="button secondary sm" onClick={markAllRead} type="button" disabled={unread === 0}>
            Mark all read
          </button>
        </div>
      </div>

      {loading && <p className="muted">Loading notifications…</p>}
      {error && <p className="error-text">{error}</p>}
      {!loading && items.length === 0 && <p className="muted">No notifications yet.</p>}

      <ul className="notification-list">
        {items.map((n) => (
          <li key={n.id} className={`notification-item ${n.read ? 'read' : 'unread'}`}>
            <div className="notification-main">
              <div className="notification-top">
                <strong>{n.title}</strong>
                <span className="micro">{new Date(n.createdAt).toLocaleString('en-IN')}</span>
              </div>
              <p>{n.body}</p>
              <div className="notification-meta">
                <span className="status-pill status-order-created">{n.type.replace(/_/g, ' ')}</span>
                {n.orderId && <a href={`/account/orders/${n.orderId}`} className="link-inline">View order</a>}
              </div>
            </div>
            {!n.read && (
              <button className="button ghost sm" type="button" onClick={() => markRead(n.id)}>
                Mark read
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
