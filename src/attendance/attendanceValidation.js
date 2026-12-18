/**
 * Checks what an admin typed for one invitation on the Attendance page.
 * Pure and browser-safe, so the screen and the route share one set of rules.
 *
 *   attendedCount  blank = not recorded yet; 0 = nobody came; otherwise a whole number
 *   isEstimate     "we are not sure of the exact number"; meaningless without a count
 *   giftAmount     blank = none recorded; otherwise money, 2 decimals at most ("10,000" is fine)
 *   giftNote       a few words, for a gift that was not money or a remark on the amount
 */

export const MAX_ATTENDED = 200;
export const MAX_GIFT_AMOUNT = 100_000_000;
export const MAX_GIFT_NOTE = 200;

const blank = (value) => value === undefined || value === null || String(value).trim() === '';

/**
 * @param {Record<string, unknown>} input
 * @returns {{ valid: boolean, errors: Record<string, string>, value?: { attendedCount: number | null, isEstimate: boolean, giftAmount: number | null, giftNote: string } }}
 */
export function validateAttendanceInput(input = {}) {
  const errors = {};

  let attendedCount = null;
  if (!blank(input.attendedCount)) {
    const number = Number(String(input.attendedCount).trim());
    if (!Number.isInteger(number) || number < 0 || number > MAX_ATTENDED) {
      errors.attendedCount = `Enter a whole number from 0 to ${MAX_ATTENDED}, or leave it blank.`;
    } else {
      attendedCount = number;
    }
  }

  let giftAmount = null;
  if (!blank(input.giftAmount)) {
    const number = typeof input.giftAmount === 'number'
      ? input.giftAmount
      : Number(String(input.giftAmount).replace(/[,\s]/g, ''));
    if (!Number.isFinite(number) || number < 0 || number > MAX_GIFT_AMOUNT) {
      errors.giftAmount = 'Enter the amount as a number, or leave it blank.';
    } else {
      giftAmount = Math.round(number * 100) / 100;
    }
  }

  const giftNote = typeof input.giftNote === 'string' ? input.giftNote.trim() : '';
  if (giftNote.length > MAX_GIFT_NOTE) errors.giftNote = `Keep the note under ${MAX_GIFT_NOTE} characters.`;
  if (input.giftNote !== undefined && input.giftNote !== null && typeof input.giftNote !== 'string') {
    errors.giftNote = 'The note must be text.';
  }

  if (input.isEstimate !== undefined && input.isEstimate !== null && typeof input.isEstimate !== 'boolean') {
    errors.isEstimate = 'Estimate must be true or false.';
  }

  if (Object.keys(errors).length > 0) return { valid: false, errors };

  return {
    valid: true,
    errors: {},
    value: {
      attendedCount,
      // An estimate of nothing means nothing: it is dropped when no count is recorded.
      isEstimate: attendedCount !== null && input.isEstimate === true,
      giftAmount,
      giftNote,
    },
  };
}

/** True when nothing is recorded, so saving should remove the row rather than keep an empty one. */
export function isEmptyAttendance(value) {
  return value.attendedCount === null && value.giftAmount === null && value.giftNote === '';
}
