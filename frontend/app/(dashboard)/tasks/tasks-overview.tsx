'use client';

import { useState } from 'react';
import { EmptyState, PageHeader } from '@/lib/components/ui';
import type { Role } from '@/lib/types/auth';
import { KycReviewQueue } from './kyc-review-queue';
import { TaskQueue } from './task-queue';
import styles from './tasks.module.css';

export type QueueStatus = 'loading' | 'error' | 'empty' | 'has-tasks';

export function showEmptyQueue(kycStatus: QueueStatus, claimStatus: QueueStatus, canViewClaimTasks: boolean): boolean {
  return kycStatus === 'empty' && (!canViewClaimTasks || claimStatus === 'empty');
}

export function TasksOverview({ role }: { role: Role }) {
  const [kycStatus, setKycStatus] = useState<QueueStatus>('loading');
  const [claimStatus, setClaimStatus] = useState<QueueStatus>('loading');
  const canViewClaimTasks = role === 'OFFICER' || role === 'MANAGER' || role === 'ADMIN' || role === 'INSURER_ADMIN';
  const allEmpty = showEmptyQueue(kycStatus, claimStatus, canViewClaimTasks);

  return (
    <div className={styles.overview}>
      <div className={styles.overviewHeader}>
        <span className={styles.eyebrow}>Operations desk</span>
        <PageHeader title="Tasks" description="Review outstanding work and keep it moving." />
      </div>
      <div className={styles.queues}>
        <KycReviewQueue onStatusChange={setKycStatus} />
        {canViewClaimTasks && <TaskQueue role={role} onStatusChange={setClaimStatus} />}
        {allEmpty && <EmptyState className={styles.emptyState} title="No tasks in the queue" description="Review tasks will appear here when available." />}
      </div>
    </div>
  );
}
