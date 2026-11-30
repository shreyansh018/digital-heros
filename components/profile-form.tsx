'use client';
import { FormEvent, useState } from 'react';

export function ProfileForm({ initialName, email }: { initialName: string; email: string }) {
  const [name, setName] = useState(initialName);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/account/profile', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Unable to save profile');
      setMessage('Profile saved.');
    } catch (error: unknown) { setMessage(error instanceof Error ? error.message : 'Unable to save profile'); }
    finally { setBusy(false); }
  }
  return (
    <form className="panel profile-form" onSubmit={submit}>
      <h2>Profile &amp; settings</h2>
      <label className="form-field" htmlFor="profile-name">
        Name
        <input id="profile-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
      </label>
      <p className="micro">Signed in as {email}. Authentication is managed by Firebase.</p>
      <button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
      {message && <p role="status" className="micro">{message}</p>}
    </form>
  );
}
