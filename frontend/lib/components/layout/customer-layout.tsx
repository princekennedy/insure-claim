'use client';

import { ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { getCurrentUser, logout, resendVerification } from '../../services/auth';
import { getRecentClaimActivity, type CustomerClaimActivity } from '../../services/customer-activity';
import { formatDate } from '../../types/claim';
import styles from './app-layout.module.css';

interface CustomerLayoutProps {
  children: ReactNode;
}

function DashboardIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="5" rx="1" />
      <rect x="14" y="12" width="7" height="9" rx="1" />
      <rect x="3" y="16" width="7" height="5" rx="1" />
    </svg>
  );
}

function ClaimsIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

function PolicyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

function KycIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function GarageIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function FeedbackIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

const navGroups = [
  {
    label: 'Overview',
    items: [{ href: '/customer/dashboard', label: 'Dashboard', icon: DashboardIcon }],
  },
  {
    label: 'Claims & Policies',
    items: [
      { href: '/customer/claims', label: 'Claims', icon: ClaimsIcon },
      { href: '/customer/policies', label: 'Policies', icon: PolicyIcon },
      { href: '/customer/kyc', label: 'KYC', icon: KycIcon },
    ],
  },
  {
    label: 'Service Network',
    items: [
      { href: '/customer/garages', label: 'Garages', icon: GarageIcon },
      { href: '/customer/feedback', label: 'Feedback', icon: FeedbackIcon },
    ],
  },
];

