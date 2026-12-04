'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Alert, Button, PageHeader, PageLoader } from '@/lib/components/ui';
import { getPendingKycQueueSnapshot, startKycReview } from '@/lib/services/kyc';
import { assignTask, claimTask, getTasks } from '@/lib/services/tasks';
import { formatDateTime } from '@/lib/types/claim';
import type { Role } from '@/lib/types/auth';
import type { ClaimTask, TaskOfficer } from '@/lib/types/task';
import type { KycVerificationResponse } from '@/lib/types/kyc';
import { ClaimAssignmentDialog } from './task-queue';
import { AssignmentPicker } from './assignment-picker';
import { KycReviewDialog } from './kyc-review-queue';
import { filterUnifiedTasks, isKycReviewDestination, loadTaskSources, paginateTasks } from './unified-tasks';
import type { AssignmentFilter, TaskTypeFilter, UnifiedTask } from './unified-tasks';
import styles from './tasks.module.css';

const PAGE_SIZE = 10;

export type QueueStatus = 'loading' | 'error' | 'empty' | 'has-tasks';

export function showEmptyQueue(kycStatus: QueueStatus, claimStatus: QueueStatus, canViewClaimTasks: boolean): boolean {
  return kycStatus === 'empty' && (!canViewClaimTasks || claimStatus === 'empty');
}

function dateLabel(value: string): string {
  return Number.isNaN(new Date(value).getTime()) ? value : formatDateTime(value);
}

