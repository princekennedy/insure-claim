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
  Alert,
} from '@/lib/components/ui';
import { createGarage, getGarageCities, getGarages, removeGarage } from '@/lib/services/garages';
import type { GarageCity, GarageResponse, GaragePerformanceStatus, GarageRegion } from '@/lib/types';
import styles from './garages.module.css';
import managementStyles from '../management.module.css';
import customerStyles from '../customers/customers.module.css';
import inputStyles from '@/lib/components/ui/input.module.css';

function statusVariant(status: GaragePerformanceStatus): 'success' | 'warning' | 'danger' | 'secondary' {
  if (status === 'GOOD') return 'success';
  if (status === 'WATCH') return 'warning';
  if (status === 'UNDERPERFORMING' || status === 'SUSPENDED') return 'danger';
  return 'secondary';
}

const regionLabels: Record<GarageRegion, string> = {
  NORTH: 'North',
  CENTRAL: 'Central',
  SOUTHERN: 'Southern',
};

export default function GaragesPage() {
  const [garages, setGarages] = useState<GarageResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [cities, setCities] = useState<GarageCity[]>([]);
  const [cityLoading, setCityLoading] = useState(false);
  const [selectedCity, setSelectedCity] = useState('');
  const [garageToRemove, setGarageToRemove] = useState<GarageResponse | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const selectedLocation = cities.find((city) => city.name === selectedCity);

  const loadGarages = useCallback(async (pageNum = 0, search = activeQuery) => {
    setLoading(true);
    setError('');
    try {
      const response = await getGarages(pageNum, 12, undefined, search || undefined);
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
  }, [activeQuery]);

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
    setActiveQuery(query);
    loadGarages(0, query);
  };

  const openCreate = async () => {
    setFormError('');
    setSelectedCity('');
    setCities([]);
    setAdding(true);
    setCityLoading(true);
    try {
      const availableCities = await getGarageCities();
      if (availableCities.length === 0) throw new Error('No garage cities are available.');
      setCities(availableCities);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to load garage cities');
    } finally {
      setCityLoading(false);
    }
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
      setActiveQuery('');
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

  const handleRemove = async () => {
    if (!garageToRemove) return;
    setRemoving(true);
    setRemoveError('');
    try {
      await removeGarage(garageToRemove.id);
      setGarages((previous) => previous.filter((garage) => garage.id !== garageToRemove.id));
      setGarageToRemove(null);
      await loadGarages(0);
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : 'Failed to remove garage');
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="Panel Garages"
        description="Find a garage for your repair work"
        actions={<Button type="button" onClick={openCreate}>Add Garage</Button>}
      />

      <Dialog
        isOpen={adding}
        onClose={() => { if (!saving) setAdding(false); }}
        title="Add Garage"
        size="lg"
        closeOnOverlay={!saving}
        showCloseButton={!saving}
        footer={
          <>
            <Button type="button" variant="secondary" disabled={saving} onClick={() => setAdding(false)}>Cancel</Button>
            <Button type="submit" form="create-garage-form" loading={saving} disabled={cityLoading || cities.length === 0}>Create</Button>
          </>
        }
      >
        <form id="create-garage-form" className={`${managementStyles.dialogForm} ${customerStyles.customerForm}`} onSubmit={handleCreate}>
          <p className={customerStyles.customerIntro}>Enter the garage&apos;s location and contact details.</p>
          {formError && <Alert type="error">{formError}</Alert>}
          <div className={customerStyles.customerGrid}>
            <div className={inputStyles.wrapper}>
              <label className={inputStyles.label} htmlFor="garage-name">Name <span className={inputStyles.asterisk}>*</span></label>
              <input className={inputStyles.input} id="garage-name" name="name" required maxLength={160} />
            </div>
            <div className={inputStyles.wrapper}>
              <label className={inputStyles.label} htmlFor="garage-address">Address <span className={inputStyles.asterisk}>*</span></label>
              <input className={inputStyles.input} id="garage-address" name="address" required maxLength={255} />
            </div>
            <div className={inputStyles.wrapper}>
              <label className={inputStyles.label} htmlFor="garage-city">City <span className={inputStyles.asterisk}>*</span></label>
              <select className={inputStyles.input} id="garage-city" name="city" required value={selectedCity} onChange={(e) => setSelectedCity(e.target.value)} disabled={cityLoading || cities.length === 0}>
                <option value="">{cityLoading ? 'Loading cities...' : 'Select a city'}</option>
                {cities.map((city) => <option key={city.name} value={city.name}>{city.name}</option>)}
              </select>
            </div>
            <div className={inputStyles.wrapper}>
              <label className={inputStyles.label} htmlFor="garage-region">Region</label>
              <input className={inputStyles.input} id="garage-region" value={selectedLocation ? regionLabels[selectedLocation.region] : ''} placeholder="Set by city" readOnly />
              <p className={inputStyles.hint}>Automatically assigned from the city.</p>
            </div>
            <div className={inputStyles.wrapper}>
              <label className={inputStyles.label} htmlFor="garage-phone">Phone <span className={inputStyles.asterisk}>*</span></label>
              <input className={inputStyles.input} id="garage-phone" name="contactPhone" type="tel" required maxLength={32} />
            </div>
            <div className={inputStyles.wrapper}>
              <label className={inputStyles.label} htmlFor="garage-email">Email (optional)</label>
              <input className={inputStyles.input} id="garage-email" name="contactEmail" type="email" maxLength={255} />
            </div>
          </div>
        </form>
      </Dialog>

      <Dialog
        isOpen={garageToRemove !== null}
        onClose={() => { if (!removing) setGarageToRemove(null); }}
        title="Remove Garage"
        size="sm"
        closeOnOverlay={false}
        showCloseButton={false}
        footer={
          <div className={styles.confirmActions}>
            <Button type="button" variant="danger" loading={removing} onClick={handleRemove}>Yes</Button>
            <Button type="button" variant="primary" disabled={removing} onClick={() => setGarageToRemove(null)}>No</Button>
          </div>
        }
      >
        <p>Are you sure you want to remove {garageToRemove?.name} from the garage directory?</p>
        <p>Existing repairs and feedback will be retained, but the garage cannot be assigned new work.</p>
        {removeError && <p className={styles.error} role="alert">{removeError}</p>}
      </Dialog>

      <form onSubmit={handleSearch} className={styles.searchRow}>
        <input
          className={styles.searchInput}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or city..."
        />
        <Button type="submit" disabled={loading || removing}>Search</Button>
      </form>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {!loading && !error && garages.length === 0 ? (
        <EmptyState
          title="No garages available"
          description="No panel garages match your search."
        />
      ) : (
        <>
          <div className={styles.grid}>
            {garages.map((garage) => (
              <div key={garage.id} className={styles.garageWrapper}>
              <Link href={`/garages/${garage.id}`} className={styles.garageLink}>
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
              <button
                type="button"
                className={styles.removeButton}
                aria-label={`Remove ${garage.name}`}
                disabled={loading || removing}
                onClick={() => { setRemoveError(''); setGarageToRemove(garage); }}
              >
                <span aria-hidden="true">&times;</span>
              </button>
              </div>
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