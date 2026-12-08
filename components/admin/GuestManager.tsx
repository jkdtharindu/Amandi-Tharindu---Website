'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import GuestMessageModal, { type MessageEvent, type MessageTemplate } from './GuestMessageModal';
import SendConfirm, { type SentConfirmation } from './SendConfirm';
import { levelProgress, stepLabel } from '@/src/messaging/messageLevels.js';
import {
  SEATING_FILTERS,
  MESSAGING_FILTERS,
  matchesSeating,
  matchesMessaging,
} from '@/src/admin/guestListFilters.js';
import {
  RSVP_DETAIL_OPTIONS,
  RSVP_DETAIL_LABELS,
  PERSON_FILTER_OPTIONS,
  PERSON_FILTER_PREFIX,
} from '@/src/admin/rsvpDetail.js';
import { useToast } from '@/components/Toast';

export type Guest = {
  id: string;
  code: string;
  name: string;
  relationship: string;
  slotCount: number;
  whatsappNumber: string | null;
  rsvpStatus: string;
  /** Finer status for the list: see src/admin/rsvpDetail.js */
  rsvpDetail?: string;
  /** Nobody on the invitation still has to answer. */
  answeredInFull?: boolean;
  /** The named people on this invitation, shown when the row is expanded. */
  members?: PartyMember[];
};

export type PartyMember = {
  id: string;
  name: string;
  rsvpStatus: string;
  awaitingApproval: boolean;
  declineRequested: boolean;
};

/** How completely a party is seated (src/table-arrangement/seatingCompletion.js). */
export type SeatingStatus = {
  status: 'complete' | 'partial' | 'none' | 'skip';
  seated: number;
  total: number;
};

const SEATING_STYLES: Record<string, { dot: string; label: string }> = {
  complete: { dot: 'bg-emerald-500', label: 'All seated' },
  partial: { dot: 'bg-amber-400', label: 'Partly seated' },
  none: { dot: 'bg-rose-500', label: 'Not seated yet' },
};

function SeatingBadge({ info }: { info?: SeatingStatus }) {
  if (!info || info.status === 'skip') return <span className="text-slate-400">—</span>;
  const style = SEATING_STYLES[info.status];
  const detail = info.total > 0 ? ` (${info.seated} of ${info.total})` : ' (waiting for an accepted RSVP)';

  return (
    <span
      className="inline-flex items-center gap-2 text-xs text-slate-600"
      title={style.label + detail}
    >
      <span className={'inline-block h-3 w-3 rounded-full ' + style.dot} aria-hidden="true" />
      <span>{style.label}</span>
      {info.total > 0 && (
        <span className="font-stat text-slate-400">
          {info.seated}/{info.total}
        </span>
      )}
    </span>
  );
}

const STATUS_STYLES: Record<string, string> = {
  accepted_all: 'bg-emerald-100 text-emerald-800',
  accepted_partial: 'bg-lime-100 text-lime-800',
  declined_partial: 'bg-orange-100 text-orange-800',
  declined: 'bg-rose-100 text-rose-800',
  pending: 'bg-amber-100 text-amber-800',
};

/** One person's own answer, shown in an expanded party. */
const MEMBER_STATUS: Record<string, { label: string; style: string }> = {
  accepted: { label: 'Accepted', style: 'bg-emerald-100 text-emerald-800' },
  declined: { label: 'Declined', style: 'bg-rose-100 text-rose-800' },
  pending: { label: 'Pending', style: 'bg-amber-100 text-amber-800' },
  awaiting: { label: 'Waiting for your approval', style: 'bg-sky-100 text-sky-800' },
};

type FormState = {
  name: string;
  relationship: string;
  slotCount: string;
  whatsappNumber: string;
  inviteeNames: string[];
  /** Creating only: one person, or a group (couple/family) listed name by name. */
  partyType: 'individual' | 'group';
};

/** A new group starts with two rows: the main guest and one more person. */
const NEW_GROUP_ROWS = ['', ''];

/** Value of the "Add new group…" option in the group pick-list. */
const NEW_GROUP = '__new_group__';

type ExistingInvitee = { id: string; name: string; rsvpStatus: string };

