'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  ProgressBar,
  Button,
  PageLoader,
  EmptyState,
  Select,
  Input,
  Alert,
  Dialog,
} from '@/lib/components/ui';
import {
  getClaim,
  updateClaimStatus,
  uploadDocument,
  deleteDocument,
  getClaimDocument,
} from '@/lib/services/claims';
import { openClaimTask } from '@/lib/services/tasks';
import {
  formatCurrency,
  formatDateTime,
  CLAIM_DOCUMENT_TYPE_LABELS,
  INCIDENT_TYPE_LABELS,
} from '@/lib/types/claim';
import type {
  ClaimDetailResponse,
  ClaimStatus,
  ClaimDocumentType,
  UpdateClaimStatusRequest,
  ClaimDocumentResponse,
} from '@/lib/types/claim';
import { visibleClaimProgress, visibleClaimTimeline, visibleNextStages } from './claim-presentation';
import { GarageAssignment } from './garage-assignment';
import { DamagePhotoPreview } from './damage-photo-preview';
import styles from './claim-detail.module.css';

const FINAL_STATES: ClaimStatus[] = ['GARAGE_ASSIGNED', 'REJECTED', 'CLOSED', 'WITHDRAWN'];

function statusVariant(status: ClaimStatus): 'success' | 'danger' | 'info' {
  if (status === 'GARAGE_ASSIGNED' || status === 'SETTLED' || status === 'CLOSED') return 'success';
  if (status === 'REJECTED' || status === 'WITHDRAWN') return 'danger';
  return 'info';
}

