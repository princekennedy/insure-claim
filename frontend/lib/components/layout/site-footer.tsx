import Link from 'next/link';
import styles from './site-footer.module.css';

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <div className={styles.footerBrand}>
          <svg viewBox="0 0 32 32" className={styles.footerLogo}>
            <rect x="2" y="2" width="28" height="28" rx="6" fill="#2563eb" />
            <path d="M10 22V10h4l6 6v6h-4l-6-6z" fill="white" />
          </svg>
          <span>InsureClaim Portal</span>
        </div>
        <div className={styles.footerLinks}>
          <Link href="/customer/claims?newClaim=true">File a Claim</Link>
          <Link href="/login">Track Claim</Link>
          <Link href="/login">Feedback</Link>
          <Link href="/staff/login">Staff Portal</Link>
          <Link href="/login">Sign In</Link>
        </div>
        <p className={styles.footerCopy}>
          Britam Insurance PLC - Motor Insurance Claims Platform
        </p>
      </div>
    </footer>
  );
}
