import { NextRequest, NextResponse } from 'next/server';
import { deleteGiftEntry, updateGiftEntry } from '@/src/attendance/giftEntryRepo.js';
import { verifyCsrfToken } from '@/src/csrf.js';
import { getAdminSession, unauthorizedResponse } from '@/lib/adminGuard';
import { failureResponse, freshOverview, json, readEnvelope } from '@/lib/attendanceRoute';

type RouteContext = { params: Promise<{ entryId: string }> };

const notFound = () =>
  json({ success: false, reason: 'entry_not_found', message: 'That gift entry no longer exists.' }, 404);

/** Changes one gift envelope. Another side's envelope answers 404, like one that does not exist. */
export async function PUT(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const session = await getAdminSession();
  if (!session) return unauthorizedResponse();

  if (!verifyCsrfToken(request)) {
    return json({ success: false, reason: 'csrf_invalid', message: 'Invalid CSRF token.' }, 403);
  }

  const { entryId } = await context.params;
  const parsed = await readEnvelope(request, session.party);
  if (parsed.error) return parsed.error;

  try {
    if (!(await updateGiftEntry(session.party, entryId, parsed.value))) return notFound();
    return json({ success: true, ...(await freshOverview(session.party)) });
  } catch (error) {
    return failureResponse(error);
  }
}

/** Removes one gift envelope, and with it the people and gift it counted. */
export async function DELETE(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const session = await getAdminSession();
  if (!session) return unauthorizedResponse();

  if (!verifyCsrfToken(request)) {
    return json({ success: false, reason: 'csrf_invalid', message: 'Invalid CSRF token.' }, 403);
  }

  const { entryId } = await context.params;
  try {
    if (!(await deleteGiftEntry(session.party, entryId))) return notFound();
    return json({ success: true, ...(await freshOverview(session.party)) });
  } catch (error) {
    return failureResponse(error);
  }
}
