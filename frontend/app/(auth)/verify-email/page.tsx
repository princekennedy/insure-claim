'use client';

import { useEffect, useState, Suspense, FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Input, Button } from '@/lib/components/ui';
import { verifyEmail, resendVerification, isAuthenticated } from '@/lib/services/auth';
import styles from '../login/login.module.css';

type Status = 'verifying' | 'success' | 'error';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [status, setStatus] = useState<Status>('verifying');
  const [message, setMessage] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendError, setResendError] = useState('');

  useEffect(() => {
    setSignedIn(isAuthenticated());
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (!token) {
      setStatus('error');
      setMessage('This verification link is missing its token. Request a new email below.');
      return;
    }

    verifyEmail({ token })
      .then(() => {
        if (!cancelled) setStatus('success');
      })
      .catch((err) => {
        if (!cancelled) {
          setStatus('error');
          setMessage(
            err instanceof Error
              ? err.message
              : 'We could not verify your email address. Request a new email below.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleResend(e: FormEvent) {
    e.preventDefault();
    setResending(true);
    setResendMessage('');
    setResendError('');

    try {
      await resendVerification({ email: email.trim() });
      setResendMessage('If that email belongs to an unverified account, a new link is on its way.');
    } catch (err) {
      setResendError(err instanceof Error ? err.message : 'We could not resend the email. Please try again.');
    } finally {
      setResending(false);
    }
  }

  if (status === 'verifying') {
    return (
      <div className={styles.form}>
        <h1 className={styles.title}>Verifying your email</h1>
        <p className={styles.subtitle}>One moment while we confirm your address...</p>
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div className={styles.form}>
        <h1 className={styles.title}>Email verified</h1>
        <p className={styles.subtitle}>
          Thanks for confirming your email address. Your account is now fully verified.
        </p>
        <p className={styles.homeLink}>
          {signedIn ? (
            <Link href="/dashboard" className={styles.link}>
              Go to dashboard
            </Link>
          ) : (
            <Link href="/login" className={styles.link}>
              Sign in
            </Link>
          )}
        </p>
      </div>
    );
  }

  return (
    <div className={styles.form}>
      <h1 className={styles.title}>Verification failed</h1>
      <p className={styles.subtitle}>{message}</p>

      {resendMessage && (
        <div className={styles.success} role="status">
          {resendMessage}
        </div>
      )}

      {resendError && (
        <div className={styles.error} role="alert">
          {resendError}
        </div>
      )}

      <form onSubmit={handleResend} className={styles.form} noValidate>
        <Input
          label="Email address"
          type="email"
          name="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
        />
        <Button type="submit" fullWidth loading={resending}>
          Resend verification email
        </Button>
      </form>

      <p className={styles.homeLink}>
        <Link href="/login" className={styles.link}>
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className={styles.form}>Verifying your email...</div>}>
      <VerifyEmailContent />
    </Suspense>
  );
}
