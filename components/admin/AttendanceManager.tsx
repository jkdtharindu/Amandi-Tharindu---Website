'use client';

import { useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/Toast';
import AttendanceSummary, { GroupTable, rupees, type AttendanceSummaries } from '@/components/admin/AttendanceSummary';

type Member = {
  id: string;
  name: string;
  rsvpStatus: string;
  countedInEntryId: string | null;
  countedInEntryNo: number | null;
};

export type GuestOption = {
  id: string;
  name: string;
  code: string;
  relationship: string;
  invited: number;
  saidYes: number;
  members: Member[];
};

export type Entry = {
  id: string;
  no: number;
  guestId: string | null;
  giverName: string;
  groupName: string | null;
  giftAmount: number | null;
  giftNote: string;
  people: { id: string; inviteeId: string | null; name: string; isTyped: boolean }[];
};

type Overview = { entries: Entry[]; guests: GuestOption[]; summaries: AttendanceSummaries };

type Form = {
  editingId: string | null;
  guestId: string; // '' = not picked yet, MANUAL = someone not on the list, else a guest id
  giverName: string;
  inviteeIds: string[];
  typedNames: string[];
  typedInput: string;
  amount: string;
  note: string;
};

const MANUAL = 'manual';
const emptyForm: Form = { editingId: null, guestId: '', giverName: '', inviteeIds: [], typedNames: [], typedInput: '', amount: '', note: '' };

const STATUS: Record<string, { dot: string; text: string }> = {
  accepted: { dot: 'bg-emerald-500', text: 'said yes' },
  declined: { dot: 'bg-rose-400', text: 'said no' },
  pending: { dot: 'bg-slate-300', text: 'no answer' },
};

export default function AttendanceManager({
  initial,
  otherLabel,
  ready,
}: {
  initial: Overview;
  otherLabel: string;
  ready: boolean;
}) {
  const showToast = useToast();
  const [overview, setOverview] = useState<Overview>(initial);
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [csrfToken, setCsrfToken] = useState('');
  const [guestFilter, setGuestFilter] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    fetch('/api/csrf')
      .then((res) => res.json())
      .then((data) => setCsrfToken(data.token))
      .catch(() => showToast({ kind: 'error', text: 'Could not reach the server.' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const guest = useMemo(
    () => (form && form.guestId && form.guestId !== MANUAL ? overview.guests.find((g) => g.id === form.guestId) ?? null : null),
    [form, overview.guests]
  );

  const groupedGuests = useMemo(() => {
    const needle = guestFilter.trim().toLowerCase();
    const groups = new Map<string, GuestOption[]>();
    for (const option of overview.guests) {
      const matches = `${option.name} ${option.code} ${option.members.map((m) => m.name).join(' ')}`.toLowerCase().includes(needle);
      if (needle && !matches && option.id !== form?.guestId) continue;
      const key = option.relationship || 'Other';
      groups.set(key, [...(groups.get(key) ?? []), option]);
    }
    return [...groups.entries()];
  }, [overview.guests, guestFilter, form?.guestId]);

  const shownEntries = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = needle
      ? overview.entries.filter((entry) =>
          `${entry.giverName} ${entry.groupName ?? ''} ${entry.giftNote} ${entry.people.map((p) => p.name).join(' ')}`.toLowerCase().includes(needle))
      : overview.entries;
    return [...list].reverse(); // newest first; the number keeps counting up
  }, [overview.entries, search]);

  function patch(change: Partial<Form>) {
    setForm((current) => (current ? { ...current, ...change } : current));
    setErrors({});
  }

  function pickGuest(value: string) {
    // Changing who gave it clears the people picked, because they belong to the old guest.
    patch({ guestId: value, inviteeIds: [], giverName: value === MANUAL ? form?.giverName ?? '' : '' });
  }

  function toggle(id: string) {
    if (!form) return;
    patch({ inviteeIds: form.inviteeIds.includes(id) ? form.inviteeIds.filter((x) => x !== id) : [...form.inviteeIds, id] });
  }

  function addTyped() {
    if (!form) return;
    const name = form.typedInput.trim().replace(/\s+/g, ' ');
    if (!name) return;
    if (form.typedNames.some((n) => n.toLowerCase() === name.toLowerCase())) {
      patch({ typedInput: '' });
      return;
    }
    patch({ typedNames: [...form.typedNames, name], typedInput: '' });
  }

  function startEdit(entry: Entry) {
    setErrors({});
    setGuestFilter('');
    setForm({
      editingId: entry.id,
      guestId: entry.guestId ?? MANUAL,
      giverName: entry.guestId ? '' : entry.giverName,
      inviteeIds: entry.people.filter((p) => !p.isTyped && p.inviteeId).map((p) => p.inviteeId as string),
      typedNames: entry.people.filter((p) => p.isTyped).map((p) => p.name),
      typedInput: '',
      amount: entry.giftAmount === null ? '' : String(entry.giftAmount),
      note: entry.giftNote,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function send(url: string, method: string, body?: unknown) {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.errors) setErrors(data.errors);
        showToast({ kind: 'error', text: data.message || 'Could not save.' });
        return false;
      }
      setOverview({ entries: data.entries, guests: data.guests, summaries: data.summaries });
      return true;
    } catch {
      showToast({ kind: 'error', text: 'Could not reach the server.' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!form) return;
    const manual = form.guestId === MANUAL;
    const payload = {
      guestId: manual || !form.guestId ? null : form.guestId,
      giverName: manual ? form.giverName : '',
      inviteeIds: form.inviteeIds,
      typedNames: form.typedInput.trim() ? [...form.typedNames, form.typedInput] : form.typedNames,
      giftAmount: form.amount,
      giftNote: form.note,
    };
    const ok = form.editingId
      ? await send(`/api/admin/attendance/entries/${form.editingId}`, 'PUT', payload)
      : await send('/api/admin/attendance/entries', 'POST', payload);
    if (ok) {
      showToast({ kind: 'ok', text: form.editingId ? 'Envelope updated.' : 'Envelope added.' });
      setForm(null);
    }
  }

  async function remove(entry: Entry) {
    if (!window.confirm(`Remove envelope #${entry.no} from ${entry.giverName}? Its ${entry.people.length} people and gift stop counting.`)) return;
    if (await send(`/api/admin/attendance/entries/${entry.id}`, 'DELETE')) showToast({ kind: 'ok', text: 'Envelope removed.' });
  }

  const formCount = form ? form.inviteeIds.length + form.typedNames.length + (form.typedInput.trim() ? 1 : 0) : 0;
  const formAmount = form ? Number(form.amount.replace(/[,\s]/g, '')) : NaN;
  const field = 'w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm';

  return (
    <div>
      <AttendanceSummary summaries={overview.summaries} otherLabel={otherLabel} />

      <section className="bg-white rounded-xl border border-slate-200 p-4 mt-6 mb-6">
        <h2 className="text-lg font-semibold mb-2">By group (Your Party)</h2>
        <GroupTable rows={overview.summaries.side.byGroup} totals={overview.summaries.side.totals} />
      </section>

      {!ready && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          The database needs its attendance update before envelopes can be saved. Ask the site owner to run it.
        </p>
      )}

      {/* ---------- add / edit an envelope ---------- */}
      {form ? (
        <section className="bg-white rounded-xl border-2 border-slate-900 p-4 mb-6" aria-label={form.editingId ? 'Edit gift envelope' : 'Add gift envelope'}>
          <h2 className="text-lg font-semibold mb-3">
            {form.editingId ? 'Edit gift envelope' : `Add gift envelope #${overview.entries.length + 1}`}
          </h2>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="guest-filter">1. Who gave it?</label>
              <input id="guest-filter" value={guestFilter} onChange={(e) => setGuestFilter(e.target.value)}
                placeholder="Type to narrow the list…" className={`${field} mb-2`} />
              <select aria-label="Guest" value={form.guestId} onChange={(e) => pickGuest(e.target.value)} className={field}>
                <option value="">Choose from the guest list…</option>
                <option value={MANUAL}>Not on the list (type the name)</option>
                {groupedGuests.map(([group, options]) => (
                  <optgroup key={group} label={group}>
                    {options.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name} ({option.saidYes} said yes)
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {form.guestId === MANUAL && (
                <input value={form.giverName} onChange={(e) => patch({ giverName: e.target.value })}
                  placeholder="Name on the envelope" aria-label="Name of who gave it" maxLength={80} className={`${field} mt-2`} />
              )}
              {errors.giverName && <p className="mt-1 text-xs text-red-700">{errors.giverName}</p>}
            </div>

            <div>
              <p className="block text-xs font-semibold text-slate-500 mb-1">3. Gift</p>
              <div className="grid grid-cols-2 gap-2">
                <input type="text" inputMode="decimal" value={form.amount} onChange={(e) => patch({ amount: e.target.value })}
                  placeholder="Amount (Rs.)" aria-label="Gift amount" className={field} />
                <input type="text" value={form.note} maxLength={200} onChange={(e) => patch({ note: e.target.value })}
                  placeholder="Note, e.g. gift voucher" aria-label="Gift note" className={field} />
              </div>
              {errors.giftAmount && <p className="mt-1 text-xs text-red-700">{errors.giftAmount}</p>}
              {errors.giftNote && <p className="mt-1 text-xs text-red-700">{errors.giftNote}</p>}
            </div>
          </div>

          <div className="mt-4">
            <p className="block text-xs font-semibold text-slate-500 mb-1">2. Who arrived with this envelope?</p>
            {guest ? (
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-500">{guest.name} · {guest.saidYes} of {guest.invited} said yes</span>
                  <button type="button" className="text-xs underline text-slate-600 hover:text-slate-900"
                    onClick={() => patch({
                      inviteeIds: [...new Set([
                        ...form.inviteeIds,
                        ...guest.members
                          .filter((m) => m.rsvpStatus === 'accepted' && (!m.countedInEntryId || m.countedInEntryId === form.editingId))
                          .map((m) => m.id),
                      ])],
                    })}>
                    Tick everyone who said yes
                  </button>
                </div>
                {guest.members.length === 0 ? (
                  <p className="text-sm text-slate-500">This invitation has no named people. Type the names below.</p>
                ) : (
                  <ul className="grid gap-1 sm:grid-cols-2">
                    {guest.members.map((member) => {
                      const taken = member.countedInEntryId !== null && member.countedInEntryId !== form.editingId;
                      const status = STATUS[member.rsvpStatus] ?? STATUS.pending;
                      return (
                        <li key={member.id}>
                          <label className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${taken ? 'opacity-50' : 'hover:bg-slate-50'}`}>
                            <input type="checkbox" className="h-4 w-4" disabled={taken}
                              checked={form.inviteeIds.includes(member.id)} onChange={() => toggle(member.id)} />
                            <span className={`inline-block h-2 w-2 rounded-full ${status.dot}`} aria-hidden="true" />
                            <span>{member.name}</span>
                            <span className="text-xs text-slate-400">
                              {taken ? `already on #${member.countedInEntryNo}` : status.text}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                {form.guestId === MANUAL ? 'Not on the list: type each person below.' : 'Pick a guest above to tick the people who arrived.'}
              </p>
            )}

            <div className="mt-3">
              <label className="block text-xs text-slate-500 mb-1" htmlFor="typed-name">
                Someone not in the list? Type the name and add them. They count in the final total.
              </label>
              <div className="flex gap-2">
                <input id="typed-name" value={form.typedInput} maxLength={80}
                  onChange={(e) => patch({ typedInput: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } }}
                  placeholder="Full name" className={field} />
                <button type="button" onClick={addTyped}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-semibold hover:bg-slate-100 whitespace-nowrap">
                  Add person
                </button>
              </div>
              {form.typedNames.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {form.typedNames.map((name) => (
                    <li key={name} className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-3 pr-1 py-0.5 text-sm">
                      {name} <span className="text-xs text-slate-400">typed</span>
                      <button type="button" aria-label={`Remove ${name}`}
                        onClick={() => patch({ typedNames: form.typedNames.filter((n) => n !== name) })}
                        className="h-5 w-5 rounded-full text-slate-500 hover:bg-slate-200">×</button>
                    </li>
                  ))}
                </ul>
              )}
              {(errors.typedNames || errors.inviteeIds || errors.people) && (
                <p className="mt-1 text-xs text-red-700">{errors.typedNames || errors.inviteeIds || errors.people}</p>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <p className="text-sm font-medium">
              This envelope: {formCount} {formCount === 1 ? 'person' : 'people'}
              {Number.isFinite(formAmount) && form.amount.trim() !== '' ? ` · ${rupees(formAmount)}` : ''}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => { setForm(null); setErrors({}); }} disabled={busy}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-semibold hover:bg-slate-100 disabled:opacity-50">
                Cancel
              </button>
              <button type="button" onClick={() => void save()} disabled={busy || !csrfToken || !form.guestId}
                className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50">
                {busy ? 'Saving…' : form.editingId ? 'Save changes' : 'Save envelope'}
              </button>
            </div>
          </div>
        </section>
      ) : (
        <div className="mb-4">
          <button type="button" onClick={() => { setForm({ ...emptyForm }); setGuestFilter(''); setErrors({}); }} disabled={!ready}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50">
            + Add gift envelope
          </button>
        </div>
      )}

      {/* ---------- the list ---------- */}
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-semibold">Gift envelopes ({overview.entries.length})</h2>
        <div className="flex items-center gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, group or note"
            aria-label="Search envelopes" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
          <a href="/api/admin/attendance/export"
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-semibold hover:bg-slate-100 whitespace-nowrap">
            Export CSV
          </a>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">#</th>
                <th className="px-3 py-3 font-semibold">Given by</th>
                <th className="px-3 py-3 font-semibold">People who arrived</th>
                <th className="px-3 py-3 font-semibold text-right">Count</th>
                <th className="px-3 py-3 font-semibold text-right">Gift (Rs.)</th>
                <th className="px-3 py-3 font-semibold">Note</th>
                <th className="px-3 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shownEntries.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50 align-top">
                  <td className="px-4 py-3 font-stat text-slate-500">{entry.no}</td>
                  <td className="px-3 py-3">
                    <div className="font-medium">{entry.giverName}</div>
                    <div className="text-xs text-slate-500">{entry.groupName ?? 'Not on guest list'}</div>
                  </td>
                  <td className="px-3 py-3 text-slate-700">
                    {entry.people.length === 0 ? <span className="text-slate-400">none ticked</span> : entry.people.map((person, index) => (
                      <span key={person.id}>
                        {index > 0 && ', '}
                        {person.name}
                        {person.isTyped && <span className="text-xs text-slate-400"> (typed)</span>}
                      </span>
                    ))}
                  </td>
                  <td className="px-3 py-3 text-right font-stat">{entry.people.length}</td>
                  <td className="px-3 py-3 text-right font-stat">{entry.giftAmount === null ? '—' : Math.round(entry.giftAmount).toLocaleString('en-US')}</td>
                  <td className="px-3 py-3 text-slate-600">{entry.giftNote}</td>
                  <td className="px-3 py-3 text-right whitespace-nowrap">
                    <button type="button" onClick={() => startEdit(entry)} disabled={busy}
                      className="text-xs font-semibold underline text-slate-600 hover:text-slate-900 mr-3">Edit</button>
                    <button type="button" onClick={() => void remove(entry)} disabled={busy}
                      className="text-xs font-semibold underline text-red-700 hover:text-red-900">Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {shownEntries.length === 0 && (
          <p className="px-4 py-10 text-center text-sm text-slate-500">
            {overview.entries.length === 0 ? 'No envelopes yet. Add the first one with the button above.' : 'No envelopes match your search.'}
          </p>
        )}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Add one envelope for each gift received. The people ticked or typed on it are counted as arrived, and the totals above
        are added up from this list. A listed person can be on one envelope only.
      </p>
    </div>
  );
}
