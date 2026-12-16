'use client';

import { useState, useEffect, useSyncExternalStore, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Input, Button, PasswordInput, startLoginTransition } from '@/lib/components/ui';
import { login, isAuthenticated } from '@/lib/services/auth';
import { clearTokens } from '@/lib/services/api';
import styles from './login.module.css';

// Subscribing to the query string keeps the server and first client render
// identical (empty), so the "blocked" note only appears after hydration.
function useLocationSearch(): string {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('popstate', onChange);
      return () => window.removeEventListener('popstate', onChange);
    },
    () => window.location.search,
    () => '',
  );
}

function getSafeRedirect(search: string): string | undefined {
  const redirect = new URLSearchParams(search).get('redirect');
  if (!redirect || !redirect.startsWith('/') || redirect.startsWith('//') || redirect.includes('\\')) {
    return undefined;
  }

  return redirect;
}

export default function LoginPage() {
  const router = useRouter();
  const search = useLocationSearch();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const searchParams = new URLSearchParams(search);
  const blocked = searchParams.get('blocked') === '1';
  const redirectTo = getSafeRedirect(search);

  // Two directions bounce between /login and /dashboard:
  //   * this page sends us to the portal whenever a session token exists,
  //   * the guards (middleware + the server layout) send us back to /login
  //     whenever they reject it.
  // A guard that rejects but leaves the tokens behind would therefore bounce
  // forever, so every rejection is tagged with `?blocked=1`. Seeing that tag
  // means "the last attempt was turned away" - drop the tokens and show the
  // form instead of asking for the portal again.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (blocked) {
      clearTokens();
      return;
    }

    const hasSessionCookie = /(?:^|;\s*)accessToken=/.test(document.cookie);
    if (hasSessionCookie && isAuthenticated()) {
      router.replace(redirectTo || '/dashboard');
    } else if (!hasSessionCookie) {
      clearTokens();
    }
  }, [router, blocked, redirectTo]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login({ email, password });
      startLoginTransition();
      router.push(redirectTo || '/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.cardContent} data-customer-login>
      <aside className={styles.identityPanel} aria-label="InsureClaim customer portal">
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
          <p className={styles.eyebrow}>Your cover, clearly in view</p>
          <h1 className={styles.title}>With you every step of the way</h1>
          <p className={styles.subtitle}>
            Manage policies, file claims, and track your insurance journey from one secure place.
          </p>
        </div>

        <ul className={styles.serviceList} aria-label="What you can do">
          <li>
            <span className={styles.serviceIcon} aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none">
                <path d="M10 3.2v13.6M3.2 10h13.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            </span>
            <span>File claims</span>
          </li>
          <li>
            <span className={styles.serviceIcon} aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none">
                <path d="M3.4 14.7 7.3 10.8l2.7 2.4 6.6-7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M12.7 6.2h3.9v3.9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span>Track progress</span>
          </li>
          <li>
            <span className={styles.serviceIcon} aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none">
                <path d="M3.5 6.2h13M5.2 3.8h9.6a1.7 1.7 0 0 1 1.7 1.7v9a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7v-9a1.7 1.7 0 0 1 1.7-1.7Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                <path d="M6.5 10h3.2m-3.2 3h6.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </span>
            <span>Manage policies</span>
          </li>
        </ul>

        <span className={styles.panelNote} aria-hidden="true">CUSTOMER PORTAL&nbsp; / &nbsp;01</span>
      </aside>

      <section className={styles.formPanel} aria-label="Sign in to your account">
        <div className={styles.formHeading}>
          <p className={styles.formEyebrow}>Welcome back</p>
          <h2 className={styles.formTitle}>Sign in to your account</h2>
          <p className={styles.formIntro}>Your policies and claims are just a moment away.</p>
        </div>

        <form onSubmit={handleSubmit} className={styles.credentialsForm} aria-busy={loading}>
          {(error || blocked) && (
            <div className={styles.error} role="alert" aria-live="assertive">
              <svg viewBox="0 0 20 20" fill="currentColor" className={styles.errorIcon} aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                  clipRule="evenodd"
                />
              </svg>
              <span>{error || 'Your session expired. Please sign in again.'}</span>
            </div>
          )}

          <div className={styles.credentials}>
            <Input
              label="Email address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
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

          <div className={styles.securityNote}>
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <rect x="4.25" y="8.5" width="11.5" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
              <path d="M6.75 8.5V6.25a3.25 3.25 0 1 1 6.5 0V8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="10" cy="12.25" r="1" fill="currentColor" />
            </svg>
            <span>Secure sign-in keeps your account protected.</span>
          </div>

          <Button
            type="submit"
            fullWidth
            size="lg"
            className={styles.submitButton}
            loading={loading}
            aria-label={loading ? 'Signing in' : 'Sign in'}
          >
            Sign in
          </Button>
          <span className={styles.visuallyHidden} role="status" aria-live="polite">
            {loading ? 'Signing in…' : ''}
          </span>

          <div className={styles.forgotRow}>
            <Link href="/forgot-password" className={styles.link}>
              Forgot password?
            </Link>
          </div>

          <p className={styles.footer}>
            Don&apos;t have an account?{' '}
            <Link href="/register" className={styles.link}>
              Sign up
            </Link>
          </p>

          <p className={styles.homeLink}>
            <Link href="/" className={styles.link}>
              Back to home
            </Link>
          </p>
        </form>
      </section>
    </div>
  );
}
