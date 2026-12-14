'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Badge, EmptyState, PageHeader, PageLoader } from '@/lib/components/ui';
import { getPolicies } from '@/lib/services/policies';
import { formatCurrency, formatDate } from '@/lib/types/claim';
import { POLICY_STATUS_LABELS } from '@/lib/types/policy';
import type { PolicyResponse, PolicyStatus } from '@/lib/types';
import styles from './policies.module.css';

function statusVariant(status: string): 'success' | 'warning' | 'danger' | 'secondary' {
  if (status === 'ACTIVE') return 'success';
  if (status === 'EXPIRED') return 'warning';
  if (status === 'CANCELLED') return 'danger';
  return 'secondary';
}

function statusLabel(status: string) {
  return POLICY_STATUS_LABELS[status as PolicyStatus] || status;
}

export default function CustomerPoliciesPage() {
  const [policies, setPolicies] = useState<PolicyResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    let cancelled = false;
    getPolicies()
      .then((data) => { if (!cancelled) setPolicies(data); })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load policies'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(searchInput.trim());
  }

  if (loading) return <PageLoader message="Loading policies..." />;

  const normalizedQuery = query.toLowerCase();
  const filteredPolicies = policies.filter((policy) => {
    const vehicle = policy.vehicle;
    const searchable = [policy.policyNumber, policy.insurerName, policy.productCode.replace(/_/g, ' '),
      vehicle.registrationNumber, `${vehicle.make} ${vehicle.model} ${vehicle.year}`];
    return (!status || policy.status === status)
      && (!normalizedQuery || searchable.some((value) => value.toLowerCase().includes(normalizedQuery)));
  });
  const statuses = [...new Set([...Object.keys(POLICY_STATUS_LABELS), ...policies.map((policy) => policy.status)])];

  return (
    <div className={styles.page}>
      <PageHeader title="Policies" description="Your insurance policies and coverage" className={styles.pageHeader} />

      <div className={styles.toolbar}>
        <form className={styles.searchForm} onSubmit={handleSearch} role="search">
          <label className={styles.srOnly} htmlFor="policy-search">Search policies</label>
          <input id="policy-search" className={styles.searchInput} type="search" value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)} placeholder="Policy number, insurer, product or vehicle" />
          <button type="submit" className={styles.searchSubmit} aria-label="Search policies">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
            </svg>
          </button>
        </form>
        <div className={styles.statusFilter}>
          <label className={styles.srOnly} htmlFor="policy-status">Filter policies by status</label>
          <select id="policy-status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            {statuses.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
          </select>
        </div>
      </div>

      {error ? (
        <div className={styles.errorState} role="alert">{error}</div>
      ) : (
        <>
          {filteredPolicies.length === 0 ? (
            <EmptyState title={query || status ? 'No matching policies' : 'No policies found'}
              description={query || status ? 'Try changing your search or status filter.' : 'Your insurance policies will appear here once issued.'} />
          ) : (
            <>
              <div className={styles.listHeader} aria-hidden="true">
                <span>Policy</span><span>Vehicle</span><span>Annual premium</span><span>Validity</span><span>Status</span>
              </div>
              <div className={styles.list}>
                {filteredPolicies.map((policy) => (
                  <article className={styles.policyRow} key={policy.id}>
                    <div className={styles.cell}>
                      <span className={styles.cellLabel}>Policy</span>
                      <strong>{policy.policyNumber}</strong>
                      <span>{policy.insurerName}</span>
                      <span>{policy.productCode.replace(/_/g, ' ')}</span>
                    </div>
                    <div className={styles.cell}>
                      <span className={styles.cellLabel}>Vehicle</span>
                      <strong>{policy.vehicle.registrationNumber}</strong>
                      <span>{policy.vehicle.make} {policy.vehicle.model} ({policy.vehicle.year})</span>
                    </div>
                    <div className={styles.cell}>
                      <span className={styles.cellLabel}>Annual premium</span>
                      <strong>{formatCurrency(policy.premiumAmount)}</strong>
                    </div>
                    <div className={styles.cell}>
                      <span className={styles.cellLabel}>Validity</span>
                      <span>Valid <time dateTime={policy.startDate}>{formatDate(policy.startDate)}</time> → <time dateTime={policy.endDate}>{formatDate(policy.endDate)}</time></span>
                      {policy.isCurrentlyValid && <Badge variant="info" size="sm">Current</Badge>}
                    </div>
                    <div className={styles.cell}>
                      <span className={styles.cellLabel}>Status</span>
                      <Badge variant={statusVariant(policy.status)}>{statusLabel(policy.status)}</Badge>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
          <div className={styles.listFooter} aria-live="polite">Showing {filteredPolicies.length} of {policies.length} policies</div>
        </>
      )}
    </div>
  );
}
