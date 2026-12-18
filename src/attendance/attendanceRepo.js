import { query } from '../db.js';
import { guestStore } from '../data/guestStore.js';
import { attendanceRecords } from '../data/attendanceStore.js';
import { isEmptyAttendance } from './attendanceValidation.js';

/**
 * Saved attendance and gifts, one record per invitation (migration 042). Admin
 * only: no guest page reads this. `numeric` columns come back from `pg` as text,
 * so mapRow turns the amount into a number.
 */

const dbEnabled = () => Boolean(process.env.DATABASE_URL);

// Postgres undefined_table: migration 042 has not been run yet.
const UNDEFINED_TABLE = '42P01';

export const isMissingTable = (error) => error?.code === UNDEFINED_TABLE;

const sideOf = (guest) => guest.assignedToParty ?? 'bride';

function mapRow(row) {
  return {
    guestId: row.guest_id,
    attendedCount: row.attended_count,
    isEstimate: row.count_is_estimate,
    giftAmount: row.gift_amount === null || row.gift_amount === undefined ? null : Number(row.gift_amount),
    giftNote: row.gift_note ?? '',
    updatedAt: row.updated_at,
  };
}

/**
 * One side's saved records (removed guests left out).
 * `ready` is false while the migration has not been run, so the page can say so
 * instead of failing; any other database error is thrown.
 */
export async function listAttendanceByParty(party) {
  if (!dbEnabled()) {
    const ids = new Set(guestStore.filter((guest) => sideOf(guest) === party && !guest.isDeleted).map((guest) => guest.id));
    return { ready: true, records: attendanceRecords.filter((record) => ids.has(record.guestId)).map((record) => ({ ...record })) };
  }

  try {
    const { rows } = await query(
      `SELECT a.* FROM guest_attendance a JOIN guests g ON g.id = a.guest_id
       WHERE g.assigned_to_party = $1 AND g.is_deleted = false`,
      [party]
    );
    return { ready: true, records: rows.map(mapRow) };
  } catch (error) {
    if (isMissingTable(error)) return { ready: false, records: [] };
    throw error;
  }
}

/**
 * Saves one invitation's record, or removes it when everything is blank.
 * The caller has already checked the guest belongs to the signed-in side.
 * Returns the saved record, or null when it was cleared.
 *
 * @param {string} guestId
 * @param {{ attendedCount: number | null, isEstimate: boolean, giftAmount: number | null, giftNote: string }} value
 */
export async function saveGuestAttendance(guestId, value) {
  if (!dbEnabled()) {
    const index = attendanceRecords.findIndex((record) => record.guestId === guestId);
    if (isEmptyAttendance(value)) {
      if (index >= 0) attendanceRecords.splice(index, 1);
      return null;
    }
    const record = { guestId, ...value, updatedAt: new Date().toISOString() };
    if (index >= 0) attendanceRecords[index] = record;
    else attendanceRecords.push(record);
    return { ...record };
  }

  if (isEmptyAttendance(value)) {
    await query('DELETE FROM guest_attendance WHERE guest_id = $1', [guestId]);
    return null;
  }

  const { rows } = await query(
    `INSERT INTO guest_attendance (guest_id, attended_count, count_is_estimate, gift_amount, gift_note)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (guest_id) DO UPDATE
       SET attended_count = EXCLUDED.attended_count,
           count_is_estimate = EXCLUDED.count_is_estimate,
           gift_amount = EXCLUDED.gift_amount,
           gift_note = EXCLUDED.gift_note,
           updated_at = now()
     RETURNING *`,
    [guestId, value.attendedCount, value.isEstimate, value.giftAmount, value.giftNote]
  );
  return mapRow(rows[0]);
}
