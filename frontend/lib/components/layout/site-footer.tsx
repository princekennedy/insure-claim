import styles from './site-footer.module.css';

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <p className={styles.footerCopy}>
          Britam Insurance PLC - Motor Insurance Claims Platform
        </p>
      </div>
    </footer>
  );
}
