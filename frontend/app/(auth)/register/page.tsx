'use client';

import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Input, Button, PasswordInput, PhoneInput } from '@/lib/components/ui';
import { register, resendVerification, isAuthenticated } from '@/lib/services/auth';
import styles from './register.module.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 10;

type FieldErrors = {
  fullName?: string;
  email?: string;
  phone?: string;
  password?: string;
};

export default function RegisterPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    fullName: '',
    phone: '',
  });
  const [phoneValue, setPhoneValue] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendError, setResendError] = useState('');

  // Redirect if already logged in (middleware will handle role-based redirect),
  // unless we are showing the post-registration verification notice.
  if (typeof window !== 'undefined' && isAuthenticated() && !success) {
    router.push('/dashboard');
    return null;
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  }

  function validateDetails(): boolean {
    const next: FieldErrors = {};

    if (!formData.fullName.trim()) {
      next.fullName = 'Please enter your full name';
    }

    if (!formData.email.trim()) {
      next.email = 'Please enter your email address';
    } else if (!EMAIL_PATTERN.test(formData.email.trim())) {
      next.email = 'Please enter a valid email address';
    }

    if (!formData.phone.trim()) {
      next.phone = 'Please enter your phone number';
    } else if (formData.phone.replace(/\D/g, '').length < 9) {
      next.phone = 'Please enter a valid phone number';
    }

    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  function handleContinue() {
    setError('');
    if (validateDetails()) {
      setStep(2);
    }
  }

  async function submitRegistration() {
    const next: FieldErrors = {};

    if (!formData.password) {
      next.password = 'Please create a password';
    } else if (formData.password.length < MIN_PASSWORD_LENGTH) {
      next.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
    }

    setFieldErrors(next);
    if (Object.keys(next).length > 0) {
      return;
    }

    setLoading(true);
    setError('');

    try {
      await register(formData);
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setResending(true);
    setResendMessage('');
    setResendError('');

    try {
      await resendVerification({ email: formData.email });
      setResendMessage('Verification email sent. Check your inbox and spam folder.');
    } catch (err) {
      setResendError(err instanceof Error ? err.message : 'We could not resend the email. Please try again.');
    } finally {
      setResending(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (step === 1) {
      handleContinue();
      return;
    }

    await submitRegistration();
  }

  if (success) {
    return (
      <div className={styles.cardContent} data-customer-register>
        <section className={styles.formPanel} aria-label="Account verification">
          <div className={styles.form}>
            <div className={styles.intro}>
              <p className={styles.formEyebrow}>Registration complete</p>
              <h1 className={styles.title}>Check your inbox</h1>
              <p className={styles.subtitle}>
                Your account is ready. We sent a verification link to <strong>{formData.email}</strong>.
              </p>
            </div>

            <div className={styles.successPanel} role="status">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={styles.successIcon} aria-hidden="true">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <path d="m9 11 3 3L22 4" />
              </svg>
              <p>
                Open the link within 24 hours to verify your address. You can keep using your
                dashboard while you wait.
              </p>
            </div>

            {resendMessage && (
              <div className={styles.notice} role="status">
                {resendMessage}
              </div>
            )}

            {resendError && (
              <div className={styles.error} role="alert">
                {resendError}
              </div>
            )}

            <div className={styles.actions}>
              <Button type="button" variant="secondary" onClick={handleResend} loading={resending}>
                Resend email
              </Button>
              <Button type="button" onClick={() => router.push('/dashboard')}>
                Go to dashboard
              </Button>
            </div>

            <p className={styles.homeLink}>
              <Link href="/" className={styles.link}>
                Back to home
              </Link>
            </p>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={styles.cardContent} data-customer-register>
      <section className={styles.formPanel} aria-label="Create your account">
        <form onSubmit={handleSubmit} className={styles.form} noValidate>
          <div className={styles.intro}>
            <p className={styles.formEyebrow}>Get started</p>
            <h1 className={styles.title}>Create your account</h1>
            <p className={styles.subtitle}>Join Britam to file and track your claims online</p>
          </div>

          <div className={styles.steps} aria-label="Registration progress">
            <div className={`${styles.step} ${step === 1 ? styles.stepActive : styles.stepDone}`}>
              <span className={styles.stepNumber}>
                {step > 1 ? (
                  <svg viewBox="0 0 20 20" fill="currentColor" className={styles.checkIcon}>
                    <path
                      fillRule="evenodd"
                      d="M16.704 5.29a1 1 0 010 1.42l-7.5 7.5a1 1 0 01-1.42 0l-3.5-3.5a1 1 0 011.42-1.42L8.5 12.09l6.79-6.8a1 1 0 011.414 0z"
                      clipRule="evenodd"
                    />
                  </svg>
                ) : (
                  '1'
                )}
              </span>
              <span className={styles.stepLabel}>Your details</span>
            </div>

            <span
              className={`${styles.connector} ${step > 1 ? styles.connectorDone : ''}`}
              aria-hidden="true"
            />

            <div className={`${styles.step} ${step === 2 ? styles.stepActive : ''}`}>
              <span className={styles.stepNumber}>2</span>
              <span className={styles.stepLabel}>Security</span>
            </div>
          </div>

          {error && (
            <div className={styles.error} role="alert">
              <svg viewBox="0 0 20 20" fill="currentColor" className={styles.errorIcon}>
                <path
                  fillRule="evenodd"
                  d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                  clipRule="evenodd"
                />
              </svg>
              {error}
            </div>
          )}

          {step === 1 ? (
            <div className={styles.fields}>
              <Input
                label="Full name"
                name="fullName"
                value={formData.fullName}
                onChange={handleChange}
                placeholder="John Doe"
                error={fieldErrors.fullName}
                autoComplete="name"
              />

              <Input
                label="Email address"
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="you@example.com"
                error={fieldErrors.email}
                autoComplete="email"
              />

              <PhoneInput
                label="Phone number"
                value={phoneValue}
                onValueChange={(value) => {
                  setPhoneValue(value);
                  setFormData((prev) => ({ ...prev, phone: value }));
                  if (fieldErrors.phone) {
                    setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                  }
                }}
                placeholder="712345678"
                error={fieldErrors.phone}
                defaultCountry="MW"
              />

              <Button type="submit" fullWidth>
                Continue
              </Button>
            </div>
          ) : (
            <div className={styles.fields}>
              <div className={styles.summary}>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Name</span>
                  <span className={styles.summaryValue}>{formData.fullName}</span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Email</span>
                  <span className={styles.summaryValue}>{formData.email}</span>
                </div>
                <button type="button" className={styles.editLink} onClick={() => setStep(1)}>
                  Edit details
                </button>
              </div>

              <PasswordInput
                label="Password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Min 10 characters"
                error={fieldErrors.password}
                autoComplete="new-password"
                showStrength
              />

              <div className={styles.securityNote}>
                <svg viewBox="0 0 20 20" fill="currentColor" className={styles.lockIcon}>
                  <path
                    fillRule="evenodd"
                    d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>Secure registration with end-to-end encryption</span>
              </div>

              <div className={styles.actions}>
                <Button type="button" variant="secondary" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button type="submit" loading={loading}>
                  Create account
                </Button>
              </div>

              <p className={styles.privacyNote}>
                By creating an account, you agree to our{' '}
                <Link href="/terms" className={styles.link}>
                  Terms of Service
                </Link>{' '}
                and{' '}
                <Link href="/privacy" className={styles.link}>
                  Privacy Policy
                </Link>
              </p>
            </div>
          )}

          <p className={styles.footer}>
            Already have an account?{' '}
            <Link href="/login" className={styles.link}>
              Sign in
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
