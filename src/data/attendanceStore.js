/**
 * In-memory attendance records, used when DATABASE_URL is unset. Shape matches
 * attendanceRepo's mapRow() output (camelCase).
 */
// globalThis-backed -- see MEMORY.md's 2026-09-12 entry for why.
export const attendanceRecords = (globalThis.__attendanceRecords ??= []);
