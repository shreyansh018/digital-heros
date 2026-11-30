'use client';
import { Suspense } from 'react';
import LoginForm from './login-form';
export default function LoginPage() { return <Suspense fallback={<main className="wrap page-shell"><p>Loading...</p></main>}><LoginForm /></Suspense>; }
