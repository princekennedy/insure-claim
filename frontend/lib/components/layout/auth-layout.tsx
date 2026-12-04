import { ReactNode } from 'react';
import { SiteHeader } from './site-header';
import { SiteFooter } from './site-footer';
import styles from './auth-layout.module.css';

interface AuthLayoutProps {
  children: ReactNode;
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className={styles.layout}>
      <SiteHeader />
      <main className={styles.main}>
        <div className={styles.card}>{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}
