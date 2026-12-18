/**
 * The numbers behind the Attendance page and the dashboard: the people who arrived and
 * the gifts, added up from the gift envelopes, against who said yes. Pure, no I/O.
 *
 * Who is "invited" and who "said yes" is worked out exactly as the RSVP dashboard does
 * (computeCodeBreakdown in src/admin/guestQueries.js): a party with named people is
 * counted person by person; an older headcount-only party goes by its stored status and
 * seat count. A test keeps the two from drifting apart.
 */

export const NOT_LISTED = 'Not on guest list';

/** People invited and people who said yes, for one party. */
export function partyHeadcounts(guest, inviteeList = [], responseByGuestId = new Map()) {
  const people = inviteeList.filter(
    (invitee) => invitee.guestId === guest.id && invitee.approvalStatus === 'approved'
  );
  if (people.length > 0) {
    return { invited: people.length, saidYes: people.filter((p) => p.rsvpStatus === 'accepted').length };
  }

  const invited = guest.slotCount ?? 0;
  if (guest.rsvpStatus !== 'accepted') return { invited, saidYes: 0 };
  const response = responseByGuestId.get(guest.id);
  return { invited, saidYes: Math.min(invited, response?.participantNames?.length || invited) };
}

const emptyTotals = () => ({
  parties: 0,
  invited: 0,
  saidYes: 0,
  envelopes: 0,
  arrived: 0,
  fromList: 0,
  typedIn: 0,
  notYetMarked: 0,
  cameWithoutYes: 0,
  giftTotal: 0,
  giftEnvelopes: 0,
});

const withAverage = (totals) => ({
  ...totals,
  averagePerHead: totals.arrived > 0 ? totals.giftTotal / totals.arrived : null,
});

function addInto(target, row) {
  for (const key of Object.keys(target)) target[key] += row[key] ?? 0;
}

/**
 * @param {{ guests: any[], invitees?: any[], responses?: any[], entries?: any[] }} input
 *   `entries` are the saved envelopes ({ guestId, groupName, giftAmount, people: [{ inviteeId, isTyped }] }).
 */
export function computeAttendanceSummary({ guests = [], invitees = [], responses = [], entries = [] }) {
  const responseByGuestId = new Map(responses.map((response) => [response.guestId, response]));
  const inviteeById = new Map(invitees.map((invitee) => [invitee.id, invitee]));
  const countedInviteeIds = new Set(entries.flatMap((entry) => entry.people.map((person) => person.inviteeId).filter(Boolean)));

  const totals = emptyTotals();
  const groups = new Map();
  const groupFor = (name) => {
    if (!groups.has(name)) groups.set(name, emptyTotals());
    return groups.get(name);
  };
  const add = (name, row) => {
    addInto(totals, row);
    addInto(groupFor(name), row);
  };

  // Invitations and who said yes, with the yes-people not yet marked as arrived.
  for (const guest of guests.filter((entry) => !entry.isDeleted)) {
    const { invited, saidYes } = partyHeadcounts(guest, invitees, responseByGuestId);
    const accepted = invitees.filter(
      (invitee) => invitee.guestId === guest.id && invitee.approvalStatus === 'approved' && invitee.rsvpStatus === 'accepted'
    );
    const hasNamedPeople = invitees.some((invitee) => invitee.guestId === guest.id && invitee.approvalStatus === 'approved');
    // A headcount-only party has no names to tick, so its yes-people can only be typed in.
    const marked = hasNamedPeople ? accepted.filter((invitee) => countedInviteeIds.has(invitee.id)).length : 0;
    add(guest.relationship || 'Other', { parties: 1, invited, saidYes, notYetMarked: Math.max(0, saidYes - marked) });
  }

  // The envelopes themselves.
  for (const entry of entries) {
    const arrived = entry.people.length;
    const typedIn = entry.people.filter((person) => person.isTyped).length;
    const withoutYes = entry.people.filter((person) => {
      if (person.isTyped || !person.inviteeId) return false;
      const invitee = inviteeById.get(person.inviteeId);
      return invitee && invitee.rsvpStatus !== 'accepted';
    }).length;
    const hasAmount = entry.giftAmount !== null && entry.giftAmount !== undefined;
    add(entry.groupName || NOT_LISTED, {
      envelopes: 1,
      arrived,
      typedIn,
      fromList: arrived - typedIn,
      cameWithoutYes: withoutYes,
      giftTotal: hasAmount ? entry.giftAmount : 0,
      giftEnvelopes: hasAmount ? 1 : 0,
    });
  }

  return {
    totals: withAverage(totals),
    byGroup: [...groups.entries()]
      .map(([group, values]) => ({ group, ...values }))
      .sort((a, b) => (a.group === NOT_LISTED) - (b.group === NOT_LISTED) || a.group.localeCompare(b.group)),
  };
}

/** Adds two sides' totals (both sides together). */
export function combineTotals(a, b) {
  const totals = emptyTotals();
  addInto(totals, a);
  addInto(totals, b);
  return withAverage(totals);
}