export function CustomerLayout({ children }: CustomerLayoutProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [currentUser, setCurrentUser] = useState<{ fullName: string; email: string; emailVerified: boolean } | null>(null);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [activity, setActivity] = useState<CustomerClaimActivity[] | null>(null);
  const [activityError, setActivityError] = useState('');
  const [resendingVerification, setResendingVerification] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState('');
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const notificationButtonRef = useRef<HTMLButtonElement>(null);
  const mobileNavigationToggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    getCurrentUser()
      .then((currentUser) => {
        if (!cancelled) {
          setCurrentUser({
            fullName: currentUser.fullName,
            email: currentUser.email,
            emailVerified: currentUser.emailVerified,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCurrentUser(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let active = true;
    let requestNumber = 0;
    const refresh = () => {
      const currentRequest = ++requestNumber;
      getRecentClaimActivity()
        .then((result) => {
          if (!active || currentRequest !== requestNumber) return;
          setActivity(result);
          setActivityError('');
        })
        .catch((error: unknown) => {
          if (!active || currentRequest !== requestNumber) return;
          setActivity(null);
          setActivityError(error instanceof Error ? error.message : 'Unable to load claim updates.');
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [pathname, notificationsOpen]);

  const handleLogoutConfirm = () => {
    setLogoutModalOpen(false);
    void logout().catch(() => undefined).then(() => router.replace('/'));
  };

  const handleResendVerification = () => {
    if (!currentUser) return;
    setResendingVerification(true);
    setVerificationNotice('');
    resendVerification({ email: currentUser.email })
      .then(() => setVerificationNotice('Verification email sent. Check your inbox and spam folder.'))
      .catch((error: unknown) =>
        setVerificationNotice(
          error instanceof Error ? error.message : 'We could not resend the verification email. Please try again.',
        ),
      )
      .finally(() => setResendingVerification(false));
  };

  const handleMobileNavigationClick = (event: React.MouseEvent<HTMLElement>) => {
    if (
      window.matchMedia('(max-width: 700px)').matches &&
      event.target instanceof Element &&
      event.target.closest('a')
    ) {
      setMobileNavigationOpen(false);
      mobileNavigationToggleRef.current?.focus();
    }
  };

  return (
    <div className={styles.layout}>
      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <Link href="/customer/home" className={styles.logo}>
            <div className={styles.logoContainer}>
              <span className={styles.logoText}>Britam</span>
              <span className={styles.logoTagline}>With you every step of the way</span>
            </div>
          </Link>
          <button
            ref={mobileNavigationToggleRef}
            type="button"
            className={styles.mobileNavToggle}
            aria-label={mobileNavigationOpen ? 'Close navigation' : 'Open navigation'}
            aria-controls="customer-navigation"
            aria-expanded={mobileNavigationOpen}
            onClick={() => setMobileNavigationOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {mobileNavigationOpen ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
            </svg>
            <span>{mobileNavigationOpen ? 'Close' : 'Menu'}</span>
          </button>
        </div>

        <nav
          id="customer-navigation"
          className={`${styles.nav} ${mobileNavigationOpen ? styles.navOpen : ''}`}
          onClick={handleMobileNavigationClick}
        >
          {navGroups.map((group) => (
            <div className={styles.navGroup} key={group.label}>
              <p className={styles.groupLabel}>{group.label}</p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <Icon />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className={styles.sidebarFooter}>
          <button type="button" onClick={() => setLogoutModalOpen(true)} className={styles.navItem}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <main className={styles.main}>
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.searchBar}>
              <SearchIcon />
              <input
                type="text"
                placeholder="Search..."
                className={styles.searchInput}
              />
            </div>
          </div>
          <div className={styles.headerRight}>
            {pathname === '/customer/dashboard' && (
              <Link href="/customer/claims?newClaim=true" className={styles.newClaimButton}>
                <PlusIcon />
                <span>New Claim</span>
              </Link>
            )}
            <div className={styles.notifications}>
              <button
                ref={notificationButtonRef}
                type="button"
                className={styles.notificationButton}
                aria-label={activity?.length ? `Notifications: ${activity.length} recent claim updates` : 'Notifications'}
                aria-expanded={notificationsOpen}
                aria-controls="customer-notifications"
                onClick={() => setNotificationsOpen((open) => !open)}
              >
                <BellIcon />
                {activity != null && activity.length > 0 && <span className={styles.notificationBadge}>{activity.length}</span>}
              </button>
              {notificationsOpen && (
                <div className={styles.notificationPanel} id="customer-notifications">
                  <div className={styles.notificationHeader}>
                    <strong>Recent claim updates</strong>
                    <button type="button" className={styles.notificationClose} aria-label="Close notifications" onClick={() => { setNotificationsOpen(false); notificationButtonRef.current?.focus(); }}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <path d="M6 6l12 12M18 6 6 18" />
                      </svg>
                    </button>
                  </div>
                  {activityError ? <p role="alert">Unable to load notifications: {activityError}</p> : activity === null ? <p>Loading notifications...</p> : activity.length === 0 ? <p>No claim updates yet.</p> : (
                    <>
                      <p>Latest updates, not unread notifications.</p>
                      <ul>
                        {activity.map((item) => (
                          <li key={item.id}>{item.claimNumber} — {item.statusLabel} ({formatDate(item.occurredAt)})</li>
                        ))}
                      </ul>
                      <Link href="/customer/claims" onClick={() => setNotificationsOpen(false)}>View claims</Link>
                    </>
                  )}
                </div>
              )}
            </div>
            {currentUser && (
              <Link
                href="/customer/account"
                className={styles.headerUser}
                aria-label="Open account settings"
                title="Account settings"
              >
                <Avatar name={currentUser.fullName} size="sm" />
              </Link>
            )}
          </div>
        </header>
        {pathname !== '/customer/dashboard' && currentUser && !currentUser.emailVerified && (
          <div className={styles.verifyBanner} role="status">
            <span>
              Please verify your email address. We sent a link to <strong>{currentUser.email}</strong>.
            </span>
            <button
              type="button"
              className={styles.verifyButton}
              onClick={handleResendVerification}
              disabled={resendingVerification}
            >
              {resendingVerification ? 'Sending...' : 'Resend email'}
            </button>
          </div>
        )}
        {pathname !== '/customer/dashboard' && verificationNotice && <div className={styles.verifyNotice}>{verificationNotice}</div>}
        <div className={styles.content}>{children}</div>
      </main>

      <Dialog
        isOpen={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        title="Confirm Logout"
        size="sm"
        showCloseButton={false}
        closeOnOverlay={false}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
            <Button variant="danger" onClick={handleLogoutConfirm}>
              Yes
            </Button>
            <Button variant="primary" onClick={() => setLogoutModalOpen(false)}>
              No
            </Button>
          </div>
        }
      >
        <p>Are you sure you want to logout?</p>
      </Dialog>
    </div>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.35-4.35" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5" aria-hidden="true">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
