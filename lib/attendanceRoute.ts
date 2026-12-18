import { NextResponse } from 'next/server';
import { guestIsOnSide } from '@/src/admin/sideAccess.js';
import { validateGiftEntry } from '@/src/attendance/giftEntryValidation.js';
import { isMissingTable } from '@/src/attendance/giftEntryRepo.js';
import { loadAttendanceOverview } from '@/src/attendance/loadAttendanceOverview.js';

/** Shared by the add and edit routes: read the body, check it, and check the guest is on the signed-in side. */
export async function readEnvelope(request: Request, party: 'bride' | 'groom') {
  let body: Record<string, unknown> = {};
  try {
    body = await request.json();
  } catch {
    return { error: json({ success: false, reason: 'invalid_json', message: 'Invalid request body.' }, 400) };
  }

  const validation = validateGiftEntry(body);
  if (!validation.valid || !validation.value) {
    return {
      error: json(
        { success: false, reason: 'validation_failed', message: 'Please correct the highlighted fields.', errors: validation.errors },
        400
      ),
    };
  }

  const { guestId } = validation.value;
  if (guestId && !(await guestIsOnSide(guestId, party))) {
    return { error: json({ success: false, reason: 'guest_not_found', message: 'That guest no longer exists.' }, 404) };
  }
  return { value: validation.value };
}

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

/** The fresh envelopes, picker and totals, so the screen always matches the database. */
export async function freshOverview(party: 'bride' | 'groom') {
  const { entries, guests, summaries } = await loadAttendanceOverview(party);
  return { entries, guests, summaries };
}

/** Turns a repo failure into the reply the screen understands. */
export function failureResponse(error: unknown): NextResponse {
  const reason = (error as { reason?: string })?.reason;
  if (reason === 'already_counted') {
    return json({ success: false, reason, message: (error as Error).message }, 409);
  }
  if (reason === 'invalid_people') {
    return json({ success: false, reason, message: (error as Error).message }, 400);
  }
  if (isMissingTable(error)) {
    return json(
      { success: false, reason: 'needs_migration', message: 'The database needs its attendance update before this can be saved.' },
      503
    );
  }
  console.error('Saving a gift envelope failed:', error);
  return json({ success: false, reason: 'save_failed', message: 'Could not save. Nothing was changed.' }, 500);
}
