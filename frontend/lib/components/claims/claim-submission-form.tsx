'use client';

import { useEffect, useState } from 'react';
import {
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  PageLoader,
  Select,
  Textarea,
  Alert,
} from '@/lib/components/ui';
import { getVehicles } from '@/lib/services/vehicles';
import { getPolicies } from '@/lib/services/policies';
import { fileClaim, uploadDocument } from '@/lib/services/claims';
import { INCIDENT_TYPE_LABELS } from '@/lib/types/claim';
import type { VehicleResponse, PolicyResponse, IncidentType } from '@/lib/types';
import styles from './claim-submission-form.module.css';

interface ClaimSubmissionFormProps {
  onSuccess: (claimId: number) => void;
  onAddVehicle: () => void;
  onSubmittingChange?: (submitting: boolean) => void;
}

type Attachment = {
  file: File;
  documentType: 'DAMAGE_PHOTO';
};

export function ClaimSubmissionForm({
  onSuccess,
  onAddVehicle,
  onSubmittingChange,
}: ClaimSubmissionFormProps) {
  const [vehicles, setVehicles] = useState<VehicleResponse[]>([]);
  const [policies, setPolicies] = useState<PolicyResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [policeReport, setPoliceReport] = useState<File | null>(null);
  const [vehicleImages, setVehicleImages] = useState<File[]>([]);
  const [submittedClaimId, setSubmittedClaimId] = useState<number | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);

  const [form, setForm] = useState({
    vehicleId: '',
    incidentType: '',
    incidentDate: new Date().toISOString().slice(0, 10),
    incidentLocation: '',
    description: '',
    thirdPartyInvolved: false,
    requiresKyc: true,
  });

  useEffect(() => {
    async function setup() {
      try {
        const [vehicleList, policyList] = await Promise.all([
          getVehicles(),
          getPolicies(),
        ]);
        setVehicles(vehicleList);
        setPolicies(policyList.filter((policy) => policy.isCurrentlyValid));
      } catch (err) {
        console.error('Failed to load claim setup:', err);
        setError('Failed to load your vehicles and policies');
      } finally {
        setLoading(false);
      }
    }
    void setup();
  }, []);

  const policyForVehicle = (vehicleId: string): PolicyResponse | undefined =>
    policies.find((policy) => policy.vehicle.id === Number(vehicleId));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!form.vehicleId || !form.incidentType) {
      setError('Please select a vehicle and incident type');
      return;
    }
    if (!policeReport) {
      setError('Please attach a police report PDF.');
      return;
    }

    if (policeReport.size === 0 || policeReport.size > 10 * 1024 * 1024 || policeReport.type !== 'application/pdf') {
      setError(`${policeReport.name} must be a non-empty PDF, no larger than 10 MB.`);
      return;
    }
    const attachments: Attachment[] = vehicleImages.map((file) => ({ file, documentType: 'DAMAGE_PHOTO' }));
    const invalidAttachment = attachments.find(({ file }) =>
      file.size === 0 ||
      file.size > 10 * 1024 * 1024 ||
      !['image/jpeg', 'image/png', 'image/webp', 'image/heic'].includes(file.type),
    );
    if (invalidAttachment) {
      setError(`${invalidAttachment.file.name} must be a non-empty JPEG, PNG, WebP or HEIC image, no larger than 10 MB.`);
      return;
    }

    setSubmitting(true);
    onSubmittingChange?.(true);
    try {
      const result = await fileClaim({
        vehicleId: Number(form.vehicleId),
        incidentType: form.incidentType as IncidentType,
        incidentDate: form.incidentDate,
        incidentLocation: form.incidentLocation || undefined,
        description: form.description,
        reportedByPolice: true,
        thirdPartyInvolved: form.thirdPartyInvolved,
        requiresKyc: form.requiresKyc,
      }, policeReport);
      setPendingAttachments(attachments);
      setSubmittedClaimId(result.summary.id);
      await uploadAttachments(result.summary.id, attachments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to file claim');
    } finally {
      setSubmitting(false);
      onSubmittingChange?.(false);
    }
  };

  const uploadAttachments = async (claimId: number, attachments: Attachment[]) => {
    for (let index = 0; index < attachments.length; index += 1) {
      const attachment = attachments[index];
      try {
        await uploadDocument(claimId, attachment.file, attachment.documentType);
      } catch (err) {
        setPendingAttachments(attachments.slice(index));
        const message = err instanceof Error ? err.message : 'Upload failed';
        setError(`Claim #${claimId} was submitted, but ${attachment.file.name} could not be uploaded: ${message}. Retry the remaining attachments or continue without them.`);
        return;
      }
    }
    setPendingAttachments([]);
    onSuccess(claimId);
  };

  const retryAttachments = async () => {
    if (submittedClaimId === null) return;
    setError('');
    setSubmitting(true);
    onSubmittingChange?.(true);
    try {
      await uploadAttachments(submittedClaimId, pendingAttachments);
    } finally {
      setSubmitting(false);
      onSubmittingChange?.(false);
    }
  };

  if (loading) {
    return <PageLoader message="Preparing claim form..." />;
  }

  if (vehicles.length === 0) {
    return (
      <>
        {error && <Alert type="error" onDismiss={() => setError('')}>{error}</Alert>}
        <EmptyState
          title="No vehicles registered"
          description="Add a vehicle to your profile before filing a claim."
          action={{ label: 'Add Vehicle', onClick: onAddVehicle }}
        />
      </>
    );
  }

  if (submittedClaimId !== null) {
    return (
      <>
        {error && <Alert type="error">{error}</Alert>}
        <Card>
          <CardHeader><CardTitle>Remaining attachments</CardTitle></CardHeader>
          <CardContent>
            <ul>
              {pendingAttachments.map((attachment, index) => (
                <li key={index}>{attachment.file.name}</li>
              ))}
            </ul>
          </CardContent>
          <CardFooter>
            <Button type="button" onClick={retryAttachments} loading={submitting}>
              Retry uploads
            </Button>
            <Button type="button" variant="secondary" disabled={submitting} onClick={() => onSuccess(submittedClaimId)}>
              Continue without remaining attachments
            </Button>
          </CardFooter>
        </Card>
      </>
    );
  }

  const validVehicles = vehicles.filter((vehicle) => policyForVehicle(String(vehicle.id)));
  const ownedVehicles = validVehicles.length > 0 ? validVehicles : vehicles;

  return (
    <>
      {error && <Alert type="error" onDismiss={() => setError('')}>{error}</Alert>}

      <form className={styles.form} onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>Incident Details</CardTitle>
          </CardHeader>
          <CardContent>
            <div className={styles.formGrid}>
              <Select
                label="Vehicle"
                options={ownedVehicles.map((vehicle) => ({
                  value: String(vehicle.id),
                  label: `${vehicle.registrationNumber} - ${vehicle.make} ${vehicle.model} (${vehicle.year})`,
                }))}
                value={form.vehicleId}
                onChange={(event) => setForm({ ...form, vehicleId: event.target.value })}
                placeholder="Select vehicle"
                required
              />

              {form.vehicleId && policyForVehicle(form.vehicleId) && (
                <Input
                  label="Policy"
                  value={policyForVehicle(form.vehicleId)?.policyNumber || ''}
                  readOnly
                  hint={`Cover: ${policyForVehicle(form.vehicleId)?.productCode}`}
                />
              )}

              <Select
                label="Incident Type"
                options={Object.entries(INCIDENT_TYPE_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
                value={form.incidentType}
                onChange={(event) => setForm({ ...form, incidentType: event.target.value })}
                placeholder="Select incident type"
                required
              />

              <Input
                label="Incident Date"
                type="date"
                value={form.incidentDate}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(event) => setForm({ ...form, incidentDate: event.target.value })}
                required
              />

              <Input
                label="Incident Location"
                type="text"
                value={form.incidentLocation}
                onChange={(event) => setForm({ ...form, incidentLocation: event.target.value })}
                placeholder="Road, town or landmark"
              />
            </div>

            <Textarea
              label="Description"
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              placeholder="Describe what happened (min 10 characters)"
              rows={5}
              minLength={10}
              maxLength={4000}
              required
            />

            <div className={styles.checkRow}>
              <label className={styles.checkLabel}>
                <input
                  type="checkbox"
                  checked={form.thirdPartyInvolved}
                  onChange={(event) => setForm({ ...form, thirdPartyInvolved: event.target.checked })}
                />
                Third party involved
              </label>

              <label className={styles.checkLabel}>
                <input
                  type="checkbox"
                  checked={form.requiresKyc}
                  onChange={(event) => setForm({ ...form, requiresKyc: event.target.checked })}
                />
                KYC verification required
              </label>
            </div>

            <div className={styles.attachments}>
              <Input
                label="Police report"
                type="file"
                accept="application/pdf,.pdf"
                hint="PDF, up to 10 MB"
                required
                disabled={submitting}
                onChange={(event) => setPoliceReport(event.target.files?.[0] ?? null)}
              />
              <Input
                label="Vehicle images (optional)"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic"
                multiple
                hint="Optional: JPEG, PNG, WebP or HEIC, up to 10 MB per image. An officer can upload photos after an in-person inspection instead."
                disabled={submitting}
                onChange={(event) => setVehicleImages(Array.from(event.target.files ?? []))}
              />
            </div>
          </CardContent>
          <CardFooter>
            <Button type="submit" loading={submitting} disabled={submitting}>
              Submit Claim
            </Button>
          </CardFooter>
        </Card>
      </form>
    </>
  );
}