export function TasksOverview({ role, currentUser }: { role: Role; currentUser: TaskOfficer }) {
  const canViewClaimTasks = role === 'OFFICER' || role === 'MANAGER' || role === 'ADMIN' || role === 'INSURER_ADMIN';
  const [claims, setClaims] = useState<ClaimTask[]>([]);
  const [kyc, setKyc] = useState<KycVerificationResponse[]>([]);
  const [claimLoading, setClaimLoading] = useState(canViewClaimTasks);
  const [kycLoading, setKycLoading] = useState(true);
  const [claimError, setClaimError] = useState('');
  const [kycError, setKycError] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState<TaskTypeFilter>('all');
  const [status, setStatus] = useState('all');
  const [assignment, setAssignment] = useState<AssignmentFilter>('all');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<UnifiedTask | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [assignmentNotice, setAssignmentNotice] = useState('');
  const requestId = useRef(0);
  const queueSection = useRef<HTMLElement>(null);
  const focusAfterReview = useRef(false);

  const showKyc = useCallback(() => {
    setType('KYC');
    setSearch('');
    setStatus('all');
    setAssignment('all');
    setPage(0);
  }, []);

  const updateKycAssignment = useCallback((id: number, assigneeId: number, assigneeName: string) => {
    setKyc((current) => current.map((task) => task.id === id ? { ...task, assigneeId, assigneeName } : task));
  }, []);

  async function assignUnassigned(entry: UnifiedTask, user: TaskOfficer) {
    setAssignmentNotice('');
    if (entry.type === 'Claim') {
      const updated = user.id === currentUser.id
        ? await claimTask(entry.task.id)
        : await assignTask(entry.task.id, user.id, true);
      setClaims((current) => current.map((task) => task.id === updated.id ? updated : task));
      setAnnouncement(`${entry.task.claimNumber} assigned to ${updated.assigneeName}.`);
    } else {
      const result = await startKycReview(entry.task.id);
      updateKycAssignment(entry.task.id, result.assigneeId, result.assigneeName);
      const text = result.canReview
        ? `KYC #${entry.task.id} assigned to ${result.assigneeName}.`
        : `KYC #${entry.task.id} was already assigned to ${result.assigneeName}; it was not reassigned.`;
      setAnnouncement(text);
      if (!result.canReview) setAssignmentNotice(text);
    }
  }

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setClaimLoading(canViewClaimTasks);
    setKycLoading(true);
    setClaims([]);
    setKyc([]);
    setClaimError('');
    setKycError('');
    await loadTaskSources(canViewClaimTasks, getTasks, getPendingKycQueueSnapshot, (result) => {
      if (id !== requestId.current) return;
      if (result.source === 'Claim') {
        setClaims(result.tasks);
        setClaimError(result.error);
        setClaimLoading(false);
      } else {
        setKyc(result.tasks);
        setKycError(result.error);
        setKycLoading(false);
      }
    });
  }, [canViewClaimTasks]);

  useEffect(() => {
    let active = true;
    const requests = requestId;
    void Promise.resolve().then(() => { if (active) void load(); });
    return () => { active = false; requests.current++; };
  }, [load]);

  useEffect(() => {
    let active = true;
    if (isKycReviewDestination(window.location.hash)) {
      void Promise.resolve().then(() => { if (active) showKyc(); });
    }
    return () => { active = false; };
  }, [showKyc]);

  useEffect(() => {
    const refresh = () => {
      if (selected) return;
      showKyc();
      void load();
    };
    window.addEventListener('kyc-review-requested', refresh);
    return () => window.removeEventListener('kyc-review-requested', refresh);
  }, [load, selected, showKyc]);

  useEffect(() => {
    if (!selected && focusAfterReview.current) {
      focusAfterReview.current = false;
      queueSection.current?.focus();
    }
  }, [selected]);

  const rows: UnifiedTask[] = [
    ...claims.map((task): UnifiedTask => ({ type: 'Claim', task })),
    ...kyc.map((task): UnifiedTask => ({ type: 'KYC', task })),
  ];
  const statuses = Array.from(new Map(rows.map((entry) => {
    const code = entry.type === 'Claim' ? entry.task.claimStatus : entry.task.status;
    const label = entry.type === 'KYC' ? entry.task.statusLabel || code.replace(/_/g, ' ') : code.replace(/_/g, ' ');
    return [`${entry.type}:${code}`, `${entry.type}: ${label}`];
  }))).sort((a, b) => a[1].localeCompare(b[1]));
  const filtered = filterUnifiedTasks(rows, search, type, status, assignment);
  const { pageCount, currentPage, visible } = paginateTasks(filtered, page, PAGE_SIZE);
  const loading = claimLoading || kycLoading;
  const awaitingFirstSource = kycLoading && (claimLoading || !canViewClaimTasks);
  const incomplete = loading || !!claimError || !!kycError;

  return (
    <div className={styles.overview}>
      <div className={styles.overviewHeader}><PageHeader title="Task Management" description="Manage and track your outstanding review tasks." /></div>
      <div className={styles.queues}>
        <p className={styles.srOnly} role="status">{announcement}</p>
        {claimError && <Alert type="error">Claim tasks unavailable: {claimError} Results exclude claim tasks. Use Refresh to retry.</Alert>}
        {kycError && <Alert type="error">Unable to load KYC tasks ({kycError}).</Alert>}
        {assignmentNotice && <Alert type="info" onDismiss={() => setAssignmentNotice('')}>{assignmentNotice}</Alert>}
        <section ref={queueSection} tabIndex={-1} className={styles.queue} id="kyc-review" aria-label="Review queue" aria-busy={loading}>
          <div className={styles.queueHeader}>
            <Button type="button" variant="secondary" size="sm" loading={loading} disabled={!!selected} onClick={() => void load()}>Refresh</Button>
          </div>
          {awaitingFirstSource ? <PageLoader message="Loading tasks..." /> : (
            <>
              <div className={styles.filters}>
                <label>Type<select value={type} onChange={(event) => { setType(event.target.value as TaskTypeFilter); setPage(0); }}><option value="all">All types</option>{canViewClaimTasks && <option value="Claim">Claim</option>}<option value="KYC">KYC</option></select></label>
                <label>Status<select value={status} onChange={(event) => { setStatus(event.target.value); setPage(0); }}><option value="all">All statuses</option>{status !== 'all' && !statuses.some(([value]) => value === status) && <option value={status}>{status.replace(/_/g, ' ')} (no current tasks)</option>}{statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                {canViewClaimTasks && <label>Claim assignment<select value={assignment} onChange={(event) => { setAssignment(event.target.value as AssignmentFilter); setPage(0); }}><option value="all">All tasks</option><option value="assigned">Assigned claims only</option><option value="unassigned">Unassigned claims only</option></select></label>}
              </div>
              <div className={styles.searchBar}><label className={styles.srOnly} htmlFor="task-search">Search all tasks</label><input id="task-search" type="search" placeholder="Search task numbers, customers, documents or officers..." value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></div>
              <div className={styles.tableScroll}>
                <table className={styles.table}>
                  <thead><tr><th scope="col">Task number</th><th scope="col">Title</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Assigned to</th><th scope="col"><span className={styles.srOnly}>Actions</span></th></tr></thead>
                  <tbody>
                    {visible.map((entry) => entry.type === 'Claim' ? (
                      <tr key={`claim-${entry.task.id}`}>
                        <td><Link className={styles.rowLink} href={`/claims/${entry.task.claimId}?reviewTask=${entry.task.id}`}>{entry.task.claimNumber}</Link></td>
                        <td><Link className={styles.rowLink} href={`/claims/${entry.task.claimId}?reviewTask=${entry.task.id}`}>Review claim: {entry.task.customerName}</Link><span className={styles.rowMeta}>{entry.task.vehicleRegistration} · Submitted {dateLabel(entry.task.submittedAt)}</span></td>
                        <td data-label="Type">Claim</td><td data-label="Status"><span className={styles.status}>{entry.task.claimStatus.replace(/_/g, ' ')}</span></td>
                        <td data-label="Assigned to">{entry.task.assigneeId == null ? <AssignmentPicker label={entry.task.claimNumber} currentUser={currentUser} includeOfficers={role === 'MANAGER'} onAssign={(user) => assignUnassigned(entry, user)} /> : entry.task.assigneeName || `Officer #${entry.task.assigneeId}`}</td>
                        <td><Button type="button" variant="secondary" size="sm" className={styles.rowAction} aria-haspopup="dialog" aria-label={`Manage assignment for ${entry.task.claimNumber}`} onClick={() => setSelected(entry)}>Assignment</Button></td>
                      </tr>
                    ) : (
                      <tr key={`kyc-${entry.task.id}`}>
                        <td><button type="button" className={styles.rowButton} aria-haspopup="dialog" onClick={() => setSelected(entry)}>KYC #{entry.task.id}</button></td>
                        <td><button type="button" className={styles.rowButton} aria-haspopup="dialog" onClick={() => setSelected(entry)}>Review identity: {entry.task.customerName}</button><span className={styles.rowMeta}>{entry.task.documentLabel} · Submitted {dateLabel(entry.task.updatedAt)}</span></td>
                        <td data-label="Type">KYC</td><td data-label="Status"><span className={styles.status}>{entry.task.statusLabel || entry.task.status.replace(/_/g, ' ')}</span></td>
                        <td data-label="Assigned to">{entry.task.assigneeId == null ? role === 'AGENT' ? 'Unassigned' : <AssignmentPicker label={`KYC-${entry.task.id}`} currentUser={currentUser} includeOfficers={false} onAssign={(user) => assignUnassigned(entry, user)} /> : entry.task.assigneeName || `Reviewer #${entry.task.assigneeId}`}</td>
                        <td><Button type="button" variant="secondary" size="sm" className={styles.rowAction} aria-haspopup="dialog" aria-label={`Review KYC ${entry.task.id}`} onClick={() => setSelected(entry)}>Review</Button></td>
                      </tr>
                    ))}
                    {visible.length === 0 && <tr><td className={styles.noResults} colSpan={6}>{loading ? 'No matching tasks from loaded sources. Other tasks are still loading.' : incomplete ? 'No matching tasks from available sources. Some tasks could not be loaded.' : rows.length ? 'No tasks match these filters.' : 'No tasks in the queue.'}</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className={styles.tableFooter}>{loading ? 'Loaded sources only; other tasks are still loading · ' : incomplete ? 'Available sources only · ' : ''}Showing {filtered.length ? currentPage * PAGE_SIZE + 1 : 0}–{Math.min((currentPage + 1) * PAGE_SIZE, filtered.length)} of {filtered.length} matching tasks</div>
              {pageCount > 1 && <div className={styles.pagination}><Button type="button" variant="secondary" size="sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button><span>Page {currentPage + 1} of {pageCount}</span><Button type="button" variant="secondary" size="sm" disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)}>Next</Button></div>}
            </>
          )}
        </section>
      </div>
      {selected?.type === 'Claim' && canViewClaimTasks && <ClaimAssignmentDialog role={role} task={selected.task} onClose={() => setSelected(null)} onUpdated={(task, message) => { setClaims((current) => current.map((item) => item.id === task.id ? task : item)); setSelected({ type: 'Claim', task }); setAnnouncement(message); }} />}
      {selected?.type === 'KYC' && <KycReviewDialog task={selected.task} canStartReview={role !== 'AGENT'} onAssignment={updateKycAssignment} onClose={() => setSelected(null)} onUpdated={(message) => { focusAfterReview.current = true; setSelected(null); setAnnouncement(message); void load(); }} />}
    </div>
  );
}
