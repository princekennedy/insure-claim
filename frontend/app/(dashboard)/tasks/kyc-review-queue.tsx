'use client';

import { useEffect, useState } from 'react';
import { Button, Dialog } from '@/lib/components/ui';
import { approveKyc, getKycImageUrl, getKycReviewDocumentNumber, rejectKyc, startKycReview } from '@/lib/services/kyc';
import { formatDateTime } from '@/lib/types/claim';
import type { KycImageSide, KycVerificationResponse } from '@/lib/types/kyc';
import styles from './tasks.module.css';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unable to complete the request.';
}

export function KycReviewDialog({ task, canStartReview, onAssignment, onClose, onUpdated }: {
  task: KycVerificationResponse | null;
  canStartReview: boolean;
  onAssignment: (id: number, assigneeId: number, assigneeName: string) => void;
  onClose: () => void;
  onUpdated: (message: string) => void;
}) {
  const [actionError, setActionError] = useState('');
  const [reason, setReason] = useState('');
  const [resubmitAllowed, setResubmitAllowed] = useState(true);
  const [busy, setBusy] = useState(false);
  const [side, setSide] = useState<KycImageSide | null>(() =>
    task?.hasFrontImage ? 'FRONT' : task?.hasBackImage ? 'BACK' : task?.hasSelfie ? 'SELFIE' : null);
  const [preview, setPreview] = useState<{
    id: number;
    side: KycImageSide;
    attempt: number;
    url?: string;
    contentType?: string;
    error?: string;
  } | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [documentNumber, setDocumentNumber] = useState<{ id: number; attempt: number; value?: string; error?: string } | null>(null);
  const [numberAttempt, setNumberAttempt] = useState(0);
  const [reviewAttempt, setReviewAttempt] = useState(0);
  const [review, setReview] = useState<{ id: number; attempt: number; canReview?: boolean; assigneeName?: string; error?: string } | null>(null);
  const selected = task?.id ?? null;

  useEffect(() => {
    if (selected === null || !canStartReview) return;
    let active = true;
    startKycReview(selected)
      .then((result) => {
        if (!active) return;
        onAssignment(selected, result.assigneeId, result.assigneeName);
        setReview({ id: selected, attempt: reviewAttempt, canReview: result.canReview, assigneeName: result.assigneeName });
      })
      .catch((err: unknown) => {
        if (active) setReview({ id: selected, attempt: reviewAttempt, error: errorMessage(err) });
      });
    return () => { active = false; };
  }, [selected, canStartReview, onAssignment, reviewAttempt]);

  useEffect(() => {
    if (selected === null || side === null) return;
    let active = true;
    let objectUrl: string | null = null;
    getKycImageUrl(selected, side)
      .then((image) => {
        objectUrl = image.url;
        if (active) setPreview({ ...image, side, id: selected, attempt: previewAttempt });
        else URL.revokeObjectURL(image.url);
      })
      .catch((err: unknown) => {
        if (active) setPreview({ id: selected, side, attempt: previewAttempt, error: errorMessage(err) });
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selected, side, previewAttempt]);

  useEffect(() => {
    if (selected === null) return;
    let active = true;
    getKycReviewDocumentNumber(selected)
      .then((data) => {
        if (active) setDocumentNumber({ id: selected, attempt: numberAttempt, value: data.documentNumber });
      })
      .catch((err: unknown) => {
        if (active) setDocumentNumber({ id: selected, attempt: numberAttempt, error: errorMessage(err) });
      });
    return () => { active = false; };
  }, [selected, numberAttempt]);

  function closeDialog() {
    if (busy) return;
    setSide(null);
    setDocumentNumber(null);
    onClose();
  }

  function selectSide(nextSide: KycImageSide) {
    if (nextSide === side) return;
    setPreview(null);
    setSide(nextSide);
  }

  async function decide(id: number, approved: boolean) {
    if (!approved && !reason.trim()) {
      setActionError('Enter a reason for rejection.');
      return;
    }
    setBusy(true);
    setActionError('');
    try {
      if (approved) {
        await approveKyc(id);
      } else {
        await rejectKyc(id, { reason: reason.trim(), resubmitAllowed });
      }
      setSide(null);
      setDocumentNumber(null);
      window.dispatchEvent(new Event('kyc-review-updated'));
      onUpdated(`KYC #${id} ${approved ? 'approved' : 'rejected'}.`);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const openTask = task;
  const currentPreview = preview?.id === selected && preview.side === side && preview.attempt === previewAttempt ? preview : null;
  const currentNumber = documentNumber?.id === selected && documentNumber.attempt === numberAttempt ? documentNumber : null;
  const currentReview = review?.id === selected && review.attempt === reviewAttempt ? review : null;
  const mayDecide = canStartReview && currentReview?.canReview === true;

  return (
      <Dialog
        isOpen={!!openTask}
        onClose={closeDialog}
        title="KYC review"
        size="lg"
        closeOnOverlay={!busy}
        showCloseButton={!busy}
        classNames={{ content: styles.dialogContent }}
        footer={openTask && (
          <>
            <Button type="button" disabled={busy || !mayDecide} onClick={() => void decide(openTask.id, true)}>Approve</Button>
            <Button type="button" variant="danger" disabled={busy || !mayDecide} onClick={() => void decide(openTask.id, false)}>Reject</Button>
            <Button type="button" variant="secondary" disabled={busy} onClick={closeDialog}>Cancel</Button>
          </>
        )}
      >
        {openTask && (
          <div className={styles.kycDetails}>
            <div>
              {!canStartReview && <p role="status">Your role can view this task but cannot review it.</p>}
              {canStartReview && !currentReview && <p role="status">Starting review...</p>}
              {currentReview?.error && <p role="alert">Unable to start review: {currentReview.error} <Button type="button" variant="secondary" size="sm" onClick={() => setReviewAttempt((attempt) => attempt + 1)}>Retry</Button></p>}
              {currentReview?.canReview === false && <p role="status">Assigned to {currentReview.assigneeName}. You can view this task but only the assigned reviewer can decide it.</p>}
              <div className={styles.claimHeading}>
                <strong>KYC #{openTask.id}</strong>
              </div>
              <dl className={styles.details}>
                <div><dt>Customer</dt><dd>{openTask.customerName}</dd></div>
                <div><dt>Name on document</dt><dd>{openTask.fullNameOnDocument}</dd></div>
                <div>
                  <dt>ID number</dt>
                  <dd>
                    {!currentNumber && <span role="status">Loading ID number...</span>}
                    {currentNumber?.value}
                    {currentNumber?.error && (
                      <span role="alert">
                        Unable to load ID number: {currentNumber.error}{' '}
                        <Button type="button" variant="secondary" size="sm" onClick={() => setNumberAttempt((attempt) => attempt + 1)}>Retry</Button>
                      </span>
                    )}
                  </dd>
                </div>
                <div><dt>Submitted</dt><dd>{formatDateTime(openTask.updatedAt)}</dd></div>
                {openTask.dateOfBirth && <div><dt>Date of birth</dt><dd>{openTask.dateOfBirth}</dd></div>}
                {openTask.failureReason && <div><dt>Screening flag</dt><dd>{openTask.failureReason}</dd></div>}
              </dl>
            </div>
            <div>
              <div className={styles.reviewForm}>
                <span className={styles.assignmentLabel}>Submitted documents</span>
                <p className={styles.reviewNote}>Review the document images manually. The system does not detect AI-generated or altered images.</p>
                <div className={styles.reviewActions}>
                  {openTask.hasFrontImage && <Button type="button" variant={side === 'FRONT' ? 'primary' : 'secondary'} size="sm" disabled={busy} aria-pressed={side === 'FRONT'} onClick={() => selectSide('FRONT')}>Front</Button>}
                  {openTask.hasBackImage && <Button type="button" variant={side === 'BACK' ? 'primary' : 'secondary'} size="sm" disabled={busy} aria-pressed={side === 'BACK'} onClick={() => selectSide('BACK')}>Back</Button>}
                  {openTask.hasSelfie && <Button type="button" variant={side === 'SELFIE' ? 'primary' : 'secondary'} size="sm" disabled={busy} aria-pressed={side === 'SELFIE'} onClick={() => selectSide('SELFIE')}>Selfie</Button>}
                </div>
                {!side && <p>No documents are available for this submission.</p>}
                {side && !currentPreview && <p role="status">Loading {side.toLowerCase()} document...</p>}
                {side && currentPreview?.error && (
                  <div role="alert">
                    <p>Unable to display the {side.toLowerCase()} document: {currentPreview.error}</p>
                    <Button type="button" variant="secondary" size="sm" onClick={() => setPreviewAttempt((attempt) => attempt + 1)}>Retry</Button>
                  </div>
                )}
                {currentPreview?.url && (
                  <>
                    {currentPreview.contentType === 'application/pdf' ? (
                      <iframe className={styles.preview} src={currentPreview.url} title={`${currentPreview.side.toLowerCase()} document for KYC #${openTask.id}`} sandbox="" />
                    ) : (
                      // Uploaded images are authenticated blob URLs, not public Next.js image sources.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className={styles.previewImage} src={currentPreview.url} alt={`${currentPreview.side.toLowerCase()} document for KYC #${openTask.id}`} onError={() => setPreview((current) => current && current.id === currentPreview.id && current.side === currentPreview.side && current.attempt === currentPreview.attempt ? { ...current, error: 'Your browser could not preview this file. Open it in a new tab instead.' } : current)} />
                    )}
                    <a className={styles.claimLink} href={currentPreview.url} target="_blank" rel="noopener noreferrer">Open document in a new tab</a>
                  </>
                )}
                <label htmlFor={`reason-${openTask.id}`}>Rejection reason</label>
                <textarea id={`reason-${openTask.id}`} value={reason} onChange={(event) => setReason(event.target.value)} disabled={busy || !mayDecide} />
                <label><input type="checkbox" checked={resubmitAllowed} onChange={(event) => setResubmitAllowed(event.target.checked)} disabled={busy || !mayDecide} /> Allow resubmission</label>
                {actionError && <p className={styles.actionError} role="alert">{actionError}</p>}
              </div>
            </div>
          </div>
        )}
      </Dialog>
  );
}
