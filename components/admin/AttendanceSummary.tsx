import StatCard from '@/components/admin/StatCard';

export type AttendanceTotals = {
  parties: number;
  invited: number;
  saidYes: number;
  envelopes: number;
  arrived: number;
  fromList: number;
  typedIn: number;
  notYetMarked: number;
  cameWithoutYes: number;
  giftTotal: number;
  giftEnvelopes: number;
  averagePerHead: number | null;
};

export type GroupRow = Omit<AttendanceTotals, 'averagePerHead'> & { group: string };

export type AttendanceSummaries = {
  side: { totals: AttendanceTotals; byGroup: GroupRow[] };
  other: { totals: AttendanceTotals; byGroup: GroupRow[] };
  both: { totals: AttendanceTotals };
};

export const rupees = (amount: number) => `Rs. ${Math.round(amount).toLocaleString('en-US')}`;
const number = (amount: number) => Math.round(amount).toLocaleString('en-US');

/** One row of cards, all added up from the gift envelopes. */
export function AttendanceCards({ totals }: { totals: AttendanceTotals }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      <StatCard
        label="Gift envelopes"
        value={totals.envelopes}
        sub={`${totals.giftEnvelopes} with an amount`}
        hint="Envelopes added so far"
      />
      <StatCard
        label="People arrived"
        value={totals.arrived}
        sub={`${totals.fromList} from the list + ${totals.typedIn} typed in`}
        hint={`The final count. ${totals.cameWithoutYes} of them had not said yes.`}
      />
      <StatCard
        label="Said yes"
        value={totals.saidYes}
        sub={`of ${totals.invited} invited`}
        hint="People who accepted the invitation"
      />
      <StatCard
        label="Said yes, not marked"
        value={totals.notYetMarked}
        sub="not on any envelope yet"
        hint="People who said yes and are not ticked as arrived on any envelope"
      />
      <StatCard
        label="Gifts (Rs.)"
        value={number(totals.giftTotal)}
        sub="total of all envelopes"
        hint="Total of the gift amounts entered"
      />
      <StatCard
        label="Average per head"
        value={totals.averagePerHead === null ? '—' : number(totals.averagePerHead)}
        sub="gifts ÷ people arrived"
        hint="Gift total divided by the people who arrived"
      />
    </div>
  );
}

/** The side's numbers by group, so each row can be traced back to its envelopes. */
export function GroupTable({ rows, totals }: { rows: GroupRow[]; totals: AttendanceTotals }) {
  const cell = 'px-3 py-2 text-right font-stat';
  const dash = (value: number) => (value ? number(value) : '—');
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2 font-semibold">Group</th>
            <th className="px-3 py-2 font-semibold text-right">Invitations</th>
            <th className="px-3 py-2 font-semibold text-right">Said yes</th>
            <th className="px-3 py-2 font-semibold text-right">Arrived</th>
            <th className="px-3 py-2 font-semibold text-right">Not marked</th>
            <th className="px-3 py-2 font-semibold text-right">Envelopes</th>
            <th className="px-3 py-2 font-semibold text-right">Gift total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row.group}>
              <td className="px-3 py-2 font-medium">{row.group}</td>
              <td className={cell}>{dash(row.parties)}</td>
              <td className={cell}>{dash(row.saidYes)}</td>
              <td className={cell}>{dash(row.arrived)}</td>
              <td className={cell}>{dash(row.notYetMarked)}</td>
              <td className={cell}>{dash(row.envelopes)}</td>
              <td className={cell}>{dash(row.giftTotal)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-slate-300 font-semibold">
          <tr>
            <td className="px-3 py-2">Total</td>
            <td className={cell}>{number(totals.parties)}</td>
            <td className={cell}>{number(totals.saidYes)}</td>
            <td className={cell}>{number(totals.arrived)}</td>
            <td className={cell}>{number(totals.notYetMarked)}</td>
            <td className={cell}>{number(totals.envelopes)}</td>
            <td className={cell}>{number(totals.giftTotal)}</td>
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
