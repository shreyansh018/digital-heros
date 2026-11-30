'use client';

import { FormEvent, useState } from 'react';
import type { AdminManagementData } from '@/lib/admin/service';
import type { Role } from '@/lib/rbac';

type AdminManagementProps = {
  initialData: AdminManagementData | null;
  initialError?: string;
};

const ROLES: Role[] = ['customer', 'designer', 'production', 'admin'];

function responseError(response: Response, fallback: string) {
  return response.json()
    .then((body: { error?: string }) => body.error ?? fallback)
    .catch(() => fallback);
}

export function AdminManagement({ initialData, initialError = '' }: AdminManagementProps) {
  const [data, setData] = useState<AdminManagementData | null>(initialData);
  const [message, setMessage] = useState(initialError);
  const [loading, setLoading] = useState(!initialData && !initialError);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyType, setBusyType] = useState<'product' | 'template' | null>(null);

  async function load() {
    setLoading(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/manage', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(await responseError(response, 'Unable to load management data.'));
      setData(await response.json() as AdminManagementData);
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Unable to load management data.');
    } finally {
      setLoading(false);
    }
  }

  async function patchUser(userId: string, roles: Role[], status: string) {
    setBusyUserId(userId);
    setMessage('');
    try {
      const response = await fetch('/api/admin/manage', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ type: 'user', id: userId, status, roles }),
      });
      if (!response.ok) throw new Error(await responseError(response, 'User update failed.'));
      await load();
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'User update failed.');
    } finally {
      setBusyUserId(null);
    }
  }

  async function createRecord(type: 'product' | 'template', event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyType(type);
    setMessage('');
    try {
      const form = new FormData(event.currentTarget);
      const payload = type === 'product'
        ? {
            type,
            slug: String(form.get('slug') ?? ''),
            name: String(form.get('name') ?? ''),
            description: String(form.get('description') ?? ''),
            basePrice: Number(form.get('basePrice') ?? 0),
            configSchema: {},
            pricingRules: {},
          }
        : {
            type,
            name: String(form.get('name') ?? ''),
            description: String(form.get('description') ?? ''),
            document: {},
          };
      const response = await fetch('/api/admin/manage', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(await responseError(response, `Unable to create ${type}.`));
      event.currentTarget.reset();
      await load();
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : `Unable to create ${type}.`);
    } finally {
      setBusyType(null);
    }
  }

  if (!data) {
    return (
      <section className="panel admin-management">
        <div className="panel-head">
          <div>
            <p className="eyebrow">PLATFORM DATA</p>
            <h2>Management</h2>
          </div>
          <button className="button secondary" type="button" onClick={() => void load()} disabled={loading}>
            {loading ? 'Loading…' : 'Retry'}
          </button>
        </div>
        <p className={message ? 'error-text' : 'muted'}>{message || 'Loading management data…'}</p>
      </section>
    );
  }

  return (
    <section className="panel admin-management">
      <div className="panel-head">
        <div>
          <p className="eyebrow">PLATFORM DATA</p>
          <h2>Management</h2>
          <p className="micro">Manage access, catalog products, and reusable design templates.</p>
        </div>
        <button className="button secondary" type="button" onClick={() => void load()} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh data'}
        </button>
      </div>

      <div className="admin-management-section">
        <div className="section-heading">
          <div>
            <h3>Users &amp; access</h3>
            <p className="micro">{data.users.length} account{data.users.length === 1 ? '' : 's'} in the platform.</p>
          </div>
        </div>
        <div className="admin-user-grid">
          {data.users.map((user) => {
            const userRoles = user.roles ?? [];
            const busy = busyUserId === user.id;
            return (
              <article className="admin-user-card" key={user.id}>
                <div className="admin-user-heading">
                  <div>
                    <strong>{user.name || 'Unnamed user'}</strong>
                    <span>{user.email}</span>
                  </div>
                  <span className={`status ${user.status === 'active' ? 'status-completed' : 'status-cancelled'}`}>
                    {user.status}
                  </span>
                </div>
                <div className="admin-role-list" aria-label={`Roles for ${user.email}`}>
                  {ROLES.map((role) => (
                    <label className="admin-role-option" key={role}>
                      <input
                        type="checkbox"
                        checked={userRoles.includes(role)}
                        disabled={busy}
                        onChange={(event) => {
                          const nextRoles = userRoles.filter((item) => item !== role);
                          if (event.target.checked) nextRoles.push(role);
                          void patchUser(user.id, nextRoles, user.status);
                        }}
                      />
                      <span>{role}</span>
                    </label>
                  ))}
                </div>
                <button
                  className="button ghost admin-user-action"
                  type="button"
                  disabled={busy}
                  onClick={() => void patchUser(user.id, userRoles, user.status === 'active' ? 'suspended' : 'active')}
                >
                  {busy ? 'Saving…' : user.status === 'active' ? 'Suspend account' : 'Activate account'}
                </button>
              </article>
            );
          })}
        </div>
      </div>

      <div className="admin-management-section">
        <div className="section-heading">
          <div>
            <h3>Products</h3>
            <p className="micro">{data.products.length} catalog product{data.products.length === 1 ? '' : 's'}.</p>
          </div>
        </div>
        <form
          className="admin-form"
          onSubmit={(event) => void createRecord('product', event)}
        >
          <div className="admin-form-grid">
            <label className="form-field">
              Product name
              <input name="name" placeholder="Custom stickers" required />
            </label>
            <label className="form-field">
              Slug
              <input name="slug" pattern="[a-z0-9-]+" placeholder="custom-stickers" required />
            </label>
            <label className="form-field">
              Base price
              <input name="basePrice" type="number" min="0" step="0.01" placeholder="500" required />
            </label>
            <label className="form-field form-field-wide">
              Description
              <textarea name="description" rows={3} placeholder="Short description for the catalog." />
            </label>
          </div>
          <button className="button primary" type="submit" disabled={busyType === 'product'}>
            {busyType === 'product' ? 'Creating…' : 'Create product'}
          </button>
        </form>
        <div className="admin-record-grid">
          {data.products.map((product) => (
            <article className="admin-record-card" key={product.id}>
              <div>
                <strong>{product.name}</strong>
                <span>{product.slug}</span>
              </div>
              <p>{product.description || 'No description'}</p>
              <div className="admin-record-meta">
                <b>₹{product.basePrice}</b>
                <span className={`status ${product.active ? 'status-completed' : 'status-cancelled'}`}>
                  {product.active ? 'Active' : 'Inactive'}
                </span>
              </div>
            </article>
          ))}
        </div>
      </div>

      <div className="admin-management-section">
        <div className="section-heading">
          <div>
            <h3>Templates</h3>
            <p className="micro">{data.templates.length} saved template{data.templates.length === 1 ? '' : 's'}.</p>
          </div>
        </div>
        <form
          className="admin-form"
          onSubmit={(event) => void createRecord('template', event)}
        >
          <div className="admin-form-grid">
            <label className="form-field">
              Template name
              <input name="name" placeholder="Event badge" required />
            </label>
            <label className="form-field form-field-wide">
              Description
              <textarea name="description" rows={3} placeholder="What this template is used for." />
            </label>
          </div>
          <button className="button primary" type="submit" disabled={busyType === 'template'}>
            {busyType === 'template' ? 'Creating…' : 'Create template'}
          </button>
        </form>
        <div className="admin-record-grid">
          {data.templates.map((template) => (
            <article className="admin-record-card" key={template.id}>
              <div>
                <strong>{template.name}</strong>
                <span>{template.description || 'No description'}</span>
              </div>
              <span className={`status ${template.active ? 'status-completed' : 'status-cancelled'}`}>
                {template.active ? 'Active' : 'Inactive'}
              </span>
            </article>
          ))}
        </div>
      </div>

      {message && <p role="status" className="admin-feedback">{message}</p>}
    </section>
  );
}
