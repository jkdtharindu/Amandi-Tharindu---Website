'use client';

import { useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/Toast';
import AttendanceSummary, { GroupTable, type AttendanceSummaries } from '@/components/admin/AttendanceSummary';

export type AttendanceRow = {
  id: string;
  name: string;
  code: string;
  relationship: string;
  rsvpStatus: string;
  invited: number;
  saidYes: number;
  members: { id: string; name: string; rsvpStatus: string }[];
  attendedCount: number | null;
  isEstimate: boolean;
  giftAmount: number | null;
  giftNote: string;
};

type Draft = { count: string; estimate: boolean; amount: string; note: string };

const toDraft = (row: AttendanceRow): Draft => ({
  count: row.attendedCount === null ? '' : String(row.attendedCount),
  estimate: row.isEstimate,
  amount: row.giftAmount === null ? '' : String(row.giftAmount),
  note: row.giftNote,
});

const same = (a: Draft, b: Draft) =>
  a.count.trim() === b.count.trim() && a.estimate === b.estimate && a.amount.trim() === b.amount.trim() && a.note.trim() === b.note.trim();

const DOT: Record<string, string> = {
  accepted: 'bg-emerald-500',
  declined: 'bg-rose-400',
  pending: 'bg-slate-300',
};

const VIEWS = [
  { value: 'all', label: 'All invitations' },
  { value: 'torecord', label: 'Said yes, not recorded yet' },
  { value: 'recorded', label: 'Recorded' },
  { value: 'estimate', label: 'Estimated counts' },
  { value: 'gift', label: 'Gift entered' },
  { value: 'came-nogift', label: 'Came, no gift entered' },
];

export default function AttendanceManager({
  initialRows,
  initialSummaries,
  groups,
  otherLabel,
  ready,
}: {
  initialRows: AttendanceRow[];
  initialSummaries: AttendanceSummaries;
  groups: string[];
  otherLabel: string;
  ready: boolean;
}) {
  const showToast = useToast();
  const [saved, setSaved] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(initialRows.map((row) => [row.id, toDraft(row)]))
  );
  const [drafts, setDrafts] = useState<Record<string, Draft>>(saved);
  const [summaries, setSummaries] = useState(initialSummaries);
  const [errors, setErrors] = useState<Record<string, Record<string, string>>>({});
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [csrfToken, setCsrfToken] = useState('');
  const [group, setGroup] = useState('all');
  const [view, setView] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    fetch('/api/csrf')
      .then((res) => res.json())
      .then((data) => setCsrfToken(data.token))
      .catch(() => showToast({ kind: 'error', text: 'Could not reach the server.' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dirtyIds = useMemo(
    () => initialRows.filter((row) => !same(drafts[row.id], saved[row.id])).map((row) => row.id),
    [initialRows, drafts, saved]
  );

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return initialRows.filter((row) => {
      if (group !== 'all' && row.relationship !== group) return false;
      if (needle && !`${row.name} ${row.code} ${row.members.map((m) => m.name).join(' ')}`.toLowerCase().includes(needle)) return false;
      const draft = saved[row.id];
      const came = draft.count.trim() !== '' ? Number(draft.count) : null;
      if (view === 'torecord') return came === null && row.saidYes > 0;
      if (view === 'recorded') return came !== null;
      if (view === 'estimate') return came !== null && draft.estimate;
      if (view === 'gift') return draft.amount.trim() !== '' || draft.note.trim() !== '';
      if (view === 'came-nogift') return came !== null && came > 0 && draft.amount.trim() === '' && draft.note.trim() === '';
      return true;
    });
  }, [initialRows, saved, group, view, search]);

  function edit(id: string, patch: Partial<Draft>) {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
    setErrors((current) => (current[id] ? { ...current, [id]: {} } : current));
  }

  async function save(id: string): Promise<boolean> {
    const draft = drafts[id];
    setBusyIds((current) => new Set(current).add(id));
    try {
      const res = await fetch('/api/admin/attendance/' + id, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
        body: JSON.stringify({
          attendedCount: draft.count,
          isEstimate: draft.estimate,
          giftAmount: draft.amount,
          giftNote: draft.note,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.errors) setErrors((current) => ({ ...current, [id]: data.errors }));
        showToast({ kind: 'error', text: data.message || 'Could not save.' });
        return false;
      }
      const record = data.attendance;
      const next: Draft = record
        ? {
            count: record.attendedCount === null ? '' : String(record.attendedCount),
            estimate: record.isEstimate,
            amount: record.giftAmount === null ? '' : String(record.giftAmount),
            note: record.giftNote ?? '',
          }
        : { count: '', estimate: false, amount: '', note: '' };
      setSaved((current) => ({ ...current, [id]: next }));
      setDrafts((current) => ({ ...current, [id]: next }));
      setSummaries(data.summaries);
      return true;
    } catch {
      showToast({ kind: 'error', text: 'Could not reach the server.' });
      return false;
    } finally {
      setBusyIds((current) => {
        const rest = new Set(current);
        rest.delete(id);
        return rest;
      });
    }
  }

  async function saveAll() {
    let ok = 0;
    for (const id of dirtyIds) if (await save(id)) ok += 1;
    if (ok > 0) showToast({ kind: 'ok', text: `Saved ${ok} invitation${ok === 1 ? '' : 's'}.` });
  }

  const input = 'w-full rounded-md border border-slate-300 px-2 py-1 text-sm';

  return (
    <div>
      <AttendanceSummary summaries={summaries} otherLabel={otherLabel} />

      <section className="bg-white rounded-xl border border-slate-200 p-4 mt-6 mb-6">
        <h2 className="text-lg font-semibold mb-2">By group (Your Party)</h2>
        <GroupTable rows={summaries.side.byGroup} totals={summaries.side.totals} />
      </section>

      {!ready && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          The database needs its attendance update before numbers can be saved. Ask the site owner to run it.
        </p>
      )}

      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-slate-500">
          Search
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, code or person"
            className="mt-1 block rounded-md border border-slate-300 px-2 py-1.5 text-sm font-normal text-slate-900" />
        </label>
        <label className="text-xs font-semibold text-slate-500">
          Group
          <select value={group} onChange={(e) => setGroup(e.target.value)}
            className="mt-1 block rounded-md border border-slate-300 px-2 py-1.5 text-sm font-normal text-slate-900">
            <option value="all">All groups</option>
            {groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-500">
          Show
          <select value={view} onChange={(e) => setView(e.target.value)}
            className="mt-1 block rounded-md border border-slate-300 px-2 py-1.5 text-sm font-normal text-slate-900">
            {VIEWS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
          </select>
        </label>
        <div className="ml-auto flex items-center gap-2">
          {/* A file download, not a page: the Link component does not apply. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/api/admin/attendance/export"
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-semibold hover:bg-slate-100">
            Export CSV
          </a>
          <button type="button" onClick={saveAll} disabled={dirtyIds.length === 0 || !csrfToken || busyIds.size > 0}
            className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50">
            {dirtyIds.length > 0 ? `Save ${dirtyIds.length} change${dirtyIds.length === 1 ? '' : 's'}` : 'All saved'}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Guest</th>
                <th className="px-3 py-3 font-semibold">Said yes</th>
                <th className="px-3 py-3 font-semibold w-28">People who came</th>
                <th className="px-3 py-3 font-semibold">Not sure</th>
                <th className="px-3 py-3 font-semibold w-36">Gift (Rs.)</th>
                <th className="px-3 py-3 font-semibold w-56">Gift note</th>
                <th className="px-3 py-3"><span className="sr-only">Save</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((row) => {
                const draft = drafts[row.id];
                const dirty = !same(draft, saved[row.id]);
                const rowErrors = errors[row.id] ?? {};
                return (
                  <tr key={row.id} className={dirty ? 'bg-amber-50/60' : 'hover:bg-slate-50'}>
                    <td className="px-4 py-3 align-top">
                      <div className="font-medium">{row.name}</div>
                      <div className="text-xs text-slate-500">
                        <span className="font-mono">{row.code}</span> · {row.relationship}
                      </div>
                      {row.members.length > 0 && (
                        <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                          {row.members.map((member) => (
                            <li key={member.id} className="flex items-center gap-1.5">
                              <span className={`inline-block h-2 w-2 rounded-full ${DOT[member.rsvpStatus] ?? DOT.pending}`} aria-hidden="true" />
                              {member.name}
                              <span className="sr-only"> ({member.rsvpStatus})</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="px-3 py-3 align-top font-stat whitespace-nowrap">
                      {row.saidYes} <span className="text-slate-400">of {row.invited}</span>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <input type="number" min={0} max={200} inputMode="numeric" value={draft.count}
                        aria-label={`People who came from ${row.name}`}
                        onChange={(e) => edit(row.id, { count: e.target.value })}
                        className={input} />
                      {rowErrors.attendedCount && <p className="mt-1 text-xs text-red-700">{rowErrors.attendedCount}</p>}
                      {row.saidYes > 0 && (
                        <button type="button" onClick={() => edit(row.id, { count: String(row.saidYes) })}
                          className="mt-1 text-xs text-slate-500 underline hover:text-slate-800">
                          all {row.saidYes} came
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-3 align-top">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                        <input type="checkbox" checked={draft.estimate} disabled={draft.count.trim() === ''}
                          onChange={(e) => edit(row.id, { estimate: e.target.checked })}
                          className="h-4 w-4 rounded border-slate-300" />
                        estimate
                      </label>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <input type="text" inputMode="decimal" value={draft.amount}
                        aria-label={`Gift amount from ${row.name}`}
                        onChange={(e) => edit(row.id, { amount: e.target.value })}
                        className={input} placeholder="—" />
                      {rowErrors.giftAmount && <p className="mt-1 text-xs text-red-700">{rowErrors.giftAmount}</p>}
                    </td>
                    <td className="px-3 py-3 align-top">
                      <input type="text" maxLength={200} value={draft.note}
                        aria-label={`Gift note for ${row.name}`}
                        onChange={(e) => edit(row.id, { note: e.target.value })}
                        className={input} placeholder="e.g. gift voucher" />
                      {rowErrors.giftNote && <p className="mt-1 text-xs text-red-700">{rowErrors.giftNote}</p>}
                    </td>
                    <td className="px-3 py-3 align-top text-right whitespace-nowrap">
                      {dirty ? (
                        <button type="button" onClick={() => void save(row.id)} disabled={busyIds.has(row.id) || !csrfToken}
                          className="px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50">
                          {busyIds.has(row.id) ? 'Saving…' : 'Save'}
                        </button>
                      ) : (
                        <span className="text-xs text-emerald-700" aria-label="Saved">{draft.count !== '' || draft.amount !== '' || draft.note !== '' ? '✓ saved' : ''}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {visible.length === 0 && (
          <p className="px-4 py-10 text-center text-sm text-slate-500">No invitations match these filters.</p>
        )}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Showing {visible.length} of {initialRows.length} invitations. Leave &quot;People who came&quot; blank until you know;
        0 means nobody came. Tick &quot;estimate&quot; when the number is a best guess.
      </p>
    </div>
  );
}
