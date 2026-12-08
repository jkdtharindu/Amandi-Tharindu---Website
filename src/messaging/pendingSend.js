// A send waiting for "did you send it?" (PRD §26). Kept in this device's storage,
// not the database, so it survives a refresh or a phone dropping the tab while the
// admin is in WhatsApp. Each side has its own, in case both use one device.

export const PROGRESS_MS = 3000;

const keyFor = (party) => `pending-send:${party}`;
const listeners = new Set();
// Used when the browser refuses storage (private mode, storage full).
const memory = new Map();

export function readPendingRaw(party) {
  if (memory.has(party)) return memory.get(party);
  try {
    return globalThis.localStorage?.getItem(keyFor(party)) ?? null;
  } catch {
    return null;
  }
}

export function parsePending(raw) {
  try {
    const value = JSON.parse(raw);
    return value && value.guestId && value.eventName ? value : null;
  } catch {
    return null;
  }
}

export function savePending(party, send) {
  const raw = JSON.stringify({ ...send, startedAt: Date.now() });
  try {
    globalThis.localStorage.setItem(keyFor(party), raw);
    memory.delete(party);
  } catch {
    memory.set(party, raw);
  }
  listeners.forEach((listener) => listener());
}

export function clearPending(party) {
  memory.delete(party);
  try {
    globalThis.localStorage?.removeItem(keyFor(party));
  } catch {
    // Nothing was stored there.
  }
  listeners.forEach((listener) => listener());
}

/** Calls the listener when the pending send changes, in this tab or another. */
export function subscribePending(listener) {
  listeners.add(listener);
  globalThis.window?.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    globalThis.window?.removeEventListener('storage', listener);
  };
}

/**
 * Opens WhatsApp in a new tab and says whether it opened. window.open() with
 * "noopener" always returns null, so the opener is cut by hand instead.
 */
export function openInNewTab(url) {
  const opened = window.open(url, '_blank');
  if (!opened) return false;
  opened.opener = null;
  return true;
}
