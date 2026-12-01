'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  EmptyState,
  Button,
  Dialog,
} from '@/lib/components/ui';
import { createGarage, getGarages } from '@/lib/services/garages';
import type { GarageResponse, GaragePerformanceStatus } from '@/lib/types';
import styles from './garages.module.css';

function statusVariant(status: GaragePerformanceStatus): 'success' | 'warning' | 'danger' | 'secondary' {
  if (status === 'GOOD') return 'success';
  if (status === 'WATCH') return 'warning';
  if (status === 'UNDERPERFORMING' || status === 'SUSPENDED') return 'danger';
  return 'secondary';
}

export default function GaragesPage() {
  const [garages, setGarages] = useState<GarageResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadGarages = useCallback(async (pageNum = 0, city?: string) => {
    setLoading(true);
    setError('');
    try {
      const response = await getGarages(pageNum, 12, city, query || undefined);
      setGarages((prev) =>
        pageNum === 0 ? response.content : [...prev, ...response.content],
      );
      setPage(pageNum);
      setHasMore(!response.last);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load garages');
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    getGarages(0, 12)
      .then((response) => {
        setGarages(response.content);
        setHasMore(!response.last);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load garages'))
      .finally(() => setLoading(false));
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadGarages(0);
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const field = (name: string) => String(data.get(name) ?? '').trim();
    if (!field('name') || !field('address') || !field('city') || !field('contactPhone')) {
      setFormError('Please complete all required fields.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await createGarage({
        name: field('name'),
        address: field('address'),
        city: field('city'),
        contactPhone: field('contactPhone'),
        contactEmail: field('contactEmail') || undefined,
      });
      setAdding(false);
      setQuery('');
      setLoading(true);
      try {
        const response = await getGarages(0, 12);
        setGarages(response.content);
        setPage(0);
        setHasMore(!response.last);
        setError('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to refresh garages');
      } finally {
        setLoading(false);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to add garage');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="Panel Garages"
        description="Find a garage for your repair work"
        actions={<Button type="button" onClick={() => { setFormError(''); setAdding(true); }}>Add Garage</Button>}
      />

      <Dialog
        isOpen={adding}
        onClose={() => { if (!saving) setAdding(false); }}
        title="Add Garage"
        closeOnOverlay={!saving}
        showCloseButton={!saving}
      >
        <form className={styles.form} onSubmit={handleCreate}>
          <label>Name <input name="name" required maxLength={160} /></label>
          <label>Address <input name="address" required maxLength={255} /></label>
          <label>City <input name="city" required maxLength={80} /></label>
          <label>Phone <input name="contactPhone" type="tel" required maxLength={32} /></label>
          <label>Email (optional) <input name="contactEmail" type="email" maxLength={255} /></label>
          {formError && <p className={styles.error} role="alert">{formError}</p>}
          <div className={styles.formActions}>
            <Button type="button" variant="secondary" disabled={saving} onClick={() => setAdding(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Add Garage</Button>
          </div>
        </form>
      </Dialog>

      <form onSubmit={handleSearch} className={styles.searchRow}>
        <input
          className={styles.searchInput}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or city..."
        />
        <Button type="submit">Search</Button>
      </form>

      {error && <p className={styles.error}>{error}</p>}

      {!loading && garages.length === 0 ? (
        <EmptyState
          title="No garages available"
          description="No panel garages match your search."
        />
      ) : (
        <>
          <div className={styles.grid}>
            {garages.map((garage) => (
              <Link key={garage.id} href={`/garages/${garage.id}`} className={styles.garageLink}>
                <Card className={styles.garageCard}>
                  <CardHeader className={styles.garageHeader}>
                    <div>
                      <CardTitle>{garage.name}</CardTitle>
                      <p className={styles.city}>{garage.city}</p>
                    </div>
                    <Badge variant={statusVariant(garage.performanceStatus)}>
                      {garage.performanceLabel}
                    </Badge>
                  </CardHeader>
                  <CardContent>
                    <p className={styles.address}>{garage.address}</p>
                    <p className={styles.phone}>{garage.contactPhone}</p>
                    <div className={styles.stats}>
                      <div className={styles.stat}>
                        <span className={styles.statValue}>
                          {garage.ratingCount > 0 ? garage.ratingAverage.toFixed(1) : '—'}
                        </span>
                        <span className={styles.statLabel}>Rating</span>
                      </div>
                      <div className={styles.stat}>
                        <span className={styles.statValue}>{garage.jobsCompleted}</span>
                        <span className={styles.statLabel}>Jobs</span>
                      </div>
                      <div className={styles.stat}>
                        <span className={styles.statValue}>{garage.complaintCount}</span>
                        <span className={styles.statLabel}>Complaints</span>
                      </div>
                    </div>
                    <div className={styles.foot}>
                      {garage.isPanelGarage && (
                        <Badge variant="info" size="sm">Panel</Badge>
                      )}
                      <Badge variant={garage.acceptingWork ? 'success' : 'secondary'} size="sm">
                        {garage.acceptingWork ? 'Accepting work' : 'Not accepting'}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>

          {hasMore && (
            <div className={styles.loadMore}>
              <Button onClick={() => loadGarages(page + 1)} loading={loading}>
                Load More
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}