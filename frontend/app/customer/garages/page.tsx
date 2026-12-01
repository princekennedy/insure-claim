'use client';

import { useEffect, useState } from 'react';
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  EmptyState,
  Button,
} from '@/lib/components/ui';
import { getGarages } from '@/lib/services/garages';
import type { GarageResponse } from '@/lib/types';
import styles from './garages.module.css';

export default function CustomerGaragesPage() {
  const [garages, setGarages] = useState<GarageResponse[]>([]);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getGarages(0, 12, undefined, search || undefined)
      .then((response) => {
        if (!active) return;
        setGarages(response.content);
        setPage(0);
        setHasMore(!response.last);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load garages');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [search]);

  const loadMore = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await getGarages(page + 1, 12, undefined, search || undefined);
      setGarages((previous) => [...previous, ...response.content]);
      setPage(page + 1);
      setHasMore(!response.last);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load garages');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader title="Panel Garages" description="Find a garage for your repair work." />
      <form className={styles.searchRow} role="search" onSubmit={(event) => {
        event.preventDefault();
        const nextSearch = query.trim();
        if (nextSearch !== search) {
          setLoading(true);
          setGarages([]);
          setHasMore(false);
          setError('');
          setSearch(nextSearch);
        }
      }}>
        <label htmlFor="garage-search">Search garages</label>
        <div className={styles.searchControls}>
          <input
            id="garage-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by garage name or city"
          />
          <Button type="submit" disabled={loading}>Search</Button>
        </div>
      </form>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {loading && garages.length === 0 && <p role="status">Loading garages...</p>}
      {!loading && !error && garages.length === 0 && (
        <EmptyState title="No garages found" description="Try another search or check back later." />
      )}
      <div className={styles.grid}>
        {garages.map((garage) => (
          <Card key={garage.id} className={styles.garageCard}>
            <CardHeader>
              <CardTitle>{garage.name}</CardTitle>
              <p className={styles.city}>{garage.city}</p>
            </CardHeader>
            <CardContent>
              <p className={styles.details}>{garage.address}</p>
              <p className={styles.details}>{garage.contactPhone}</p>
              {garage.contactEmail && <p className={styles.details}>{garage.contactEmail}</p>}
              <div className={styles.foot}>
                {garage.isPanelGarage && <Badge variant="info" size="sm">Panel</Badge>}
                <Badge variant={garage.acceptingWork ? 'success' : 'secondary'} size="sm">
                  {garage.acceptingWork ? 'Accepting work' : 'Not accepting'}
                </Badge>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      {hasMore && (
        <div className={styles.loadMore}>
          <Button type="button" onClick={loadMore} loading={loading}>Load More</Button>
        </div>
      )}
    </div>
  );
}
