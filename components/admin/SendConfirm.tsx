'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  PROGRESS_MS,
  clearPending,
  parsePending,
  readPendingRaw,
  subscribePending,
} from '@/src/messaging/pendingSend.js';

export type SentConfirmation = { guestId: string; eventName: string };

type Pending = SentConfirmation & { guestName: string; label: string; startedAt: number };

type Props = {
  party: 'bride' | 'groom';
  /** Called after "Yes, sent" has been saved as a tick. */
  onConfirmed: (sent: SentConfirmation) => void;
};

/**
 * The full-window "did you send it?" pop-up (PRD §26). It appears after Open in
 * WhatsApp or Copy message, and stays (through refreshes) until answered.
 */
export default function SendConfirm({ party, onConfirmed }: Props) {
  const raw = useSyncExternalStore(
    subscribePending,
    () => readPendingRaw(party),
    () => null
  );
  const pending = parsePending(raw) as Pending | null;
  if (!pending) return null;
  return <ConfirmDialog key={raw} pending={pending} party={party} onConfirmed={onConfirmed} />;
}

function ConfirmDialog({ pending, party, onConfirmed }: Props & { pending: Pending }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // showModal() blocks the page behind, including keyboard focus.
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
    const wait = Math.max(0, pending.startedAt + PROGRESS_MS - Date.now());
    const timer = setTimeout(() => setAsking(true), wait);
    return () => clearTimeout(timer);
  }, [pending.startedAt]);

  async function confirmSent() {
    setSaving(true);
    setError('');
    try {
      const { token } = await (await fetch('/api/csrf')).json();
      const res = await fetch('/api/admin/messages/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': token },
        body: JSON.stringify({ guestId: pending.guestId, eventName: pending.eventName, isCompleted: true }),
      });
      // 404: the guest was removed since, so there is nothing left to tick.
      if (res.status === 404) return clearPending(party);
      if (!res.ok) throw new Error();
      onConfirmed({ guestId: pending.guestId, eventName: pending.eventName });
      clearPending(party);
    } catch {
      setError('Could not save the tick. Try again.');
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="send-confirm-title"
      // Escape must not dismiss it, nor close the window underneath.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onCancel={(event) => event.preventDefault()}
      onClose={() => dialogRef.current?.showModal()}
      onClick={(event) => event.stopPropagation()}
      className="m-0 h-dvh w-screen max-h-none max-w-none border-0 bg-white p-6 text-slate-900"
    >
      <div className="flex h-full flex-col items-center justify-center text-center">
        {!asking ? (
          <div role="status">
            <div
              className="mx-auto mb-6 h-16 w-16 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-600"
              aria-hidden="true"
            />
            <h2 id="send-confirm-title" className="text-xl font-semibold">
              Messaging in progress…
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              {pending.label} to {pending.guestName}
            </p>
          </div>
        ) : (
          <div className="max-w-sm">
            <h2 id="send-confirm-title" className="text-xl font-semibold">
              Did you send the message?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {pending.label} to <strong>{pending.guestName}</strong>
            </p>
            {error && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={confirmSent}
                disabled={saving}
                className="px-5 py-3 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Yes, sent'}
              </button>
              <button
                type="button"
                onClick={() => clearPending(party)}
                disabled={saving}
                className="px-5 py-3 rounded-lg border border-slate-300 text-sm font-semibold hover:bg-slate-100 disabled:opacity-50"
              >
                Not yet
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
