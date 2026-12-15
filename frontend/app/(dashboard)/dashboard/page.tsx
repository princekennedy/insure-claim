'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  ProgressBar,
  EmptyState,
  Button,
  ChatbotCard,
  Alert,
} from '@/lib/components/ui';
import { finishDashboardLoading, startDashboardLoading } from '@/lib/components/ui/login-progress-bar';
import { getCurrentUser } from '@/lib/services/auth';
import { getClaimDashboardSummary, getClaims } from '@/lib/services/claims';
import type { ClaimDashboardSummary } from '@/lib/services/claims';
import { formatCurrency, formatDate } from '@/lib/types/claim';
import type { UserResponse, ClaimSummaryResponse } from '@/lib/types';
import { loadGarageReportJobs } from '../reports/garage/garage-report';
import { sumAgreedRepairAmounts } from '../reports/financial/financial-report';
import welcomeStyles from '@/lib/components/ui/dashboard-welcome.module.css';
import styles from './dashboard.module.css';

const MIN_LOADING_DURATION_MS = 600;
const ACCEPTED_CLAIM_STATUSES = [
  'APPROVED', 'GARAGE_ASSIGNED', 'IN_REPAIR', 'READY_FOR_PICKUP', 'SETTLED', 'CLOSED',
];

export default function DashboardPage() {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<ClaimDashboardSummary | null>(null);
  const [user, setUser] = useState<UserResponse | null>(null);
  const [recentClaims, setRecentClaims] = useState<ClaimSummaryResponse[]>([]);
  const [acceptedClaims, setAcceptedClaims] = useState(0);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    startDashboardLoading();

    async function fetchData() {
      const startedAt = Date.now();
      setLoading(true);
      setError('');
      try {
        const [summaryData, userData, claimsData, acceptedData] = await Promise.all([
          getClaimDashboardSummary(),
          getCurrentUser(),
          getClaims(0, 5),
          getClaims(0, 1, { status: ACCEPTED_CLAIM_STATUSES }),
        ]);
        if (!Number.isSafeInteger(acceptedData.totalElements) || acceptedData.totalElements < 0) {
          throw new Error('Invalid accepted claims total in dashboard response.');
        }
        if (summaryData.totalAgreedRepairAmount === undefined) {
          console.warn('Dashboard summary is missing the agreed repair total; calculating it from repair jobs.');
          summaryData.totalAgreedRepairAmount = sumAgreedRepairAmounts(await loadGarageReportJobs());
        }
        if (!Number.isFinite(summaryData.totalAgreedRepairAmount) || summaryData.totalAgreedRepairAmount < 0) {
          throw new Error('Invalid agreed repair total in dashboard summary.');
        }
        if (!active) return;
        setSummary(summaryData);
        setUser(userData);
        setRecentClaims(claimsData.content);
        setAcceptedClaims(acceptedData.totalElements);
      } catch (error) {
        console.error('Failed to load dashboard:', error);
        if (active) setError(error instanceof Error ? error.message : 'Unable to load dashboard.');
      } finally {
        const remainingLoadingTime = MIN_LOADING_DURATION_MS - (Date.now() - startedAt);
        if (remainingLoadingTime > 0) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, remainingLoadingTime));
        }
        if (active) {
          setLoading(false);
          finishDashboardLoading();
        }
      }
    }
    fetchData();

    return () => {
      active = false;
      finishDashboardLoading();
    };
  }, [attempt]);

  if (loading) {
    return null;
  }

  if (error || !summary) {
    return (
      <div className={styles.page}>
        <PageHeader title="Dashboard" />
        <Alert type="error">{error || 'Unable to load dashboard.'}</Alert>
        <Button type="button" variant="secondary" onClick={() => setAttempt((value) => value + 1)}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={welcomeStyles.welcome}>
        <PageHeader
          className={welcomeStyles.pageHeader}
          title={user ? `Welcome back, ${user.fullName.split(' ')[0]}` : 'Dashboard'}
          description="A clear view of claims and financial information."
        />
      </div>

      <div className={styles.statsGrid}>
        <StatCard
          title="Total Claims"
          value={summary.totalClaims}
          icon={ClaimsIcon}
          color="blue"
        />
        <StatCard
          title="Open Claims"
          value={summary.openClaims}
          icon={OpenIcon}
          color="amber"
        />
        <StatCard
          title="Accepted"
          value={acceptedClaims}
          icon={CheckIcon}
          color="green"
        />
        <StatCard
          title="Rejected"
          value={summary.rejectedClaims}
          icon={CloseIcon}
          color="red"
        />
      </div>

      <div className={styles.grid}>
        <Card>
          <CardHeader>
            <CardTitle>Financial Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <div className={styles.financialGrid}>
              <div className={styles.financialItem}>
                <span className={styles.financialLabel}>Total Agreed Repair Amount</span>
                <span className={styles.financialValue}>
                  {formatCurrency(summary.totalAgreedRepairAmount)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Claims</CardTitle>
          </CardHeader>
          <CardContent>
            {recentClaims.length === 0 ? (
              <EmptyState
                title="No recent claims submitted"
              />
            ) : (
              <>
                <div className={styles.claimsList}>
                  {recentClaims.map((claim) => (
                    <Link
                      key={claim.id}
                      href={`/claims/${claim.id}`}
                      className={styles.claimRow}
                    >
                      <div className={styles.claimInfo}>
                        <span className={styles.claimNumber}>{claim.claimNumber}</span>
                        <span className={styles.claimMeta}>
                          {claim.vehicleLabel}
                        </span>
                        <span className={styles.claimDate}>
                          {formatDate(claim.submittedAt)}
                        </span>
                      </div>
                      <div className={styles.claimStatus}>
                        <Badge
                          variant={
                            claim.status === 'SETTLED' || claim.status === 'CLOSED'
                              ? 'success'
                              : claim.status === 'REJECTED' || claim.status === 'WITHDRAWN'
                                ? 'danger'
                                : 'info'
                          }
                        >
                          {claim.statusLabel}
                        </Badge>
                        <div className={styles.progressSection}>
                          <ProgressBar
                            value={claim.progressPercent}
                            size="md"
                          />
                          <span className={styles.progressPercent}>{claim.progressPercent}%</span>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
                <Link href="/claims" className={styles.viewAllLink}>
                  View all claims →
                </Link>
              </>
            )}
          </CardContent>
        </Card>

        <ChatbotCard
          onOpenChat={() => console.log('Chat opened')}
        />
      </div>
    </div>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
  color,
}: {
  title: string;
  value: number;
  icon: React.ElementType;
  color: 'blue' | 'amber' | 'green' | 'red';
}) {
  return (
    <Card
      className={`${styles.statCard} ${styles[`statCard${color.charAt(0).toUpperCase() + color.slice(1)}`]}`}
    >
      <div className={styles.statIcon}>
        <Icon />
      </div>
      <div className={styles.statContent}>
        <span className={styles.statValue}>{value}</span>
        {value === 0 && (
          <span className={styles.statSecondary}>No activity yet</span>
        )}
        <span className={styles.statTitle}>{title}</span>
      </div>
    </Card>
  );
}

function ClaimsIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-10 h-10">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  );
}

function OpenIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-10 h-10">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-10 h-10">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-10 h-10">
      <circle cx="12" cy="12" r="10" />
      <line x1="15" y1="9" x2="9" y2="15" />
      <line x1="9" y1="9" x2="15" y2="15" />
    </svg>
  );
}