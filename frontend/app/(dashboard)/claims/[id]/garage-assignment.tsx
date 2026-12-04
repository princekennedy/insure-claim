'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, Input, Select } from '@/lib/components/ui';
import { assignGarage, getGarages } from '@/lib/services/garages';
import type { GarageResponse } from '@/lib/types/garage';
import styles from './claim-detail.module.css';

export function GarageAssignment({ claimId, hasPhoto, onAssigned }: {
  claimId: number;
  hasPhoto: boolean;
  onAssigned: () => Promise<void>;
}) {
  const [garages, setGarages] = useState<GarageResponse[]>([]);
  const [page, setPage] = useState(0);
  const [last, setLast] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [garageId, setGarageId] = useState('');
  const [quote, setQuote] = useState('');
  const [quotationFile, setQuotationFile] = useState<File | null>(null);
  const [approved, setApproved] = useState('');
  const [saving, setSaving] = useState(false);
  const [assigned, setAssigned] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getGarages(page, 100)
      .then((result) => {
        if (!active) return;
        setGarages((previous) => page === 0 ? result.content : [...previous, ...result.content]);
        setLast(result.last);
        setLoadError('');
      })
      .catch((err: unknown) => {
        if (active) setLoadError(err instanceof Error ? err.message : 'Failed to load garages');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, attempt]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!quotationFile) {
      setError('Upload the selected garage quotation before assigning a garage.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await assignGarage(claimId, {
        garageId: Number(garageId),
        quotedAmount: Number(quote),
        approvedAmount: Number(approved),
        warrantyDays: 90,
      }, quotationFile);
      setAssigned(true);
      try {
        await onAssigned();
      } catch {
        setError('Garage assigned, but the claim could not be refreshed. Reload the page to see the assignment.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign garage');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle>Inspection and garage quotation</CardTitle></CardHeader>
      <CardContent>
        <div className={styles.assignmentForm}>
          <p>Use customer photos or upload vehicle photos after an in-person inspection. Request quotations outside the system, then record and upload the selected quotation before assigning a garage.</p>
          {!hasPhoto && <Alert type="info">Upload at least one vehicle photo as a Damage Photo before assigning a garage.</Alert>}
          {error && <Alert type="error">{error}</Alert>}
          {loadError && <Alert type="error">Unable to load garages: {loadError}</Alert>}
          {loadError && (
            <Button type="button" variant="secondary" size="sm" onClick={() => { setLoading(true); setAttempt((value) => value + 1); }}>Retry loading garages</Button>
          )}
          <form className={styles.assignmentForm} onSubmit={submit}>
            <Select
              label="Garage"
              placeholder={loading ? 'Loading garages...' : 'Select garage'}
              options={garages.filter((garage) => garage.acceptingWork).map((garage) => ({
                value: String(garage.id), label: `${garage.name} — ${garage.city}`,
              }))}
              value={garageId}
              onChange={(event) => setGarageId(event.target.value)}
              disabled={loading || saving || assigned}
              required
            />
            {!last && <Button type="button" variant="secondary" size="sm" loading={loading} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Load more garages</Button>}
            <Input label="Selected quotation" type="number" min="0.01" step="0.01" value={quote} onChange={(event) => setQuote(event.target.value)} disabled={saving || assigned} required />
            <Input
              label="Garage quotation file"
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
              hint="PDF or image, up to 10 MB."
              onChange={(event) => setQuotationFile(event.target.files?.[0] ?? null)}
              disabled={saving || assigned}
              required
            />
            <Input label="Approved repair amount" type="number" min="0.01" step="0.01" value={approved} onChange={(event) => setApproved(event.target.value)} disabled={saving || assigned} required />
            <Button type="submit" loading={saving} disabled={!hasPhoto || loading || !!loadError || assigned || !garageId || !quote || !quotationFile || !approved}>Assign garage</Button>
          </form>
        </div>
      </CardContent>
    </Card>
  );
}
