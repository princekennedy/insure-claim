'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, Input, Select } from '@/lib/components/ui';
import { assignGarage, getGarages } from '@/lib/services/garages';
import { formatPremiumInput } from '@/lib/premium-amount';
import type { GarageResponse } from '@/lib/types/garage';
import styles from './claim-detail.module.css';

function updateAmount(event: React.ChangeEvent<HTMLInputElement>, setAmount: (value: string) => void) {
  const input = event.currentTarget;
  const { raw, formatted, cursor } = formatPremiumInput(input.value, input.selectionStart ?? input.value.length);
  input.value = formatted;
  input.setSelectionRange(cursor, cursor);
  setAmount(raw);
}

function isValidAmount(value: string): boolean {
  const amount = Number(value);
  return /^\d*(?:\.\d{0,2})?$/.test(value) && Number.isFinite(amount) && amount >= 0.01;
}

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
    if (!isValidAmount(quote)) {
      setError('Enter a quotation greater than zero with at most two decimal places.');
      return;
    }
    if (!isValidAmount(approved)) {
      setError('Enter an approved repair amount greater than zero with at most two decimal places.');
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
            <Input
              label="Selected quotation"
              type="text"
              inputMode="decimal"
              aria-required="true"
              value={formatPremiumInput(quote, 0).formatted}
              onChange={(event) => updateAmount(event, setQuote)}
              disabled={saving || assigned}
              required
            />
            <Input
              label="Garage quotation file"
              type="file"
              className={styles.quotationFile}
              accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
              hint="PDF or image, up to 10 MB."
              onChange={(event) => setQuotationFile(event.target.files?.[0] ?? null)}
              disabled={saving || assigned}
              required
            />
            <Input
              label="Approved repair amount"
              type="text"
              inputMode="decimal"
              aria-required="true"
              value={formatPremiumInput(approved, 0).formatted}
              onChange={(event) => updateAmount(event, setApproved)}
              disabled={saving || assigned}
              required
            />
            <Button type="submit" loading={saving} disabled={!hasPhoto || loading || !!loadError || assigned || !garageId || !quote || !quotationFile || !approved}>Assign garage</Button>
          </form>
        </div>
      </CardContent>
    </Card>
  );
}
