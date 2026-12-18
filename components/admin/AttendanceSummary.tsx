import StatCard from '@/components/admin/StatCard';

export type AttendanceTotals = {
  parties: number;
  invited: number;
  saidYes: number;
  attendedConfirmed: number;
  attendedEstimated: number;
  attended: number;
  recordedParties: number;
  notRecordedParties: number;
  extraBeyondRsvp: number;
  giftTotal: number;
  giftParties: number;
  noteOnlyParties: number;
  averageGiftPerHead: number | null;
};

export type GroupRow = Omit<AttendanceTotals, 'averageGiftPerHead'> & { group: string };

export type AttendanceSummaries = {
  side: { totals: AttendanceTotals; byGroup: GroupRow[] };
  other: { totals: AttendanceTotals; byGroup: GroupRow[] };
  both: { totals: AttendanceTotals };
};

export const rupees = (amount: number) =>
  `Rs. ${Math.round(amount).toLocaleString('en-US')}`;

/** One row of cards: who came, what is still to record, and the gifts. */
export function AttendanceCards({ totals }: { totals: AttendanceTotals }) {
  const estimate = totals.attendedEstimated;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      <StatCard
        label="People who came"
        value={totals.attended}
        sub={estimate > 0 ? `${totals.attendedConfirmed} sure + ${estimate} estimated` : 'all counts are sure'}
        hint="The numbers entered under each guest. Estimated counts are included."
      />
      <StatCard
        label="Said yes"
        value={totals.saidYes}
        sub={`of ${totals.invited} invited`}
        hint="People who accepted the invitation"
      />
      <StatCard
        label="Still to record"
        value={totals.notRecordedParties}
        sub="invitations that said yes"
        hint="Invitations with a yes and no attended count entered yet"
      />
      <StatCard
        label="Came beyond RSVP"
        value={totals.extraBeyondRsvp}
        sub="more than said yes"
        hint="People counted above what the invitation said yes to"
      />
      <StatCard
        label="Gifts (Rs.)"
        value={Math.round(totals.giftTotal).toLocaleString('en-US')}
        sub={`${totals.giftParties} with an amount${totals.noteOnlyParties ? `, ${totals.noteOnlyParties} note only` : ''}`}
        hint="Total of the gift amounts entered"
      />
      <StatCard
        label="Average per head"
        value={totals.averageGiftPerHead === null ? '—' : Math.round(totals.averageGiftPerHead).toLocaleString('en-US')}
        sub="gifts ÷ people who came"
        hint="Gift total divided by the people who came"
      />
    </div>
  );
}

/** The side's numbers by group, so each row can be traced to the guests behind it. */
export function GroupTable({ rows, totals }: { rows: GroupRow[]; totals: AttendanceTotals }) {
  const cell = 'px-3 py-2 text-right font-stat';
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2 font-semibold">Group</th>
            <th className="px-3 py-2 font-semibold text-right">Invitations</th>
            <th className="px-3 py-2 font-semibold text-right">Said yes</th>
            <th className="px-3 py-2 font-semibold text-right">Came</th>
            <th className="px-3 py-2 font-semibold text-right">Estimated</th>
            <th className="px-3 py-2 font-semibold text-right">To record</th>
            <th className="px-3 py-2 font-semibold text-right">Gifts</th>
            <th className="px-3 py-2 font-semibold text-right">Gift total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row.group}>
              <td className="px-3 py-2 font-medium">{row.group}</td>
              <td className={cell}>{row.parties}</td>
              <td className={cell}>{row.saidYes}</td>
              <td className={cell}>{row.attended}</td>
              <td className={cell}>{row.attendedEstimated || '—'}</td>
              <td className={cell}>{row.notRecordedParties || '—'}</td>
              <td className={cell}>{row.giftParties || '—'}</td>
              <td className={cell}>{row.giftTotal ? Math.round(row.giftTotal).toLocaleString('en-US') : '—'}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-slate-300 font-semibold">
          <tr>
            <td className="px-3 py-2">Total</td>
            <td className={cell}>{totals.parties}</td>
            <td className={cell}>{totals.saidYes}</td>
            <td className={cell}>{totals.attended}</td>
            <td className={cell}>{totals.attendedEstimated || '—'}</td>
            <td className={cell}>{totals.notRecordedParties || '—'}</td>
            <td className={cell}>{totals.giftParties || '—'}</td>
            <td className={cell}>{Math.round(totals.giftTotal).toLocaleString('en-US')}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Your side, the other side and both sides, as the dashboard shows them. */
export default function AttendanceSummary({
  summaries,
  otherLabel,
}: {
  summaries: AttendanceSummaries;
  otherLabel: string;
}) {
  return (
    <>
      <div className="mb-5">
        <h3 className="text-sm font-semibold text-slate-500 mb-2">Your Party</h3>
        <AttendanceCards totals={summaries.side.totals} />
      </div>
      <div className="mb-5">
        <h3 className="text-sm font-semibold text-slate-500 mb-2">{otherLabel} Party</h3>
        <AttendanceCards totals={summaries.other.totals} />
      </div>
      <div className="mb-2">
        <h3 className="text-sm font-semibold text-slate-500 mb-2">Both Parties</h3>
        <AttendanceCards totals={summaries.both.totals} />
      </div>
    </>
  );
}
