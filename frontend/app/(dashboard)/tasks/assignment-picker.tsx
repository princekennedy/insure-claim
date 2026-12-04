'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { getTaskOfficers } from '@/lib/services/tasks';
import type { TaskOfficer } from '@/lib/types/task';
import styles from './tasks.module.css';

export function matchingReviewers(currentUser: TaskOfficer, officers: TaskOfficer[], query: string): TaskOfficer[] {
  const search = query.trim().toLowerCase();
  return [currentUser, ...officers.filter((officer) => officer.id !== currentUser.id)]
    .filter((user) => user.fullName.toLowerCase().includes(search));
}

export function AssignmentPicker({ label, currentUser, includeOfficers, onAssign }: {
  label: string;
  currentUser: TaskOfficer;
  includeOfficers: boolean;
  onAssign: (user: TaskOfficer) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [officers, setOfficers] = useState<TaskOfficer[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();

  useEffect(() => {
    if (!open || !includeOfficers) return;
    let active = true;
    getTaskOfficers()
      .then((users) => { if (active) { setOfficers(users); setLoading(false); } })
      .catch((err: unknown) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load officers.');
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [open, includeOfficers, attempt]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const candidates = matchingReviewers(currentUser, officers, query);

  async function assign(user: TaskOfficer) {
    setPending(true);
    setActionError('');
    try {
      await onAssign(user);
      setOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to assign this task.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={styles.assignmentPicker} onKeyDown={(event) => {
      if (event.key === 'Escape' && !pending) {
        setOpen(false);
        buttonRef.current?.focus();
        event.stopPropagation();
      }
    }}>
      <button ref={buttonRef} type="button" className={styles.unassignedButton} aria-expanded={open}
        aria-label={`Assign ${label}`} disabled={pending}
        onClick={() => {
          setOpen(!open);
          setLoadError('');
          setActionError('');
          if (!open && includeOfficers) setLoading(true);
        }}>
        Unassigned <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className={styles.assignmentDropdown}>
          <label className={styles.srOnly} htmlFor={inputId}>Search reviewers for {label}</label>
          <input ref={inputRef} id={inputId} type="search" value={query}
            onChange={(event) => setQuery(event.target.value)} placeholder="Search users"
            disabled={pending} autoComplete="off" />
          {loading && <p role="status">Loading officers...</p>}
          {loadError && <p className={styles.actionError} role="alert">{loadError}{' '}
            <button type="button" disabled={pending} onClick={() => { setLoadError(''); setLoading(true); setAttempt((value) => value + 1); }}>Retry loading officers</button>
          </p>}
          {actionError && <p className={styles.actionError} role="alert">{actionError} Refresh the queue if the assignment has changed.</p>}
          <ul className={styles.assignmentOptions} aria-label={`Available reviewers for ${label}`}>
            {candidates.map((user) => (
              <li key={user.id}>
                <button type="button" disabled={pending} onClick={() => void assign(user)}>
                  {user.fullName}{user.id === currentUser.id ? ' (you)' : ''}
                </button>
              </li>
            ))}
          </ul>
          {!loading && candidates.length === 0 && <p role="status">No matching users.</p>}
          {pending && <p role="status">Assigning task...</p>}
        </div>
      )}
    </div>
  );
}
