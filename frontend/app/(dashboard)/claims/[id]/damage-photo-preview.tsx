'use client';

import { useEffect, useState } from 'react';
import { getClaimDocument } from '@/lib/services/claims';
import type { ClaimDocumentResponse } from '@/lib/types/claim';
import styles from './claim-detail.module.css';

export function DamagePhotoPreview({
  claimId,
  document,
  onView,
}: {
  claimId: number;
  document: ClaimDocumentResponse;
  onView: () => void;
}) {
  const [preview, setPreview] = useState<{ url: string } | { error: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let url: string | null = null;
    getClaimDocument(claimId, document.id)
      .then((blob) => {
        url = URL.createObjectURL(blob);
        if (active) setPreview({ url });
        else URL.revokeObjectURL(url);
      })
      .catch((error: unknown) => {
        if (active) setPreview({ error: error instanceof Error ? error.message : 'Failed to load photo' });
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [claimId, document.id, attempt]);

  if (!preview) return <span role="status">Loading photo...</span>;
  if ('error' in preview) {
    return (
      <div role="alert">
        <span>Unable to preview photo: {preview.error} </span>
        <button type="button" onClick={() => { setPreview(null); setAttempt((value) => value + 1); }}>Retry</button>
      </div>
    );
  }
  return (
    <button type="button" className={styles.photoPreviewButton} onClick={onView} aria-label={`View ${document.fileName}`}>
      {/* Blob URLs require a native image element. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={styles.photoThumbnail}
        src={preview.url}
        alt={`Damage photo: ${document.fileName}`}
        onError={() => setPreview({ error: 'This image format cannot be displayed by your browser.' })}
      />
    </button>
  );
}
