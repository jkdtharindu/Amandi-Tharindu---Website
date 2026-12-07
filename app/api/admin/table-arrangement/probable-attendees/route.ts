import { NextRequest, NextResponse } from 'next/server';
import {
  setProbableAttendeeTotal,
  isUserFacingError,
} from '@/src/table-arrangement/tableArrangementRepo.js';
import { verifyCsrfToken } from '@/src/csrf.js';
import { getAdminSession, unauthorizedResponse } from '@/lib/adminGuard';

/** Sets how many people are estimated to attend: the ProbableAttendee buffer (P1-16). */
export async function PUT(request: NextRequest): Promise<NextResponse> {
  if (!(await getAdminSession())) return unauthorizedResponse();

  if (!verifyCsrfToken(request)) {
    return NextResponse.json(
      { success: false, reason: 'csrf_invalid', message: 'Invalid CSRF token.' },
      { status: 403 }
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

  const { count } = body as { count?: number };

  try {
    const summary = await setProbableAttendeeTotal(count);
    return NextResponse.json({ success: true, summary });
  } catch (error) {
    // "Cannot reduce below the number already seated" is the whole point of
    // the rejection, so it must survive (Next Action 34).
    if (isUserFacingError(error)) {
      return NextResponse.json({ success: false, message: (error as Error).message }, { status: 400 });
    }
    console.error('Failed to set the probable-attendee buffer:', error);
    return NextResponse.json(
      { success: false, message: 'Could not update the buffer. Please try again.' },
      { status: 500 }
    );
  }
}
