import Link from 'next/link';
import styles from './site-header.module.css';

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <Link href="/" className={styles.logo}>
          <div className={styles.logoContainer}>
            <span className={styles.logoText}>Britam</span>
            <span className={styles.logoTagline}>With you every step of the way</span>
          </div>
        </Link>
        <nav className={styles.nav}>
          <Link href="/login" className={styles.navLink}>Track Claim</Link>
          <Link href="/login" className={styles.navLink}>Feedback</Link>
          <Link href="/staff/login" className={styles.navLink}>Staff Portal</Link>
          <Link href="/login" className={styles.navButton}>Sign In</Link>
        </nav>
      </div>
    </header>
  );
}