/** One tick per message level and how far through them a guest is, next to their number. */
function MessageTicks({ events, guest }: { events: MessageEvent[]; guest: Guest }) {
  const { levels, doneCount, total, percent } = levelProgress(events, guest);
  const state = (level: (typeof levels)[number]) =>
    level.notNeeded ? 'not needed' : level.done ? 'sent' : 'not yet';

  return (
    <span
      className="inline-flex items-center gap-1 text-xs"
      title={levels.map((level) => `${stepLabel(level)} · ${level.label}: ${state(level)}`).join('\n')}
    >
      {levels.map((level) => (
        <span
          key={level.key}
          aria-label={`${stepLabel(level)}, ${level.label}: ${state(level)}`}
          className={
            'inline-flex h-5 w-5 items-center justify-center rounded-full font-semibold ' +
            (level.done && !level.notNeeded ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400')
          }
        >
          {level.notNeeded ? '–' : level.done ? '✓' : level.number}
        </span>
      ))}
      <span className="ml-1 font-stat text-slate-500">
        {doneCount}/{total} · {percent}%
      </span>
    </span>
  );
}

/** Guest CRUD, filtering, and search (PRD P0-07). */
export default function GuestManager({
  initialGuests,
  categories = ['Relations', 'Colleagues', 'Neighbours', 'Friends'],
  siteUrl,
  party,
  templates,
  initialMessageEvents = {},
  seatingStatus = {},
  weddingDate,
  venueName,
}: {
  seatingStatus?: Record<string, SeatingStatus>;
  initialMessageEvents?: Record<string, MessageEvent[]>;
  initialGuests: Guest[];
  categories?: string[];
  siteUrl: string;
  party: 'bride' | 'groom';
  templates: MessageTemplate[];
  weddingDate: string;
  venueName: string;
}) {
  // The pick-list starts from the server's list (built-in groups plus any custom
  // group already in use) and grows when the admin adds a new one (Action 84).
  const [messageEvents, setMessageEvents] =
    useState<Record<string, MessageEvent[]>>(initialMessageEvents);
  const [groups, setGroups] = useState<string[]>(categories);
  const [newGroup, setNewGroup] = useState('');
  const EMPTY_FORM: FormState = {
    name: '',
    relationship: categories[0] || 'Relations',
    slotCount: '1',
    whatsappNumber: '',
    inviteeNames: [],
    partyType: 'individual',
  };
  const [guests, setGuests] = useState<Guest[]>(initialGuests);
  const [reminderGuest, setReminderGuest] = useState<Guest | null>(null);
  const [status, setStatus] = useState('all');
  const [relationship, setRelationship] = useState('all');
  const [seatingFilter, setSeatingFilter] = useState('all');
  const [messagingFilter, setMessagingFilter] = useState('all');
  const [confirmedSend, setConfirmedSend] = useState<SentConfirmation | null>(null);
  const [search, setSearch] = useState('');

  const [editing, setEditing] = useState<Guest | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [existingInvitees, setExistingInvitees] = useState<ExistingInvitee[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [removingInviteeId, setRemovingInviteeId] = useState<string | null>(null);
  const [newInviteeNames, setNewInviteeNames] = useState<string[]>([]);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  /**
   * Parties the admin has clicked open or closed. Rows start closed, except
   * under a person filter, where they start open so the matching people show.
   */
  const [toggledIds, setToggledIds] = useState<Set<string>>(new Set());
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    body: string[];
    confirmLabel: string;
    onConfirm: () => void | Promise<void>;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [csrfToken, setCsrfToken] = useState('');
  const showToast = useToast();

  // Guards against an older in-flight request overwriting a newer result.
  const requestId = useRef(0);

  useEffect(() => {
    fetch('/api/csrf')
      .then((res) => res.json())
      .then((data) => setCsrfToken(data.token))
      .catch(() => showToast({ kind: 'error', text: 'Could not reach the server.' }));
  }, [showToast]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    const params = new URLSearchParams({ status, relationship, search });

    try {
      const res = await fetch('/api/admin/guests?' + params.toString());
      const data = await res.json();
      if (id !== requestId.current) return; // a newer request already answered
      if (data.success) setGuests(data.guests);
    } catch {
      if (id === requestId.current) {
        showToast({ kind: 'error', text: 'Could not load the guest list.' });
      }
    }
  }, [status, relationship, search, showToast]);

  useEffect(() => {
    const timer = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  function openAdd() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setExistingInvitees([]);
    setRenamingId(null);
    setNewInviteeNames([]);
    setShowForm(true);
  }

  async function loadExistingInvitees(guestId: string) {
    try {
      const res = await fetch('/api/admin/guests/' + guestId + '/invitees');
      const data = await res.json();
      if (data.success) setExistingInvitees(data.invitees);
    } catch {
      // Non-fatal — the edit form still works without the invitee list.
    }
  }

  function openEdit(guest: Guest) {
    setEditing(guest);
    setForm({
      name: guest.name,
      relationship: guest.relationship,
      slotCount: String(guest.slotCount),
      whatsappNumber: guest.whatsappNumber ?? '',
      inviteeNames: [],
      partyType: 'individual',
    });
    setFieldErrors({});
    setExistingInvitees([]);
    setRenamingId(null);
    setNewInviteeNames([]);
    void loadExistingInvitees(guest.id);
    setShowForm(true);
  }

  /** Saves a corrected name for someone already on this party, then refreshes the list. */
  async function saveRename(invitee: ExistingInvitee) {
    if (!editing) return;
    const name = renameValue.trim();
    if (!name) {
      showToast({ kind: 'error', text: 'Enter a name first.' });
      return;
    }
    if (name === invitee.name) {
      setRenamingId(null);
      return;
    }

    setRenameBusy(true);
    try {
      const res = await fetch('/api/admin/guests/' + editing.id + '/invitees/' + invitee.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setExistingInvitees(data.invitees);
        setRenamingId(null);
        showToast({ kind: 'ok', text: `Renamed ${invitee.name} to ${name}.` });
        await load();
      } else {
        showToast({ kind: 'error', text: data.message || 'Could not save that name.' });
      }
    } catch {
      showToast({ kind: 'error', text: 'Something went wrong. Please try again.' });
    } finally {
      setRenameBusy(false);
    }
  }

  function handleRemoveInvitee(invitee: ExistingInvitee) {
    if (!editing) return;
    setConfirmDialog({
      title: 'Remove ' + invitee.name + '?',
      body: [
        'This removes them from this party.',
        'If they were already seated, their seat becomes open again.',
      ],
      confirmLabel: 'Yes, remove',
      onConfirm: () => doRemoveInvitee(invitee),
    });
  }

  async function doRemoveInvitee(invitee: ExistingInvitee) {
    if (!editing) return;
    setRemovingInviteeId(invitee.id);

    try {
      const res = await fetch(
        '/api/admin/guests/' + editing.id + '/invitees/' + invitee.id,
        { method: 'DELETE', headers: { 'x-csrf-token': csrfToken } }
      );
      const data = await res.json();

      if (res.ok && data.success) {
        setExistingInvitees(data.invitees);
        showToast({ kind: 'ok', text: 'Removed ' + invitee.name + '.' });
        await load();
      } else {
        showToast({ kind: 'error', text: data.message || 'Could not remove that person.' });
      }
    } catch {
      showToast({ kind: 'error', text: 'Something went wrong. Please try again.' });
    } finally {
      setRemovingInviteeId(null);
    }
  }

  /**
   * Saves the names typed under "Add more people to this party". Resolves to
   * the party's people afterwards, or null when nothing was saved (an empty
   * row, or the server refused) — the reason is already on screen.
   */
  async function saveNewInvitees(): Promise<ExistingInvitee[] | null> {
    if (!editing) return null;

    const trimmedNames = newInviteeNames.map((n) => n.trim());
    if (trimmedNames.some((n) => !n)) {
      setFieldErrors({
        newInviteeNames: 'Fill in a name for each new person, or remove the empty row.',
      });
      return null;
    }

    try {
      const res = await fetch('/api/admin/guests/' + editing.id + '/invitees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
        body: JSON.stringify({ names: trimmedNames }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setExistingInvitees(data.invitees);
        setNewInviteeNames([]);
        return data.invitees;
      }
      showToast({ kind: 'error', text: data.message || 'Could not add people.' });
    } catch {
      showToast({ kind: 'error', text: 'Something went wrong. Please try again.' });
    }
    return null;
  }

  async function handleAddNewInvitees() {
    if (!editing || newInviteeNames.length === 0) return;

    const addedCount = newInviteeNames.length;
    setBusy(true);
    setFieldErrors({});
    try {
      if (await saveNewInvitees()) {
        showToast({
          kind: 'ok',
          text: `Added ${addedCount} person${addedCount === 1 ? '' : 's'}.`,
        });
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFieldErrors({});

    const url = editing ? '/api/admin/guests/' + editing.id : '/api/admin/guests';
    const trimmedInviteeNames = form.inviteeNames.map((n) => n.trim()).filter(Boolean);
    const payload: Record<string, unknown> = {
      name: form.name,
      relationship:
        form.relationship === NEW_GROUP ? newGroup.trim() : form.relationship,
      whatsappNumber: form.whatsappNumber,
    };

    try {
      // Names still sitting in "Add more people" are part of this save. Saving
      // only the guest's details used to close the form and silently drop them,
      // so the party never grew. They go first, so the headcount sent below
      // already includes them.
      let currentInvitees = existingInvitees;
      let addedCount = 0;
      if (editing && newInviteeNames.length > 0) {
        addedCount = newInviteeNames.length;
        const saved = await saveNewInvitees();
        if (!saved) return;
        currentInvitees = saved;
      }

      if (!editing) {
        // Individual: the name typed is the one person. Group: the name is only a
        // label, so every person, the main guest included, comes from the list.
        payload.partyType = form.partyType;
        if (form.partyType === 'group') payload.inviteeNames = trimmedInviteeNames;
        else payload.slotCount = 1;
      } else if (editing && currentInvitees.length > 0) {
        // The Seats field is disabled for a party with named invitees and shows
        // the live count, but form.slotCount is frozen at whatever it held when
        // the form opened — so removing someone and then saving an unrelated
        // field submitted the pre-removal number (Next Action 32). Send the live
        // count; the server re-derives it from the invitee list regardless.
        payload.slotCount = currentInvitees.length;
      } else {
        payload.slotCount = Number(form.slotCount);
      }

      const res = await fetch(url, {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        const added = addedCount
          ? ` and added ${addedCount} ${addedCount === 1 ? 'person' : 'people'}`
          : '';
        showToast({
          kind: 'ok',
          text: editing
            ? 'Updated ' + data.guest.name + added + '.'
            : 'Added ' + data.guest.name + ' with code ' + data.guest.code + '.',
        });
        const savedGroup = String(payload.relationship);
        setGroups((current) =>
          current.some((g) => g.toLowerCase() === savedGroup.toLowerCase())
            ? current
            : [...current, savedGroup]
        );
        setNewGroup('');
        setShowForm(false);
        setEditing(null);
        await load();
        return;
      }

      if (data.errors) setFieldErrors(data.errors);
      showToast({ kind: 'error', text: data.message || 'Could not save the guest.' });
    } catch {
      showToast({ kind: 'error', text: 'Something went wrong. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  function handleDelete(guest: Guest) {
    setConfirmDialog({
      title: 'Remove ' + guest.name + ' (' + guest.code + ')?',
      body: [
        'Any table seats they hold become open again.',
        'Their RSVP history is kept in the database and can be restored.',
      ],
      confirmLabel: 'Yes, remove',
      onConfirm: () => doDelete([guest]),
    });
  }

  function handleDeleteSelected() {
    const chosen = guests.filter((g) => selectedIds.has(g.id));
    if (chosen.length === 0) return;
    setConfirmDialog({
      title: `Remove ${chosen.length} guest${chosen.length === 1 ? '' : 's'}?`,
      body: [
        chosen.map((g) => g.name).join(', '),
        'Any table seats they hold become open again.',
        'Their RSVP history is kept in the database and can be restored.',
      ],
      confirmLabel: `Yes, remove ${chosen.length}`,
      onConfirm: () => doDelete(chosen),
    });
  }

  async function doDelete(targets: Guest[]) {
    setBusy(true);
    let removed = 0;
    let lastError = '';

    try {
      for (const guest of targets) {
        try {
          const res = await fetch('/api/admin/guests/' + guest.id, {
            method: 'DELETE',
            headers: { 'x-csrf-token': csrfToken },
          });
          const data = await res.json();
          if (res.ok && data.success) removed++;
          else lastError = data.message || 'Could not remove ' + guest.name + '.';
        } catch {
          lastError = 'Something went wrong. Please try again.';
        }
      }

      if (removed > 0) {
        showToast({
          kind: 'ok',
          text:
            targets.length === 1
              ? 'Removed ' + targets[0].name + '.'
              : `Removed ${removed} of ${targets.length} guests.`,
        });
      }
      if (lastError) showToast({ kind: 'error', text: lastError });
      setSelectedIds(new Set());
      await load();
    } finally {
      setBusy(false);
    }
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleExpanded(id: string) {
    setToggledIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // The server filters by status, group and search; the rest filter here, from the numbers the page already holds.
  const visibleGuests = guests.filter(
    (guest) =>
      matchesSeating(seatingFilter, seatingStatus[guest.id]) &&
      matchesMessaging(
        messagingFilter,
        messageEvents[guest.id] ?? [],
        Boolean(guest.whatsappNumber && guest.whatsappNumber.trim()),
        guest,
      ),
  );

  const allSelected = visibleGuests.length > 0 && visibleGuests.every((g) => selectedIds.has(g.id));

  function toggleSelectAll() {
    setSelectedIds(allSelected ? new Set() : new Set(visibleGuests.map((g) => g.id)));
  }

  const filtersActive =
    status !== 'all' ||
    relationship !== 'all' ||
    search !== '' ||
    seatingFilter !== 'all' ||
    messagingFilter !== 'all';

  return (
    <div>
      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[200px]">
            <label
              htmlFor="search"
              className="block text-xs font-semibold text-slate-500 mb-1"
            >
              Search
            </label>
            <input
              id="search"
              type="search"
              placeholder="Name or code"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="status"
              className="block text-xs font-semibold text-slate-500 mb-1"
            >
              RSVP status
            </label>
            <select
              id="status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setToggledIds(new Set());
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="all">All statuses</option>
              <optgroup label="Whole invitation">
                {RSVP_DETAIL_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="By person">
                {PERSON_FILTER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div>
            <label
              htmlFor="relationship"
              className="block text-xs font-semibold text-slate-500 mb-1"
            >
              Group
            </label>
            <select
              id="relationship"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="all">All groups</option>
              {groups.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="seating-filter"
              className="block text-xs font-semibold text-slate-500 mb-1"
            >
              Seating
            </label>
            <select
              id="seating-filter"
              value={seatingFilter}
              onChange={(e) => setSeatingFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {SEATING_FILTERS.map((option: { value: string; label: string }) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="messaging-filter"
              className="block text-xs font-semibold text-slate-500 mb-1"
            >
              Messaging
            </label>
            <select
              id="messaging-filter"
              value={messagingFilter}
              onChange={(e) => setMessagingFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {MESSAGING_FILTERS.filter((option: { group: string }) => option.group === '').map(
                (option: { value: string; label: string }) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ),
              )}
              {['By progress', 'By step'].map((group) => (
                <optgroup key={group} label={group}>
                  {MESSAGING_FILTERS.filter((option: { group: string }) => option.group === group).map(
                    (option: { value: string; label: string }) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ),
                  )}
                </optgroup>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={openAdd}
            className="ml-auto px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
          >
            Add guest
          </button>
        </div>
      </div>

      {/* Add / edit form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-xl border border-slate-200 p-5 mb-4"
        >
          <h2 className="font-semibold mb-4">
            {editing ? 'Edit ' + editing.code : 'Add a guest'}
          </h2>

          {!editing && (
            <fieldset className="mb-4">
              <legend className="block text-xs font-semibold text-slate-500 mb-1">
                What kind of invitation is this?
              </legend>
              <div className="flex flex-wrap gap-4 text-sm">
                {(
                  [
                    ['individual', 'Individual (one person)'],
                    ['group', 'Group (couple or family)'],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="partyType"
                      value={value}
                      checked={form.partyType === value}
                      onChange={() =>
                        setForm({
                          ...form,
                          partyType: value,
                          inviteeNames:
                            value === 'group' && form.inviteeNames.length === 0
                              ? [...NEW_GROUP_ROWS]
                              : form.inviteeNames,
                        })
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <label
                htmlFor="name"
                className="block text-xs font-semibold text-slate-500 mb-1"
              >
                {editing
                  ? 'Guest person’s name / Family’s name / Couple name'
                  : form.partyType === 'group'
                    ? 'Invitation name (a label, e.g. Perera Family) — it does not get a seat'
                    : 'Guest’s name'}
              </label>
              <input
                id="name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              {fieldErrors.name && (
                <p className="mt-1 text-xs text-red-700">{fieldErrors.name}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="form-relationship"
                className="block text-xs font-semibold text-slate-500 mb-1"
              >
                Group
              </label>
              <select
                id="form-relationship"
                value={form.relationship}
                onChange={(e) => setForm({ ...form, relationship: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {groups.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
                <option value={NEW_GROUP}>Add new group…</option>
              </select>
              {form.relationship === NEW_GROUP && (
                <input
                  aria-label="New group name"
                  placeholder="e.g. School mates"
                  required
                  maxLength={30}
                  value={newGroup}
                  onChange={(e) => setNewGroup(e.target.value)}
                  className="mt-2 w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              )}
              {fieldErrors.relationship && (
                <p className="mt-1 text-xs text-red-700">{fieldErrors.relationship}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="slotCount"
                className="block text-xs font-semibold text-slate-500 mb-1"
              >
                Seats
              </label>
              <input
                id="slotCount"
                type="number"
                min={1}
                max={99}
                required
                disabled={!editing || existingInvitees.length > 0}
                value={
                  !editing
                    ? form.partyType === 'group'
                      ? String(form.inviteeNames.filter((n) => n.trim()).length)
                      : '1'
                    : editing && existingInvitees.length > 0
                      ? String(existingInvitees.length + newInviteeNames.length)
                      : form.slotCount
                }
                onChange={(e) => setForm({ ...form, slotCount: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm disabled:bg-slate-100 disabled:text-slate-500"
              />
              {fieldErrors.slotCount && (
                <p className="mt-1 text-xs text-red-700">{fieldErrors.slotCount}</p>
              )}
              {editing && existingInvitees.length > 0 && (
                <p className="mt-1 text-xs text-slate-500">
                  {newInviteeNames.length > 0
                    ? `Counts ${newInviteeNames.length} new ${newInviteeNames.length === 1 ? 'person' : 'people'} not saved yet — they are saved with Save changes.`
                    : 'Derived from the named people below — remove someone there to reduce it.'}
                </p>
              )}
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="whatsappNumber"
                className="block text-xs font-semibold text-slate-500 mb-1"
              >
                WhatsApp number <span className="font-normal">(optional)</span>
              </label>
              <input
                id="whatsappNumber"
                value={form.whatsappNumber}
                onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                placeholder="+94 7X XXX XXXX"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          {editing && existingInvitees.length > 0 && (
            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                People in this party
              </label>
              <div className="space-y-2">
                {existingInvitees.map((invitee) => (
                  <div
                    key={invitee.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  >
                    {renamingId === invitee.id ? (
                      <input
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void saveRename(invitee);
                          }
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                        aria-label={`New name for ${invitee.name}`}
                        autoFocus
                        maxLength={100}
                        className="flex-1 px-2 py-1 rounded-lg border border-slate-300 text-sm"
                      />
                    ) : (
                      <span>
                        {invitee.name}{' '}
                        <span className="text-xs text-slate-500">({invitee.rsvpStatus})</span>
                      </span>
                    )}
                    <span className="flex gap-2 shrink-0">
                      {renamingId === invitee.id ? (
                        <>
                          <button
                            type="button"
                            disabled={renameBusy}
                            onClick={() => void saveRename(invitee)}
                            className="px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                          >
                            {renameBusy ? 'Saving…' : 'Save name'}
                          </button>
                          <button
                            type="button"
                            disabled={renameBusy}
                            onClick={() => setRenamingId(null)}
                            className="px-3 py-1 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(invitee.id);
                              setRenameValue(invitee.name);
                            }}
                            className="px-3 py-1 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-100"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            disabled={removingInviteeId === invitee.id}
                            onClick={() => handleRemoveInvitee(invitee)}
                            className="px-3 py-1 rounded-lg border border-rose-300 text-rose-600 text-xs font-semibold hover:bg-rose-50 disabled:opacity-50"
                          >
                            Remove
                          </button>
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Removing someone here deletes their invitation permanently and frees their seat
                if they had one.
              </p>

              <div className="mt-4">
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Add more people to this party
                </label>
                <div className="space-y-2">
                  {newInviteeNames.map((name, index) => (
                    <div key={index} className="flex gap-2">
                      <input
                        value={name}
                        onChange={(e) => {
                          const next = [...newInviteeNames];
                          next[index] = e.target.value;
                          setNewInviteeNames(next);
                        }}
                        placeholder={`Person ${existingInvitees.length + index + 1}`}
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setNewInviteeNames(newInviteeNames.filter((_, i) => i !== index))
                        }
                        className="px-3 py-2 rounded-lg border border-slate-300 text-sm text-rose-600 hover:bg-rose-50"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setNewInviteeNames([...newInviteeNames, ''])}
                  className="mt-2 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-100"
                >
                  + Add a person
                </button>
                {fieldErrors.newInviteeNames && (
                  <p className="mt-1 text-xs text-red-700">{fieldErrors.newInviteeNames}</p>
                )}
                {newInviteeNames.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAddNewInvitees}
                    disabled={busy}
                    className="mt-2 ml-2 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {busy ? 'Adding...' : 'Add these people'}
                  </button>
                )}
              </div>
            </div>
          )}

          {!editing && form.partyType === 'group' && (
            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                People in this group{' '}
                <span className="font-normal">(everyone, including the main guest)</span>
              </label>
              <div className="space-y-2">
                {form.inviteeNames.map((name, index) => (
                  <div key={index} className="flex gap-2">
                    <input
                      value={name}
                      onChange={(e) => {
                        const next = [...form.inviteeNames];
                        next[index] = e.target.value;
                        setForm({ ...form, inviteeNames: next });
                      }}
                      placeholder={index === 0 ? 'Main guest' : `Person ${index + 1}`}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                    {index >= NEW_GROUP_ROWS.length && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            inviteeNames: form.inviteeNames.filter((_, i) => i !== index),
                          })
                        }
                        className="px-3 py-2 rounded-lg border border-slate-300 text-sm text-rose-600 hover:bg-rose-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setForm({ ...form, inviteeNames: [...form.inviteeNames, ''] })}
                className="mt-2 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-100"
              >
                + Add a person
              </button>
              {fieldErrors.inviteeNames && (
                <p className="mt-1 text-xs text-red-700">{fieldErrors.inviteeNames}</p>
              )}
              <p className="mt-2 text-xs text-slate-500">
                Add a name per person. The guest accepts or declines for each one, and each
                person can be given a table. The invitation name above is only a label and does
                not get a seat, so type the main guest here too.
              </p>
            </div>
          )}

          {!editing && (
            <p className="mt-3 text-xs text-slate-500">
              A 5-character invitation code is generated automatically (group letter, name letter, 3 digits).
            </p>
          )}

          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={busy || !csrfToken}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Add guest'}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold hover:bg-slate-100"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {selectedIds.size > 0 && (
        <div className="mb-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
          <span className="font-semibold">{selectedIds.size} selected</span>
          <button
            type="button"
            onClick={handleDeleteSelected}
            disabled={busy}
            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
          >
            Remove selected
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="text-slate-600 hover:text-slate-900 text-xs font-semibold"
          >
            Clear
          </button>
        </div>
      )}

      {/* Guest table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="pl-4 pr-0 py-3 w-10">
                  <span className="sr-only">Show people</span>
                </th>
                <th scope="col" className="pl-3 pr-0 py-3 w-8">
                  <input
                    type="checkbox"
                    aria-label="Select all guests"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Name
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Code
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Group
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Seats
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  RSVP
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Seating
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  WhatsApp
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleGuests.map((guest) => {
                const members = guest.members ?? [];
                const expandable = members.length > 1;
                const expanded =
                  expandable &&
                  toggledIds.has(guest.id) !== status.startsWith(PERSON_FILTER_PREFIX);

                return (
                <Fragment key={guest.id}>
                <tr className="hover:bg-slate-50">
                  <td className="pl-4 pr-0 py-3 w-10">
                    {expandable && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded(guest.id)}
                        aria-expanded={expanded}
                        aria-label={`${expanded ? 'Hide' : 'Show'} the ${members.length} people in ${guest.name}`}
                        title={expanded ? 'Hide people' : `Show ${members.length} people`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-300 text-base font-semibold leading-none text-slate-600 hover:bg-slate-100"
                      >
                        {expanded ? '−' : '+'}
                      </button>
                    )}
                  </td>
                  <td className="pl-3 pr-0 py-3 w-8">
                    <input
                      type="checkbox"
                      aria-label={'Select ' + guest.name}
                      checked={selectedIds.has(guest.id)}
                      onChange={() => toggleSelected(guest.id)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                  </td>
                  <td className="px-4 py-3 font-medium">{guest.name}</td>
                  <td className="px-4 py-3 font-mono text-xs">{guest.code}</td>
                  <td className="px-4 py-3 text-slate-600">{guest.relationship}</td>
                  <td className="px-4 py-3 font-stat">{guest.slotCount}</td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        'inline-block px-2 py-0.5 rounded-full text-xs font-semibold ' +
                        (STATUS_STYLES[guest.rsvpDetail ?? guest.rsvpStatus] ?? 'bg-slate-100 text-slate-700')
                      }
                    >
                      {RSVP_DETAIL_LABELS[guest.rsvpDetail ?? guest.rsvpStatus] ?? guest.rsvpStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <SeatingBadge info={seatingStatus[guest.id]} />
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {guest.whatsappNumber ? (
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setReminderGuest(guest)}
                          className="text-emerald-700 hover:text-emerald-900 hover:underline"
                          title="Message on WhatsApp"
                        >
                          {guest.whatsappNumber}
                        </button>
                        <MessageTicks events={messageEvents[guest.id] ?? []} guest={guest} />
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEdit(guest)}
                      className="text-slate-600 hover:text-slate-900 font-semibold mr-3"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(guest)}
                      disabled={busy}
                      className="text-rose-600 hover:text-rose-800 font-semibold disabled:opacity-50"
                    >
                      Remove
                    </button>
                  </td>
                </tr>
                {expanded &&
                  members.map((member) => {
                    const info =
                      MEMBER_STATUS[member.awaitingApproval ? 'awaiting' : member.rsvpStatus] ??
                      MEMBER_STATUS.pending;
                    return (
                      <tr key={member.id} className="bg-slate-50/70">
                        <td colSpan={2} />
                        <td colSpan={4} className="px-4 py-2 text-slate-700">
                          <span className="mr-2 text-slate-400" aria-hidden="true">↳</span>
                          {member.name}
                        </td>
                        <td className="px-4 py-2">
                          <span
                            className={
                              'inline-block px-2 py-0.5 rounded-full text-xs font-semibold ' + info.style
                            }
                          >
                            {info.label}
                          </span>
                        </td>
                        <td colSpan={3} className="px-4 py-2 text-xs text-slate-500">
                          {member.declineRequested && 'Asked to decline'}
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {visibleGuests.length === 0 && (
          <p className="px-4 py-10 text-center text-sm text-slate-500">
            {filtersActive
              ? 'No guests match these filters.'
              : 'No guests yet. Add your first guest to get started.'}
          </p>
        )}
      </div>

      <p className="mt-3 text-xs text-slate-500">
        Showing {visibleGuests.length} guest{visibleGuests.length === 1 ? '' : 's'}.
      </p>

      {confirmDialog && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2 id="confirm-title" className="font-semibold text-lg">
              {confirmDialog.title}
            </h2>
            <div className="mt-2 space-y-2 text-sm text-slate-600">
              {confirmDialog.body.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
              <p className="font-semibold text-slate-800">Are you sure?</p>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  void action();
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {reminderGuest && (
        <GuestMessageModal
          guest={reminderGuest}
          party={party}
          siteUrl={siteUrl}
          weddingDate={weddingDate}
          venueName={venueName}
          templates={templates}
          onEventsChange={(events) =>
            setMessageEvents((current) => ({ ...current, [reminderGuest.id]: events }))
          }
          confirmed={confirmedSend}
          onClose={() => setReminderGuest(null)}
        />
      )}

      <SendConfirm
        party={party}
        onConfirmed={(sent) => {
          setConfirmedSend(sent);
          setMessageEvents((current) => ({
            ...current,
            [sent.guestId]: [
              ...(current[sent.guestId] ?? []).filter((entry) => entry.eventName !== sent.eventName),
              { eventName: sent.eventName, isCompleted: true },
            ],
          }));
        }}
      />
    </div>
  );
}
