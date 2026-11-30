'use client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { getFirebaseClient } from '@/lib/auth/firebase-client';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  type User,
} from 'firebase/auth';

const REDIRECT_BASE = 'https://digital-heroes.invalid';

function safeNext(value: string | null) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return '/account';
  }

  try {
    const decoded = decodeURIComponent(value);
    if (
      !decoded.startsWith('/') ||
      decoded.startsWith('//') ||
      decoded.includes('\\') ||
      /[\u0000-\u001F\u007F]/.test(decoded)
    ) {
      return '/account';
    }
    const parsed = new URL(decoded, REDIRECT_BASE);
    if (parsed.origin !== REDIRECT_BASE) return '/account';
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/account';
  }
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function LoginForm() {
  const [mode, setMode] = useState<'login'|'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const search = useSearchParams();
  const next = safeNext(search.get('next'));

  async function afterAuth(user: User) {
    // The sign-in token is already fresh. Forcing a refresh adds another
    // Firebase round trip and makes Google sign-in feel unnecessarily slow.
    if (!user.emailVerified) {
      throw new Error('Please verify your email before signing in.');
    }
    const idToken = await user.getIdToken();
    // Use a browser-native POST so the Set-Cookie response is committed before
    // the server redirects to the protected page. A fetch followed by client
    // navigation can be interrupted before browsers persist that cookie.
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = `/api/auth/session?next=${encodeURIComponent(next)}`;
    const token = document.createElement('input');
    token.type = 'hidden';
    token.name = 'idToken';
    token.value = idToken;
    form.appendChild(token);
    document.body.appendChild(form);
    form.submit();
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const { auth } = getFirebaseClient();
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        if (name) await updateProfile(cred.user, { displayName: name });
        await sendEmailVerification(cred.user);
        setMessage('Account created. Verification email sent. Please verify your email, then sign in.');
      } else {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        await afterAuth(cred.user);
      }
    } catch (error: unknown) {
      setError(errorMessage(error, 'Authentication failed'));
    } finally {
      setLoading(false);
    }
  }

  async function google() {
    setError('');
    setLoading(true);
    try {
      const { auth, googleProvider } = getFirebaseClient();
      const cred = await signInWithPopup(auth, googleProvider);
      await afterAuth(cred.user);
    } catch (error: unknown) {
      setError(errorMessage(error, 'Google sign-in failed'));
    } finally {
      setLoading(false);
    }
  }

  async function reset() {
    if (!email) {
      setError('Enter your email first.');
      return;
    }
    setError('');
    setMessage('');
    try {
      const { auth } = getFirebaseClient();
      await sendPasswordResetEmail(auth, email);
      setMessage('Password reset email sent.');
    } catch (error: unknown) {
      setError(errorMessage(error, 'Could not send reset email'));
    }
  }

  return (
    <main className="wrap page-shell login-shell">
      <div className="login-card">
        <p className="eyebrow">DIGITAL HEROES / ACCOUNT</p>
        <h1>{mode === 'login' ? 'Welcome back.' : 'Join the studio.'}</h1>
        <p className="lead">
          Secure sign-in with Firebase Authentication. Roles and business data are managed in PostgreSQL.
        </p>
        <form onSubmit={submit} className="login-form">
          {mode === 'signup' && (
            <label>
              Full name
              <input
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your name"
              />
            </label>
          )}
          <label>
            Email
            <input
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
            />
          </label>
          <label>
            Password
            <input
              required
              type="password"
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 8 characters"
            />
          </label>
          <button className="button primary full" type="submit" disabled={loading}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign in →' : 'Create account →'}
          </button>
        </form>
        <button className="button secondary full" onClick={google} disabled={loading} type="button">
          Continue with Google
        </button>
        {error && <p className="error-text">{error}</p>}
        {message && <p className="success-text">{message}</p>}
        <div className="login-links">
          <button
            className="switch-mode"
            onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
            type="button"
          >
            {mode === 'login' ? 'New here? Create account' : 'Already registered? Sign in'}
          </button>
          {mode === 'login' && (
            <button className="switch-mode" onClick={reset} type="button">
              Forgot password?
            </button>
          )}
        </div>
        <p className="micro">Admin/staff accounts are provisioned by admins. Customers can self-register.</p>
        <Link className="text-link" href="/">← Back to storefront</Link>
      </div>
    </main>
  );
}
