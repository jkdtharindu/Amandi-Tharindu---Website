import { NextRequest, NextResponse } from 'next/server';
import { guestIsOnSide } from '@/src/admin/sideAccess.js';
import { validateAttendanceInput } from '@/src/attendance/attendanceValidation.js';
import { isMissingTable, saveGuestAttendance } from '@/src/attendance/attendanceRepo.js';
import { loadAttendanceOverview } from '@/src/attendance/loadAttendanceOverview.js';
import { verifyCsrfToken } from '@/src/csrf.js';
import { getAdminSession, unauthorizedResponse } from '@/lib/adminGuard';

type RouteContext = { params: Promise<{ guestId: string }> };

/**
 * Saves one invitation's attendance and gift: how many came (and whether that is an
 * estimate), the gift amount and a note. All blank removes the record. The signed-in
 * side's guests only; the other side's ids answer 404 like ids that do not exist.
 * Replies with the fresh summaries so the screen's totals match the database.
 */
export async function PUT(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const session = await getAdminSession();
  if (!session) return unauthorizedResponse();

  if (!verifyCsrfToken(request)) {
    return NextResponse.json(
      { success: false, reason: 'csrf_invalid', message: 'Invalid CSRF token.' },
      { status: 403 }
    );
  }

  const { guestId } = await context.params;
  if (!(await guestIsOnSide(guestId, session.party))) {
    return NextResponse.json(
      { success: false, reason: 'guest_not_found', message: 'That guest no longer exists.' },
      { status: 404 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, reason: 'invalid_json', message: 'Invalid request body.' },
      { status: 400 }
    );
  }

  const validation = validateAttendanceInput(body);
  if (!validation.valid || !validation.value) {
    return NextResponse.json(
      {
        success: false,
        reason: 'validation_failed',
        message: 'Please correct the highlighted fields.',
        errors: validation.errors,
      },
      { status: 400 }
    );
  }

  try {
    const attendance = await saveGuestAttendance(guestId, validation.value);
    const { summaries } = await loadAttendanceOverview(session.party);
    return NextResponse.json({ success: true, attendance, summaries });
  } catch (error) {
    if (isMissingTable(error)) {
      return NextResponse.json(
        {
          success: false,
          reason: 'needs_migration',
          message: 'The database needs its attendance update before this can be saved.',
        },
        { status: 503 }
      );
    }
    console.error('Saving attendance failed:', error);
    return NextResponse.json(
      { success: false, reason: 'save_failed', message: 'Could not save. Nothing was changed.' },
      { status: 500 }
    );
  }
}
