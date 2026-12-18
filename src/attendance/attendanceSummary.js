/**
 * The numbers behind the Attendance page and the dashboard card: who came, who was
 * expected, and the gifts, split by group. Pure, no I/O: it takes the guests,
 * their people and the saved attendance and returns plain objects.
 *
 * What counts as "expected" matches the RSVP dashboard (computeCodeBreakdown in
 * src/admin/guestQueries.js): a party with named people is counted person by
 * person; an older headcount-only party goes by its stored status and seat count.
 * A test keeps the two from drifting apart.
 */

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
  attendedConfirmed: 0,
  attendedEstimated: 0,
  attended: 0,
  recordedParties: 0,
  notRecordedParties: 0,
  extraBeyondRsvp: 0,
  giftTotal: 0,
  giftParties: 0,
  noteOnlyParties: 0,
});

function addInto(target, row) {
  for (const key of Object.keys(target)) target[key] += row[key] ?? 0;
}

/**
 * @param {{ guests: any[], invitees?: any[], responses?: any[], attendance?: any[] }} input
 *   `attendance` is the saved records ({ guestId, attendedCount, isEstimate, giftAmount, giftNote }).
 */
export function computeAttendanceSummary({ guests = [], invitees = [], responses = [], attendance = [] }) {
  const recordByGuestId = new Map(attendance.map((record) => [record.guestId, record]));
  const responseByGuestId = new Map(responses.map((response) => [response.guestId, response]));
  const totals = emptyTotals();
  const groups = new Map();

  for (const guest of guests.filter((entry) => !entry.isDeleted)) {
    const { invited, saidYes } = partyHeadcounts(guest, invitees, responseByGuestId);
    const record = recordByGuestId.get(guest.id);
    const attended = record?.attendedCount ?? null;
    const hasGiftAmount = record?.giftAmount !== null && record?.giftAmount !== undefined;

    const row = {
      parties: 1,
      invited,
      saidYes,
      attendedConfirmed: attended !== null && !record.isEstimate ? attended : 0,
      attendedEstimated: attended !== null && record.isEstimate ? attended : 0,
      attended: attended ?? 0,
      recordedParties: attended !== null ? 1 : 0,
      // Only parties that said yes are "still to record"; a party that declined needs nothing.
      notRecordedParties: attended === null && saidYes > 0 ? 1 : 0,
      extraBeyondRsvp: attended !== null ? Math.max(0, attended - saidYes) : 0,
      giftTotal: hasGiftAmount ? record.giftAmount : 0,
      giftParties: hasGiftAmount ? 1 : 0,
      noteOnlyParties: !hasGiftAmount && record?.giftNote ? 1 : 0,
    };

    addInto(totals, row);
    const group = guest.relationship || 'Other';
    if (!groups.has(group)) groups.set(group, emptyTotals());
    addInto(groups.get(group), row);
  }

  return {
    totals: { ...totals, averageGiftPerHead: totals.attended > 0 ? totals.giftTotal / totals.attended : null },
    byGroup: [...groups.entries()]
      .map(([group, values]) => ({ group, ...values }))
      .sort((a, b) => a.group.localeCompare(b.group)),
  };
}

/** Adds two summaries' totals (both sides together). */
export function combineTotals(a, b) {
  const totals = emptyTotals();
  addInto(totals, a);
  addInto(totals, b);
  return { ...totals, averageGiftPerHead: totals.attended > 0 ? totals.giftTotal / totals.attended : null };
}
