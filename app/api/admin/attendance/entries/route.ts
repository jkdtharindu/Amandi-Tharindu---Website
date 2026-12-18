import { NextRequest, NextResponse } from 'next/server';
import { createGiftEntry } from '@/src/attendance/giftEntryRepo.js';
import { verifyCsrfToken } from '@/src/csrf.js';
import { getAdminSession, unauthorizedResponse } from '@/lib/adminGuard';
import { failureResponse, freshOverview, json, readEnvelope } from '@/lib/attendanceRoute';

/**
 * Adds one gift envelope: who gave it (a guest from the list or a typed name), the people
 * who arrived with it (listed people and/or typed names) and the gift. Everything on the
 * Attendance page is added up from these. Recorded under the signed-in side only.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await getAdminSession();
  if (!session) return unauthorizedResponse();

  if (!verifyCsrfToken(request)) {
    return json({ success: false, reason: 'csrf_invalid', message: 'Invalid CSRF token.' }, 403);
  }

  const parsed = await readEnvelope(request, session.party);
  if (parsed.error) return parsed.error;

  try {
    const id = await createGiftEntry(session.party, parsed.value);
    return json({ success: true, id, ...(await freshOverview(session.party)) });
  } catch (error) {
    return failureResponse(error);
  }
}
