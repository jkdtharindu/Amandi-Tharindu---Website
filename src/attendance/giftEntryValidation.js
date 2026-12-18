/**
 * Checks one gift envelope as the admin entered it. Pure, so the screen and the
 * route share the same rules.
 *
 *   guestId       a guest (party) from the list, or empty for someone not on it
 *   giverName     required only when no guest is picked
 *   inviteeIds    people from that guest's party who arrived
 *   typedNames    people who arrived but are not in the list; they count too
 *   giftAmount    blank = none recorded; commas and spaces are fine
 *   giftNote      a few words (a gift that was not money, a remark)
 */

export const MAX_NAME = 80;
export const MAX_NOTE = 200;
export const MAX_PEOPLE = 40;
export const MAX_GIFT_AMOUNT = 100_000_000;

const blank = (value) => value === undefined || value === null || String(value).trim() === '';

/**
 * @param {Record<string, any>} input
 * @returns {{ valid: boolean, errors: Record<string, string>, value?: { guestId: string | null, giverName: string, inviteeIds: string[], typedNames: string[], giftAmount: number | null, giftNote: string } }}
 */
export function validateGiftEntry(input = {}) {
  const errors = {};

  const guestId = blank(input.guestId) ? null : String(input.guestId);
  const giverName = typeof input.giverName === 'string' ? input.giverName.trim().replace(/\s+/g, ' ') : '';
  if (!guestId && !giverName) errors.giverName = 'Pick a guest from the list, or type the name of who gave it.';
  if (giverName.length > MAX_NAME) errors.giverName = `Keep the name under ${MAX_NAME} characters.`;

  let inviteeIds = [];
  if (input.inviteeIds !== undefined && input.inviteeIds !== null) {
    if (!Array.isArray(input.inviteeIds) || input.inviteeIds.some((id) => typeof id !== 'string' || !id)) {
      errors.inviteeIds = 'The people picked are not valid.';
    } else {
      inviteeIds = [...new Set(input.inviteeIds)];
      if (inviteeIds.length > 0 && !guestId) errors.inviteeIds = 'People can only be picked from a guest on the list.';
    }
  }

  let typedNames = [];
  if (input.typedNames !== undefined && input.typedNames !== null) {
    if (!Array.isArray(input.typedNames) || input.typedNames.some((name) => typeof name !== 'string')) {
      errors.typedNames = 'The typed names are not valid.';
    } else {
      const seen = new Set();
      for (const raw of input.typedNames) {
        const name = raw.trim().replace(/\s+/g, ' ');
        if (!name) continue;
        if (name.length > MAX_NAME) {
          errors.typedNames = `Keep each name under ${MAX_NAME} characters.`;
          break;
        }
        const key = name.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          typedNames.push(name);
        }
      }
    }
  }
  if (inviteeIds.length + typedNames.length > MAX_PEOPLE) errors.typedNames = `At most ${MAX_PEOPLE} people on one envelope.`;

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

  if (input.giftNote !== undefined && input.giftNote !== null && typeof input.giftNote !== 'string') {
    errors.giftNote = 'The note must be text.';
  }
  const giftNote = typeof input.giftNote === 'string' ? input.giftNote.trim() : '';
  if (giftNote.length > MAX_NOTE) errors.giftNote = `Keep the note under ${MAX_NOTE} characters.`;

  if (Object.keys(errors).length === 0 && inviteeIds.length + typedNames.length === 0 && giftAmount === null && !giftNote) {
    errors.people = 'Add at least one person who arrived, or a gift amount or note.';
  }

  if (Object.keys(errors).length > 0) return { valid: false, errors };
  return { valid: true, errors: {}, value: { guestId, giverName, inviteeIds, typedNames, giftAmount, giftNote } };
}
