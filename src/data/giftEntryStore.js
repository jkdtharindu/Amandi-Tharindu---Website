/**
 * In-memory gift envelopes, used when DATABASE_URL is unset. Shape matches
 * giftEntryRepo's internal records (camelCase, people embedded).
 */
// globalThis-backed -- see MEMORY.md's 2026-09-12 entry for why.
export const giftEntries = (globalThis.__giftEntries ??= []);
