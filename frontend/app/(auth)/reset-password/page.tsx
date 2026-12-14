'use client';

import { useState, FormEvent, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Input, Button } from '@/lib/components/ui';
import { resetPassword, resetPasswordWithOtp, verifyPasswordResetOtp } from '@/lib/services/auth';
import styles from '../login/login.module.css';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [otp, setOtp] = useState('');
  const [otpVerified, setOtpVerified] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const isOtpMode = !token;

  async function handleVerifyOtp() {
    setError('');
    setVerifying(true);
    try {
      await verifyPasswordResetOtp({ email, otp });
      setOtpVerified(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired code');
    } finally {
      setVerifying(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (token) {
        await resetPassword({ token, newPassword: password });
      } else {
        if (!otpVerified) { setError('Verify your code first.'); return; }
        await resetPasswordWithOtp({ email, otp, newPassword: password });
      }
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div className={styles.form} style={{ textAlign: 'center' }}>
        <h1 className={styles.title}>Password reset successful</h1>
        <p className={styles.subtitle}>You can now log in with your new password.</p>
        <p className={styles.homeLink}><Link href="/login" className={styles.link}>Go to login</Link></p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={styles.form}>
      <h1 className={styles.title}>Reset password</h1>
      <p className={styles.subtitle}>{isOtpMode ? 'Enter the code sent to your email, then choose a new password.' : 'Enter your new password below.'}</p>

      {error && (
        <div className={styles.error}>
          <svg viewBox="0 0 20 20" fill="currentColor" className={styles.errorIcon}>
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
          </svg>
          {error}
        </div>
      )}

      {isOtpMode && (
        <>
          <Input label="Email address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required autoComplete="email" />
          <Input label="Reset code" value={otp} onChange={(e) => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); setOtpVerified(false); }} placeholder="6-digit code" required inputMode="numeric" />
          <Button type="button" variant="secondary" fullWidth loading={verifying} onClick={handleVerifyOtp} disabled={email.trim() === '' || otp.length !== 6}>
            {otpVerified ? 'Code verified' : 'Verify code'}
          </Button>
        </>
      )}

      <Input label="New Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter new password (min 10 chars)" required />
      <Button type="submit" fullWidth loading={loading}>Reset Password</Button>

      <p className={styles.homeLink}>
        <Link href="/forgot-password" className={styles.link}>Need a new code?</Link>
      </p>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className={styles.form}>Loading...</div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
