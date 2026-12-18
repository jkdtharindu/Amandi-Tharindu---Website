import { NextResponse } from 'next/server';
import { escapeCsvField } from '@/src/admin/guestQueries.js';
import { loadAttendanceOverview } from '@/src/attendance/loadAttendanceOverview.js';
import { getAdminSession, unauthorizedResponse } from '@/lib/adminGuard';

const COLUMNS = ['No', 'Given by', 'Group', 'People who arrived', 'Names', 'Gift amount', 'Gift note'];

type Entry = {
  no: number;
  giverName: string;
  groupName: string | null;
  giftAmount: number | null;
  giftNote: string;
  people: { name: string; isTyped: boolean }[];
};

/** The signed-in side's gift envelopes as a spreadsheet-friendly CSV, one row per envelope. */
export async function GET(): Promise<NextResponse> {
  const session = await getAdminSession();
  if (!session) return unauthorizedResponse();

  const { entries } = (await loadAttendanceOverview(session.party)) as { entries: Entry[] };
  const lines = entries.map((entry) =>
    [
      entry.no,
      entry.giverName,
      entry.groupName ?? 'Not on guest list',
      entry.people.length,
      entry.people.map((person) => (person.isTyped ? `${person.name} (typed)` : person.name)).join('; '),
      entry.giftAmount ?? '',
      entry.giftNote,
    ].map(escapeCsvField).join(',')
  );

  return new NextResponse([COLUMNS.join(','), ...lines].join('\n') + '\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="gift-envelopes-${session.party}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
