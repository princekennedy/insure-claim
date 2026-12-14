'use client';

import { useState, FormEvent } from 'react';
import Link from 'next/link';
import { Input, Button } from '@/lib/components/ui';
import { forgotPassword, requestPasswordResetOtp } from '@/lib/services/auth';
import styles from '../login/login.module.css';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'link' | 'otp' | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(nextMode: 'link' | 'otp') {
    setError('');
    setMode(nextMode);
    setLoading(true);
    try {
      if (nextMode === 'otp') await requestPasswordResetOtp({ email });
      else await forgotPassword({ email });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      setMode(null);
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await handleSubmit('otp');
  }

  if (mode) {
    return (
      <div className={styles.form} style={{ textAlign: 'center' }}>
        <h1 className={styles.title}>Check your email</h1>
        <p className={styles.subtitle}>
          {mode === 'otp'
            ? `If an account exists for ${email}, we sent a 6-digit reset code.`
            : `If an account exists for ${email}, we sent a password reset link.`}
        </p>
        {mode === 'otp' && (
          <p className={styles.homeLink}>
            <Link href={`/reset-password?email=${encodeURIComponent(email)}`} className={styles.link}>
              Enter reset code
            </Link>
          </p>
        )}
        <p className={styles.homeLink}>
          <Link href="/login" className={styles.link}>Back to login</Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <h1 className={styles.title}>Forgot password</h1>
      <p className={styles.subtitle}>Get a one-time code or a reset link by email</p>

      {error && (
        <div className={styles.error}>
          <svg viewBox="0 0 20 20" fill="currentColor" className={styles.errorIcon}>
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
          </svg>
          {error}
        </div>
      )}

      <Input label="Email address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required autoComplete="email" />

      <Button type="submit" fullWidth loading={loading && mode !== 'link'}>Send reset code (OTP)</Button>
      <Button type="button" variant="secondary" fullWidth loading={loading && mode !== 'otp'} onClick={() => handleSubmit('link')}>
        Send reset link instead
      </Button>

      <p className={styles.homeLink}>
        <Link href="/login" className={styles.link}>Back to login</Link>
      </p>
    </form>
  );
}
