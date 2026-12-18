import { NextResponse } from 'next/server';
import { escapeCsvField } from '@/src/admin/guestQueries.js';
import { loadAttendanceOverview } from '@/src/attendance/loadAttendanceOverview.js';
import { getAdminSession, unauthorizedResponse } from '@/lib/adminGuard';

const COLUMNS = [
  'Group', 'Guest', 'Code', 'People invited', 'People who said yes', 'People who came',
  'Count is an estimate', 'Gift amount', 'Gift note', 'People',
];

/**
 * The signed-in side's attendance and gifts as a spreadsheet-friendly CSV, one row per
 * invitation. A blank "People who came" means not recorded yet; 0 means nobody came.
 */
export async function GET(): Promise<NextResponse> {
  const session = await getAdminSession();
  if (!session) return unauthorizedResponse();

  const { rows } = await loadAttendanceOverview(session.party);
  const lines = rows.map((row: {
    relationship: string; name: string; code: string; invited: number; saidYes: number;
    attendedCount: number | null; isEstimate: boolean; giftAmount: number | null; giftNote: string;
    members: { name: string }[];
  }) =>
    [
      row.relationship, row.name, row.code, row.invited, row.saidYes, row.attendedCount ?? '',
      row.attendedCount === null ? '' : row.isEstimate ? 'Yes' : 'No',
      row.giftAmount ?? '', row.giftNote, row.members.map((member) => member.name).join('; '),
    ].map(escapeCsvField).join(',')
  );

  return new NextResponse([COLUMNS.join(','), ...lines].join('\n') + '\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="attendance-and-gifts-${session.party}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
