'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { Alert, PageHeader, Badge, ProgressBar, EmptyState, Button } from '@/lib/components/ui';
import { getClaims } from '@/lib/services/claims';
import { CLAIM_STATUS_LABELS, formatCurrency, formatDateTime } from '@/lib/types/claim';
import type { ClaimSummaryResponse, ClaimStatus } from '@/lib/types/claim';
import styles from './claims.module.css';

type Filters = { query: string; status: string; from: string; to: string };
type Results = { claims: ClaimSummaryResponse[]; page: number; hasMore: boolean; total: number; filters: Filters };
type ClaimRequest = { page: number; filters: Filters };
const EMPTY_FILTERS: Filters = { query: '', status: '', from: '', to: '' };
const sameFilters = (a: Filters, b: Filters) =>
  a.query === b.query && a.status === b.status && a.from === b.from && a.to === b.to;

function getStatusVariant(status: ClaimStatus): 'success' | 'danger' | 'info' {
  if (status === 'SETTLED' || status === 'CLOSED') return 'success';
  if (status === 'REJECTED' || status === 'WITHDRAWN') return 'danger';
  return 'info';
}

export default function ClaimsPage() {
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS);
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dateError, setDateError] = useState('');
  const [failedRequest, setFailedRequest] = useState<ClaimRequest | null>(null);
  const requestId = useRef(0);
  const busy = useRef(false);

  const loadClaims = useCallback(async (request: ClaimRequest) => {
    const id = ++requestId.current;
    busy.current = true;
    setLoading(true);
    setError('');
    setFailedRequest(null);
    try {
      const response = await getClaims(request.page, 20, request.filters);
      if (id !== requestId.current) return;
      setResults((prev) => {
        const existing = new Set(prev?.claims.map((claim) => claim.id) ?? []);
        const claims = request.page === 0 || !prev || !sameFilters(prev.filters, request.filters)
          ? response.content
          : [...prev.claims, ...response.content.filter((claim) => !existing.has(claim.id))];
        return { claims, page: request.page, hasMore: !response.last, total: response.totalElements, filters: request.filters };
      });
    } catch (error) {
      if (id !== requestId.current) return;
      setError(error instanceof Error ? error.message : 'Unable to load customer claims.');
      setFailedRequest(request);
    } finally {
      if (id === requestId.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const requestCounter = requestId;
    const initialId = requestCounter.current;
    let active = true;
    void Promise.resolve().then(() => {
      if (active && requestCounter.current === initialId) {
        void loadClaims({ page: 0, filters: EMPTY_FILTERS });
      }
    });
    return () => {
      active = false;
      requestCounter.current++;
      busy.current = false;
    };
  }, [loadClaims]);

  const loadMore = () => {
    if (busy.current || !results || !sameFilters(results.filters, applied) || error) return;
    void loadClaims({ page: results.page + 1, filters: applied });
  };

  const retryLoading = () => {
    if (!busy.current && failedRequest) void loadClaims(failedRequest);
  };

  const refreshClaims = () => {
    if (!busy.current) void loadClaims({ page: 0, filters: applied });
  };

  const applyFilters = (filters: Filters) => {
    if (sameFilters(filters, applied)) return;
    setApplied(filters);
    void loadClaims({ page: 0, filters });
  };

  const submitFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setDateError('Incident date from must be on or before incident date to.');
      return;
    }
    setDateError('');
    const filters = { ...draft, query: draft.query.trim() };
    setDraft(filters);
    applyFilters(filters);
  };

  const resetFilters = () => {
    setDraft(EMPTY_FILTERS);
    setDateError('');
    applyFilters(EMPTY_FILTERS);
  };

  const currentResults = results && sameFilters(results.filters, applied);
  const hasFilters = Object.values(applied).some(Boolean);

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <PageHeader title="Claims" description="Find, review and manage customer claims." />
      </div>

      <section className={styles.queue} aria-label="Claims worklist" aria-busy={loading}>
        <div className={styles.queueHeader}>
          <Button type="button" variant="secondary" size="sm" loading={loading} onClick={refreshClaims}>Refresh</Button>
        </div>
        <form onSubmit={submitFilters} noValidate>
          <div className={styles.filterGrid}>
            <div className={styles.field}>
              <label htmlFor="claim-status">Status</label>
              <select id="claim-status" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
                <option value="">All statuses</option>
                {Object.entries(CLAIM_STATUS_LABELS).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="incident-from">Incident date from</label>
              <input id="incident-from" type="date" value={draft.from} aria-invalid={!!dateError} aria-describedby={dateError ? 'date-error' : 'date-hint'} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
            </div>
            <div className={styles.field}>
              <label htmlFor="incident-to">Incident date to</label>
              <input id="incident-to" type="date" value={draft.to} aria-invalid={!!dateError} aria-describedby={dateError ? 'date-error' : 'date-hint'} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
            </div>
          </div>
          <div className={styles.searchBar}>
            <label className={styles.srOnly} htmlFor="claim-query">Search claims</label>
            <input id="claim-query" type="search" value={draft.query} onChange={(event) => setDraft({ ...draft, query: event.target.value })} placeholder="Claim number, registration or description" aria-describedby="search-hint" />
            <span id="search-hint" className={styles.hint}>Search by claim number, vehicle registration or description.</span>
          </div>
          <div className={styles.filterFooter}>
            <div>
              <p id="date-hint" className={styles.hint}>Incident date range includes both dates.</p>
              {dateError && <p id="date-error" className={styles.validationError} role="alert">{dateError}</p>}
            </div>
            <div className={styles.actions}>
              <Button type="button" variant="secondary" onClick={resetFilters}>Reset</Button>
              <Button type="submit">Apply filters</Button>
            </div>
          </div>
        </form>
        {error && (
        <Alert type="error">
          <div className={styles.alertContent}>
            <p>{error}</p>
            <Button type="button" variant="secondary" size="sm" onClick={retryLoading}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {results && !currentResults && (
        <p className={styles.previousNotice}>Showing previous results while {loading ? 'the new search loads' : 'the new search is unavailable'}.</p>
      )}
      {!results && loading && <p className={styles.loadingState} role="status">Loading claims…</p>}
      {currentResults && results.claims.length === 0 && !loading && !error ? (
        <EmptyState
          title={hasFilters ? 'No matching claims' : 'No customer claims yet'}
          description={hasFilters ? 'Try adjusting your search or resetting the filters.' : 'Claims submitted by customers will appear here.'}
        />
      ) : results && results.claims.length > 0 ? (
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead>
              <tr><th scope="col">Claim number</th><th scope="col">Vehicle &amp; incident</th><th scope="col">Status</th><th scope="col">Garage</th><th scope="col">Amounts</th><th scope="col">Progress</th></tr>
            </thead>
            <tbody>
              {results.claims.map((claim) => (
                <tr key={claim.id}>
                  <td><Link href={`/claims/${claim.id}`} className={styles.rowLink}>{claim.claimNumber}</Link><span className={styles.rowMeta}>Submitted {formatDateTime(claim.submittedAt)}</span></td>
                  <td data-label="Vehicle & incident">{claim.vehicleRegistration}<span className={`${styles.rowMeta} ${styles.claimType}`}>{claim.incidentType.length > 0 ? claim.incidentType.replace(/_/g, ' ').toLowerCase() : 'Claim'}</span></td>
                  <td data-label="Status"><Badge variant={getStatusVariant(claim.status)}>{claim.statusLabel}</Badge></td>
                  <td data-label="Garage">{claim.garageName || 'Not assigned'}</td>
                  <td data-label="Amounts">
                    {claim.estimatedAmount != null && <span className={styles.amount}>Estimated: {formatCurrency(claim.estimatedAmount)}</span>}
                    {claim.approvedAmount != null && <span className={styles.amount}>Approved: {formatCurrency(claim.approvedAmount)}</span>}
                    {claim.estimatedAmount == null && claim.approvedAmount == null && '—'}
                  </td>
                  <td data-label="Progress"><div className={styles.progress}><ProgressBar value={claim.progressPercent} size="sm" showPercentage /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className={styles.tableFooter} aria-live="polite">
        <span>{currentResults ? `${results.total} matching ${results.total === 1 ? 'claim' : 'claims'} · ${results.claims.length} shown` : loading ? 'Searching claims…' : 'Results unavailable'}</span>
        {loading && currentResults && <span className={styles.loadingText} role="status"> · Loading…</span>}
      </div>
      {currentResults && results.hasMore && results.claims.length > 0 && !error && (
        <div className={styles.loadMore}>
          <Button type="button" variant="secondary" size="sm" onClick={loadMore} loading={loading}>
            Load More
          </Button>
        </div>
      )}
      </section>
    </div>
  );
}