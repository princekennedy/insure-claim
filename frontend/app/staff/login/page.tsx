'use client';

import { useState, useEffect, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Input, Button, PasswordInput, startLoginTransition } from '@/lib/components/ui';
import { login, isAuthenticated } from '@/lib/services/auth';
import styles from './login.module.css';

export default function StaffLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Redirect if already logged in (middleware will handle role-based redirect)
  useEffect(() => {
    if (typeof window !== 'undefined' && isAuthenticated()) {
      // Let middleware handle the role-based redirect
      router.push('/dashboard');
    }
  }, [router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login({ email, password });
      startLoginTransition();
      // Middleware will handle role-based redirect after successful login
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={styles.form}
      data-staff-login
      aria-busy={loading}
    >
      <aside className={styles.identityPanel} aria-label="Staff portal information">
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <path
                d="M16 3.5 26 7v7.4c0 6.5-4 11.6-10 14.1-6-2.5-10-7.6-10-14.1V7l10-3.5Z"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              <path
                d="m11.5 15.8 3 3 6-6.2"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className={styles.brandName}>InsureClaim</span>
        </div>

        <div className={styles.identityCopy}>
          <p className={styles.eyebrow}>InsureClaim operations</p>
          <h1 className={styles.title}>Staff Portal</h1>
          <p className={styles.subtitle}>
            Secure access for claims, policy, and customer operations.
          </p>
        </div>

        <div className={styles.securityPanel}>
          <div className={styles.securityHeading}>
            <span className={styles.securityIcon} aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none">
                <rect x="4.25" y="8.5" width="11.5" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="M6.75 8.5V6.25a3.25 3.25 0 1 1 6.5 0V8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="10" cy="12.25" r="1" fill="currentColor" />
              </svg>
            </span>
            <span>Authorized personnel only</span>
          </div>
          <ul className={styles.trustList}>
            <li>
              <span aria-hidden="true">✓</span>
              Protected staff access
            </li>
            <li>
              <span aria-hidden="true">✓</span>
              Role-based permissions
            </li>
          </ul>
        </div>

        <span className={styles.panelIndex} aria-hidden="true">01 / STAFF ACCESS</span>
      </aside>

      <section className={styles.formPanel} aria-label="Sign in">
        <div className={styles.formHeading}>
          <p className={styles.formEyebrow}>Welcome back</p>
          <h2 className={styles.formTitle}>Sign in to your account</h2>
          <p className={styles.formIntro}>Use your staff credentials to continue.</p>
        </div>

        {error && (
          <div className={styles.error} role="alert" aria-live="assertive">
            <svg viewBox="0 0 20 20" fill="currentColor" className={styles.errorIcon} aria-hidden="true">
              <path
                fillRule="evenodd"
                d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                clipRule="evenodd"
              />
            </svg>
            <span>{error}</span>
          </div>
        )}

        <div className={styles.credentials}>
          <Input
            label="Email address"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="staff@britam.co.ke"
            required
            autoComplete="email"
          />

          <PasswordInput
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            required
            autoComplete="current-password"
            showStrength={false}
          />
        </div>

        <Button
          type="submit"
          fullWidth
          size="lg"
          className={styles.submitButton}
          disabled={loading}
          loading={loading}
          aria-label={loading ? 'Signing in' : 'Sign in'}
        >
          Sign in
        </Button>
        <span className={styles.visuallyHidden} role="status" aria-live="polite">
          {loading ? 'Signing in…' : ''}
        </span>

        <div className={styles.formFooter}>
          <Link href="/forgot-password" className={styles.link}>
            Forgot password?
          </Link>
        </div>
      </section>
    </form>
  );
}
