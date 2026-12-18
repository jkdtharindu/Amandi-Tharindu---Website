import AdminNav from '@/components/admin/AdminNav';
import AttendanceManager, { type Entry, type GuestOption } from '@/components/admin/AttendanceManager';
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
    entries: Entry[];
    guests: GuestOption[];
  };

  return (
    <>
      <AdminNav email={session.email} />

      <main className="max-w-6xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold mb-1">Attendance and gifts</h1>
        <p className="text-sm text-slate-500 mb-6">
          Add one entry for each gift envelope you receive: who gave it, who arrived with it, and the amount.
          The final count of people and the gift total are added up from your entries.
        </p>
        <AttendanceManager
          initial={{ entries: overview.entries, guests: overview.guests, summaries: overview.summaries }}
          otherLabel={session.party === 'bride' ? 'Groom' : 'Bride'}
          ready={overview.ready}
        />
      </main>
    </>
  );
}