export default function ClaimDetailPage() {
  const params = useParams();
  const claimId = Number(params.id);

  const [claim, setClaim] = useState<ClaimDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [documentLoading, setDocumentLoading] = useState(false);
  const [documentType, setDocumentType] = useState<ClaimDocumentType>('DAMAGE_PHOTO');
  const [targetStatus, setTargetStatus] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [previewDocument, setPreviewDocument] = useState<ClaimDocumentResponse | null>(null);
  const [preview, setPreview] = useState<{ url?: string; error?: string } | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [reviewTaskId, setReviewTaskId] = useState<number | null>(null);
  const [reviewError, setReviewError] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function fetchClaim() {
      try {
        const data = await getClaim(claimId);
        if (!active) return;
        setClaim(data);
        const taskParam = new URLSearchParams(window.location.search).get('reviewTask');
        if (taskParam && /^[1-9]\d*$/.test(taskParam) && Number.isSafeInteger(Number(taskParam))) {
          const taskId = Number(taskParam);
          setReviewTaskId(taskId);
          setReviewLoading(true);
          try {
            const updated = await openClaimTask(taskId, claimId);
            if (active) {
              setClaim(updated);
              setReviewTaskId(null);
              const url = new URL(window.location.href);
              url.searchParams.delete('reviewTask');
              window.history.replaceState(window.history.state, '', url);
            }
          } catch (err) {
            if (active) setReviewError(err instanceof Error ? err.message : 'Failed to start review');
          } finally {
            if (active) setReviewLoading(false);
          }
        } else if (taskParam !== null) {
          setReviewError('Invalid review task reference.');
        }
      } catch (err) {
        if (active) {
          console.error('Failed to load claim:', err);
          setError('Failed to load claim details');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchClaim();
    return () => { active = false; };
  }, [claimId]);

  const retryReview = async () => {
    if (reviewTaskId === null) return;
    setReviewLoading(true);
    setReviewError('');
    try {
      setClaim(await openClaimTask(reviewTaskId, claimId));
      setReviewTaskId(null);
      const url = new URL(window.location.href);
      url.searchParams.delete('reviewTask');
      window.history.replaceState(window.history.state, '', url);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Failed to start review');
    } finally {
      setReviewLoading(false);
    }
  };

  useEffect(() => {
    if (!previewDocument) return;
    let active = true;
    let url: string | null = null;
    getClaimDocument(claimId, previewDocument.id)
      .then((blob) => {
        url = URL.createObjectURL(blob);
        if (active) setPreview({ url });
        else URL.revokeObjectURL(url);
      })
      .catch((err: unknown) => {
        if (active) setPreview({ error: err instanceof Error ? err.message : 'Failed to load document' });
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [claimId, previewDocument, previewAttempt]);

  const handleDownloadDocument = async (doc: ClaimDocumentResponse) => {
    setError('');
    try {
      const blob = await getClaimDocument(claimId, doc.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = doc.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download document');
    }
  };

  const handleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusLoading(true);
    setError('');
    setSuccess('');

    try {
      const updateData: UpdateClaimStatusRequest = {
        status: targetStatus as ClaimStatus,
      };
      if (targetStatus === 'REJECTED') updateData.rejectionReason = rejectionReason.trim();

      const updated = await updateClaimStatus(claimId, updateData);
      setClaim(updated);
      setSuccess('Status updated successfully');
      setTargetStatus('');
      setRejectionReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setStatusLoading(false);
    }
  };

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setDocumentLoading(true);
    try {
      const result = await uploadDocument(claimId, file, documentType);
      setClaim((prev) =>
        prev ? { ...prev, documents: [...prev.documents, result] } : prev,
      );
      setSuccess('Document uploaded successfully');
      e.target.value = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload document');
    } finally {
      setDocumentLoading(false);
    }
  };

  const handleDeleteDocument = async (documentId: number) => {
    try {
      await deleteDocument(claimId, documentId);
      setClaim((prev) =>
        prev
          ? { ...prev, documents: prev.documents.filter((doc) => doc.id !== documentId) }
          : prev,
      );
      setSuccess('Document deleted');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document');
    }
  };

  const openDocumentPreview = (doc: ClaimDocumentResponse) => {
    setPreview(null);
    setPreviewDocument(doc);
  };

  if (loading) {
    return <PageLoader message="Loading claim..." />;
  }

  if (!claim) {
    return (
      <EmptyState
        title="Claim not found"
        description="The claim you're looking for doesn't exist or you don't have access to it."
      />
    );
  }

  const { summary, timeline, documents, nextStages, repair, fraudAlerts } = claim;
  const stages = visibleNextStages(nextStages);
  const progress = visibleClaimProgress(summary.status, summary.statusLabel, summary.progressPercent);
  const visibleTimeline = visibleClaimTimeline(timeline);

  return (
    <div className={styles.page}>
      {error && <Alert type="error" onDismiss={() => setError('')}>{error}</Alert>}
      {success && <Alert type="success" onDismiss={() => setSuccess('')}>{success}</Alert>}
      {claim.reviewAssignedTo && <Alert type="info">This task is assigned to {claim.reviewAssignedTo}. You can view the claim, but only the assigned reviewer can update it.</Alert>}
      {reviewError && (
        <Alert type="error">
          Unable to start review: {reviewError}{' '}
          {reviewTaskId !== null && <Button type="button" variant="secondary" size="sm" loading={reviewLoading} onClick={() => void retryReview()}>Retry</Button>}
        </Alert>
      )}

      <PageHeader
        title={summary.claimNumber}
        description={`${INCIDENT_TYPE_LABELS[summary.incidentType] || summary.incidentType} · Incident ${claim.incidentLocalDate} · Submitted ${formatDateTime(summary.submittedAt)}`}
        className={styles.pageHeader}
        actions={
          <div className={styles.headerStatus} aria-label={`Current status: ${progress.label}`}>
            <span className={styles.headerStatusLabel}>Current status</span>
            <Badge variant={statusVariant(summary.status)}>{progress.label}</Badge>
          </div>
        }
      />

      <div className={styles.grid}>
        <div className={styles.mainColumn}>
          {summary.status === 'APPROVED' && !repair && (
            <GarageAssignment
              claimId={claimId}
              hasPhoto={documents.some((doc) => doc.documentType === 'DAMAGE_PHOTO' && doc.contentType.toLowerCase().startsWith('image/'))}
              onAssigned={async () => { setClaim(await getClaim(claimId)); }}
            />
          )}

          <Card className={styles.detailCard}>
            <CardHeader>
              <CardTitle>Claim Details</CardTitle>
            </CardHeader>
            <CardContent>
              <div className={styles.detailGrid}>
                <DetailRow label="Incident Type">
                  {INCIDENT_TYPE_LABELS[summary.incidentType] || summary.incidentType}
                </DetailRow>
                <DetailRow label="Incident Date">
                  {claim.incidentLocalDate}
                </DetailRow>
                {claim.incidentLocation && (
                  <DetailRow label="Location">{claim.incidentLocation}</DetailRow>
                )}
                {claim.description && (
                  <DetailRow className={styles.descriptionRow} label="Description">{claim.description}</DetailRow>
                )}
                <DetailRow label="Policy Number">{summary.policyNumber}</DetailRow>
                <DetailRow label="Vehicle">{summary.vehicleLabel}</DetailRow>
                <DetailRow label="Reported by Police">
                  {claim.reportedByPolice ? 'Yes' : 'No'}
                </DetailRow>
                <DetailRow label="Third Party Involved">
                  {claim.thirdPartyInvolved ? 'Yes' : 'No'}
                </DetailRow>
                <DetailRow label="Fraud Flagged">
                  {summary.isFraudFlagged ? (
                    <Badge variant="danger">Yes</Badge>
                  ) : (
                    'No'
                  )}
                </DetailRow>
                <DetailRow label="KYC Required">
                  {summary.requiresKyc ? (
                    <Badge variant="warning">Yes</Badge>
                  ) : (
                    'No'
                  )}
                </DetailRow>
              </div>
            </CardContent>
          </Card>

          <Card className={styles.detailCard}>
            <CardHeader>
              <CardTitle>Documents</CardTitle>
            </CardHeader>
            <CardContent>
              <div className={styles.documentsList}>
                {documents.length > 0 ? (
                  documents.map((doc) => (
                    <div key={doc.id} className={styles.documentItem}>
                      {doc.documentType === 'DAMAGE_PHOTO' && doc.contentType.toLowerCase().startsWith('image/') && (
                        <DamagePhotoPreview
                          key={`${claimId}-${doc.id}`}
                          claimId={claimId}
                          document={doc}
                          onView={() => openDocumentPreview(doc)}
                        />
                      )}
                      <div className={styles.documentInfo}>
                        <span className={styles.documentType}>
                          {CLAIM_DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType}
                        </span>
                        <span className={styles.documentName}>{doc.fileName}</span>
                        <span className={styles.documentSize}>{doc.sizeLabel}</span>
                        <span className={styles.documentDate}>
                          {formatDateTime(doc.uploadedAt)}
                        </span>
                      </div>
                      <div className={styles.documentActions}>
                        {doc.contentType.toLowerCase() === 'application/pdf' && (
                          <button
                            type="button"
                            aria-label={`View ${doc.fileName}`}
                            title={`View ${doc.fileName}`}
                            className={styles.viewButton}
                            onClick={() => openDocumentPreview(doc)}
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          </button>
                        )}
                        <button type="button" className={styles.downloadButton} onClick={() => void handleDownloadDocument(doc)}>
                          Download
                        </button>
                        {!claim.reviewAssignedTo && <button
                          onClick={() => handleDeleteDocument(doc.id)}
                          className={styles.deleteButton}
                        >
                          Delete
                        </button>}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className={styles.noDocuments}>No documents uploaded yet</p>
                )}
              </div>
              <Dialog
                isOpen={previewDocument !== null}
                onClose={() => { setPreviewDocument(null); setPreview(null); }}
                title={previewDocument ? `View ${previewDocument.fileName}` : 'View document'}
                size="lg"
              >
                {!preview && <p role="status">Loading document...</p>}
                {preview?.error && (
                  <div role="alert">
                    <p>Unable to display document: {preview.error}</p>
                    <Button type="button" variant="secondary" size="sm" onClick={() => { setPreview(null); setPreviewAttempt((attempt) => attempt + 1); }}>Retry</Button>
                  </div>
                )}
                {preview?.url && (
                  <>
                    {previewDocument?.contentType.toLowerCase().startsWith('image/') ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        className={styles.photoFullPreview}
                        src={preview.url}
                        alt={`Damage photo: ${previewDocument.fileName}`}
                        onError={() => setPreview({ error: 'This image format cannot be displayed by your browser.' })}
                      />
                    ) : (
                      <iframe className={styles.documentPreview} src={preview.url} title={previewDocument?.fileName ?? 'Document preview'} />
                    )}
                    <a href={preview.url} target="_blank" rel="noopener noreferrer">Open document in a new tab</a>
                  </>
                )}
              </Dialog>

              {!claim.reviewAssignedTo && <div className={styles.uploadSection}>
                <Select
                  label="Document Type"
                  options={Object.entries(CLAIM_DOCUMENT_TYPE_LABELS).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value as ClaimDocumentType)}
                />
                <div className={styles.fileUpload}>
                  <input
                    type="file"
                    id="documentUpload"
                    accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
                    onChange={handleDocumentUpload}
                    disabled={documentLoading}
                    className={styles.fileInput}
                  />
                  <label htmlFor="documentUpload" className={styles.fileLabel}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" y1="3" x2="12" y2="15" />
                    </svg>
                    {documentLoading ? 'Uploading...' : 'Upload Document'}
                  </label>
                </div>
              </div>}
            </CardContent>
          </Card>
        </div>

        <div className={styles.sideColumn}>
          {stages.length > 0 && !FINAL_STATES.includes(summary.status) && (
            <Card className={styles.statusCard}>
              <CardHeader className={styles.statusHeader}>
                <span className={styles.statusEyebrow}>Claim workflow</span>
                <CardTitle>Update Status</CardTitle>
              </CardHeader>
              <CardContent className={styles.statusContent}>
                <div className={styles.statusContext}>
                  <span className={styles.statusContextLabel}>Current stage</span>
                  <span className={styles.statusCurrent}>{progress.label}</span>
                </div>
                <p className={styles.statusGuidance}>
                  Choose the next available stage for this claim.
                </p>
                <form onSubmit={handleStatusUpdate} className={styles.statusForm}>
                  <Select
                    label="Move claim to"
                    options={stages.map((stage) => ({
                      value: stage.status,
                      label: stage.label,
                    }))}
                    value={targetStatus}
                    onChange={(e) => setTargetStatus(e.target.value)}
                    placeholder="Select next stage"
                  />
                  {targetStatus === 'REJECTED' && (
                    <div className={styles.rejectionField}>
                      <Input
                        label="Rejection reason"
                        type="text"
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        required
                      />
                      <p className={styles.rejectionHint}>Required before this claim can be rejected.</p>
                    </div>
                  )}
                  <Button type="submit" fullWidth loading={statusLoading} disabled={!targetStatus || (targetStatus === 'REJECTED' && !rejectionReason.trim())}>
                    Update Status
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Claim Progress</CardTitle>
            </CardHeader>
            <CardContent>
              <div className={styles.progressCard}>
                <ProgressBar
                  value={progress.percent}
                  size="lg"
                  showPercentage
                  label="Overall Progress"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <button
                type="button"
                className={styles.collapseToggle}
                onClick={() => setTimelineOpen((open) => !open)}
                aria-expanded={timelineOpen}
                aria-controls="claim-timeline"
              >
                <CardTitle>Timeline ({visibleTimeline.length})</CardTitle>
                <span className={`${styles.collapseChevron} ${timelineOpen ? styles.collapseChevronOpen : ''}`} aria-hidden="true">▾</span>
              </button>
            </CardHeader>
            {timelineOpen && <CardContent>
              <div className={styles.timeline} id="claim-timeline">
                {visibleTimeline.length > 0 ? (
                  visibleTimeline.map((entry, index) => (
                    <div
                      key={index}
                      className={`${styles.timelineItem} ${entry.isCurrent ? styles.current : ''}`}
                    >
                      <div className={styles.timelineDot} />
                      <div className={styles.timelineContent}>
                        <span className={styles.timelineLabel}>{entry.label}</span>
                        {entry.note && (
                          <span className={styles.timelineNote}>{entry.note}</span>
                        )}
                        <span className={styles.timelineDate}>
                          {formatDateTime(entry.occurredAt)}
                        </span>
                        <span className={styles.timelineActor}>
                          by {entry.actorLabel}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className={styles.noTimeline}>No timeline entries yet</p>
                )}
              </div>
            </CardContent>}
          </Card>

          {repair && (
            <Card>
              <CardHeader>
                <CardTitle>{summary.status === 'GARAGE_ASSIGNED' ? 'Assigned Garage' : 'Repair Job'}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className={styles.repairInfo}>
                  <div className={styles.repairHeader}>
                    {summary.status === 'GARAGE_ASSIGNED' ? (
                      <Badge variant="success">Assignment complete</Badge>
                    ) : (
                      <>
                        <span className={styles.repairCode}>{repair.referenceCode}</span>
                        <Badge variant="info">{repair.statusLabel}</Badge>
                      </>
                    )}
                  </div>
                  {summary.status !== 'GARAGE_ASSIGNED' && (
                    <ProgressBar value={repair.progressPercent} size="sm" showPercentage />
                  )}
                  <div className={styles.repairDetails}>
                    <p><strong>Garage:</strong> {repair.garageName}</p>
                    <p><strong>Phone:</strong> {repair.garagePhone}</p>
                    <p><strong>Address:</strong> {repair.garageAddress}</p>
                    {repair.quotedAmount !== null && repair.quotedAmount !== undefined && (
                      <p><strong>Quoted:</strong> {formatCurrency(repair.quotedAmount)}</p>
                    )}
                    {summary.status !== 'GARAGE_ASSIGNED' && repair.finalAmount !== null && repair.finalAmount !== undefined && (
                      <p><strong>Final:</strong> {formatCurrency(repair.finalAmount)}</p>
                    )}
                    {repair.notes && <p><strong>Notes:</strong> {repair.notes}</p>}
                    {summary.status === 'GARAGE_ASSIGNED' && (
                      <p className={styles.feedbackNote}>
                        Repair work is coordinated directly with the garage. No further claim status updates are needed; the customer can rate the work when it is complete.
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {fraudAlerts.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Fraud Alerts</CardTitle>
              </CardHeader>
              <CardContent>
                <div className={styles.fraudAlerts}>
                  {fraudAlerts.map((alert) => (
                    <div key={alert.id} className={styles.fraudAlert}>
                      <Badge
                        variant={
                          alert.severity === 'CRITICAL' || alert.severity === 'HIGH'
                            ? 'danger'
                            : alert.severity === 'MEDIUM'
                            ? 'warning'
                            : 'info'
                        }
                      >
                        {alert.severity}
                      </Badge>
                      <div className={styles.fraudAlertContent}>
                        <span className={styles.fraudRule}>{alert.ruleCode}</span>
                        <span className={styles.fraudDesc}>{alert.description}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function DetailRow({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`${styles.detailRow} ${className}`}>
      <span className={styles.detailLabel}>{label}</span>
      <span className={styles.detailValue}>{children}</span>
    </div>
  );
}
