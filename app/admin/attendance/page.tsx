import AdminNav from '@/components/admin/AdminNav';
import AttendanceManager, { type AttendanceRow } from '@/components/admin/AttendanceManager';
import type { AttendanceSummaries } from '@/components/admin/AttendanceSummary';
import { requireAdminPage } from '@/lib/adminGuard';
import { loadAttendanceOverview } from '@/src/attendance/loadAttendanceOverview.js';

// Always read live numbers, like the dashboard.
export const dynamic = 'force-dynamic';

export default async function AdminAttendancePage() {
  const session = await requireAdminPage();
  const overview = (await loadAttendanceOverview(session.party)) as {
    ready: boolean;
    summaries: AttendanceSummaries;
    rows: AttendanceRow[];
  };
  const groups = [...new Set(overview.rows.map((row) => row.relationship))].sort();

  return (
    <>
      <AdminNav email={session.email} />

      <main className="max-w-6xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold mb-1">Attendance and gifts</h1>
        <p className="text-sm text-slate-500 mb-6">
          Under each guest, enter how many people actually came and the gift they gave. If you are
          not sure of the number, tick &quot;estimate&quot;. Everything here adds up into the totals above.
        </p>
        <AttendanceManager
          initialRows={overview.rows}
          initialSummaries={overview.summaries}
          groups={groups}
          otherLabel={session.party === 'bride' ? 'Groom' : 'Bride'}
          ready={overview.ready}
        />
      </main>
    </>
  );
}
