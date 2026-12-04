import { ReactNode } from 'react';
import { SiteHeader, SiteFooter } from '@/lib/components/layout';
import styles from './layout.module.css';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.layout}>
      <SiteHeader />
      <main className={styles.main}>{children}</main>
      <SiteFooter />
    </div>
  );
}
