'use client';

import { useState, useEffect } from 'react';
import {
  PageHeader,
  Button,
  Input,
  Select,
  Badge,
  Alert,
  PageLoader,
} from '@/lib/components/ui';
import { getCurrentKyc, submitKyc } from '@/lib/services/kyc';
import { KYC_DOCUMENT_TYPE_LABELS } from '@/lib/types/kyc';
import { formatDateTime } from '@/lib/types/claim';
import type { KycVerificationResponse, KycDocumentType } from '@/lib/types';
import styles from './kyc.module.css';

export default function CustomerKycPage() {
  const [current, setCurrent] = useState<KycVerificationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [documentType, setDocumentType] = useState<KycDocumentType>('NIC');
  const [documentNumber, setDocumentNumber] = useState('');
  const [fullNameOnDocument, setFullNameOnDocument] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [frontImage, setFrontImage] = useState<File | null>(null);

  useEffect(() => {
    getCurrentKyc()
      .then((data) => setCurrent(data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load KYC status'))
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!frontImage) {
      setError('A photo of the front of your identity document is required');
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitKyc(
        {
          documentType,
          documentNumber,
          fullNameOnDocument,
          dateOfBirth: dateOfBirth || undefined,
        },
        { frontImage },
      );
      setCurrent(result);
      setSuccess('KYC verification submitted for review');
      setDocumentNumber('');
      setFullNameOnDocument('');
      setFrontImage(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit KYC');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <PageLoader message="Loading KYC status..." />;
  }

  const isVerified = current?.status === 'VERIFIED';

  return (
    <div className={styles.page}>
      <PageHeader
        title="KYC Verification"
        description="Verify your identity to enable claim filing"
        className={styles.pageHeader}
      />

      {error && <Alert type="error" onDismiss={() => setError('')}>{error}</Alert>}
      {success && <Alert type="success" onDismiss={() => setSuccess('')}>{success}</Alert>}

      {current ? (
        <section className={styles.verification} aria-labelledby="current-verification-title">
          <h2 className={styles.sectionTitle} id="current-verification-title">Current verification</h2>
          <div className={styles.listHeader} aria-hidden="true">
            <span>Document</span>
            <span>Name on document</span>
            <span>Submitted</span>
            <span>Verified</span>
            <span>Status</span>
          </div>
          <article className={styles.verificationRow}>
            <div className={styles.cell}>
              <span className={styles.cellLabel}>Document</span>
              <strong>{KYC_DOCUMENT_TYPE_LABELS[current.documentType]}</strong>
              <span className={styles.docNumber}>{current.maskedDocumentNumber}</span>
            </div>
            <div className={styles.cell}>
              <span className={styles.cellLabel}>Name on document</span>
              <strong>{current.fullNameOnDocument}</strong>
            </div>
            <div className={styles.cell}>
              <span className={styles.cellLabel}>Submitted</span>
              <time dateTime={current.submittedAt}>{formatDateTime(current.submittedAt)}</time>
            </div>
            <div className={styles.cell}>
              <span className={styles.cellLabel}>Verified</span>
              {current.verifiedAt
                ? <time dateTime={current.verifiedAt}>{formatDateTime(current.verifiedAt)}</time>
                : <span>—</span>}
            </div>
            <div className={styles.cell}>
              <span className={styles.cellLabel}>Status</span>
              <Badge
                variant={
                  isVerified
                    ? 'success'
                    : current.status === 'REJECTED'
                      ? 'danger'
                      : current.status === 'EXPIRED'
                        ? 'secondary'
                        : 'warning'
                }
              >
                {current.statusLabel}
              </Badge>
              {!isVerified && current.resubmissionAllowed && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setCurrent(null)}
                >
                  Submit Again
                </Button>
              )}
            </div>
          </article>
        </section>
      ) : (
        <section className={styles.formSection} aria-labelledby="submit-verification-title">
          <div className={styles.formHeading}>
            <h2 className={styles.sectionTitle} id="submit-verification-title">Submit verification</h2>
            <p>Your details must match the identity document you upload.</p>
          </div>
          <form onSubmit={handleSubmit}>
            <div className={styles.formGrid}>
              <Select
                label="Document Type"
                options={Object.entries(KYC_DOCUMENT_TYPE_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as KycDocumentType)}
                required
              />
              <Input
                label="Document Number"
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="As printed on your document"
                required
                maxLength={40}
              />
              <Input
                label="Full Name on Document"
                value={fullNameOnDocument}
                onChange={(e) => setFullNameOnDocument(e.target.value)}
                placeholder="As printed on your ID"
                required
              />
              <Input
                label="Date of Birth"
                type="date"
                value={dateOfBirth}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setDateOfBirth(e.target.value)}
              />
            </div>

            <div className={styles.uploads}>
              <label className={styles.uploadItem}>
                <span className={styles.uploadTitle}>Front of identity document *</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
                  required
                  onChange={(e) => setFrontImage(e.target.files?.[0] ?? null)}
                />
                <span className={styles.uploadHint}>JPEG, PNG, WebP, HEIC or PDF</span>
              </label>
            </div>

            <div className={styles.submitRow}>
              <Button type="submit" loading={submitting} disabled={submitting}>
                Submit Verification
              </Button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
