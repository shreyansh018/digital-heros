'use client';
import { FormEvent, useEffect, useState } from 'react';

type Role = 'customer' | 'admin' | 'designer' | 'production';
type Item = Record<string, unknown>;
type AdminData = { users: Item[]; products: Item[]; divisions: Item[]; templates: Item[] };

export function AdminManagement() {
  const [data, setData] = useState<AdminData | null>(null);
  const [message, setMessage] = useState('');
  async function load() {
    const response = await fetch('/api/admin/manage');
    const next = await response.json() as AdminData & { error?: string };
    if (!response.ok) throw new Error(next.error ?? 'Unable to load management data');
    setData(next);
  }
  useEffect(() => { void load().catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Unable to load')); }, []);
  async function patchUser(user: Item, roles: Role[], status: string) {
    const response = await fetch('/api/admin/manage', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'user', id: user.id, status, roles }) });
    if (!response.ok) throw new Error(((await response.json()) as { error?: string }).error ?? 'Update failed');
    await load();
  }
  async function createRecord(type: 'product' | 'template', event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = type === 'product'
      ? { type, slug: String(form.get('slug')), name: String(form.get('name')), description: String(form.get('description') || ''), basePrice: Number(form.get('basePrice') || 0), configSchema: {}, pricingRules: {} }
      : { type, name: String(form.get('name')), description: String(form.get('description') || ''), document: {} };
    const response = await fetch('/api/admin/manage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    if (!response.ok) throw new Error(((await response.json()) as { error?: string }).error ?? 'Create failed');
    event.currentTarget.reset();
    await load();
  }
  if (!data) return <section className="panel"><h2>Management</h2><p>{message || 'Loading…'}</p></section>;
  const roles: Role[] = ['customer', 'designer', 'production', 'admin'];
  return <section className="panel"><h2>User, product &amp; template management</h2>
    <div className="admin-orders">{data.users.map((user) => <article className="admin-order" key={String(user.id)}><div className="admin-order-top"><strong>{String(user.name || 'Unnamed')}</strong><small>{String(user.email)}</small></div><p>Status: {String(user.status)}</p><div className="order-actions">{roles.map((role) => <label key={role}><input type="checkbox" checked={(user.roles as Role[]).includes(role)} onChange={(event) => { const next = (user.roles as Role[]).filter((item) => item !== role); if (event.target.checked) next.push(role); void patchUser(user, next, String(user.status)).catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Update failed')); }} /> {role}</label>)}<button className="button secondary" onClick={() => void patchUser(user, user.roles as Role[], user.status === 'active' ? 'suspended' : 'active').catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Update failed'))}>{user.status === 'active' ? 'Suspend' : 'Activate'}</button></div></article>)}</div>
    <h3>Products</h3>
    <form className="panel" onSubmit={(event) => void createRecord('product', event).catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Create failed'))}><label htmlFor="product-slug">Slug</label><input id="product-slug" name="slug" pattern="[a-z0-9-]+" required /><label htmlFor="product-name">Name</label><input id="product-name" name="name" required /><label htmlFor="product-price">Base price</label><input id="product-price" name="basePrice" type="number" min="0" step="0.01" required /><label htmlFor="product-description">Description</label><textarea id="product-description" name="description" /><button className="button primary">Create product</button></form>
    <div className="admin-orders">{data.products.map((product) => <article className="admin-order" key={String(product.id)}><strong>{String(product.name)}</strong><p>{String(product.slug)} · ₹{String(product.basePrice)} · {product.active ? 'Active' : 'Inactive'}</p></article>)}</div>
    <h3>Templates</h3>
    <form className="panel" onSubmit={(event) => void createRecord('template', event).catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Create failed'))}><label htmlFor="template-name">Name</label><input id="template-name" name="name" required /><label htmlFor="template-description">Description</label><textarea id="template-description" name="description" /><button className="button primary">Create template</button></form>
    <div className="admin-orders">{data.templates.map((template) => <article className="admin-order" key={String(template.id)}><strong>{String(template.name)}</strong><p>{String(template.description || 'No description')} · {template.active ? 'Active' : 'Inactive'}</p></article>)}</div>
    {message && <p role="status" className="micro">{message}</p>}
  </section>;
}
