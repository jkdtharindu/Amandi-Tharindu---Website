import { listAllInvitees, listAllRsvpResponses, listGuestsByParty } from '../admin/adminRepo.js';
import { listPartyMembers } from '../admin/rsvpDetail.js';
import { listGiftEntriesByParty } from './giftEntryRepo.js';
import { combineTotals, computeAttendanceSummary, partyHeadcounts } from './attendanceSummary.js';

/**
 * Everything the Attendance page and the dashboard need, for the signed-in side: its own
 * envelopes and summary, the guests to pick from, the other side's summary and both
 * together. The other side contributes totals only, never envelopes, names or people,
 * the same rule as the dashboard's "other party" cards.
 *
 * @param {'bride' | 'groom'} party
 */
export async function loadAttendanceOverview(party) {
  const otherParty = party === 'bride' ? 'groom' : 'bride';
  const [sideGuests, otherGuests, invitees, responses, side, other] = await Promise.all([
    listGuestsByParty(party),
    listGuestsByParty(otherParty),
    listAllInvitees(),
    listAllRsvpResponses(),
    listGiftEntriesByParty(party),
    listGiftEntriesByParty(otherParty),
  ]);

  const sideSummary = computeAttendanceSummary({ guests: sideGuests, invitees, responses, entries: side.entries });
  const otherSummary = computeAttendanceSummary({ guests: otherGuests, invitees, responses, entries: other.entries });
  const responseByGuestId = new Map(responses.map((response) => [response.guestId, response]));

  // Which envelope already counts each listed person, so nobody is picked twice.
  const countedIn = new Map();
  for (const entry of side.entries) {
    for (const person of entry.people) {
      if (person.inviteeId) countedIn.set(person.inviteeId, { entryId: entry.id, entryNo: entry.no });
    }
  }

  const guests = sideGuests
    .map((guest) => ({
      id: guest.id,
      name: guest.name,
      code: guest.code,
      relationship: guest.relationship,
      ...partyHeadcounts(guest, invitees, responseByGuestId),
      members: listPartyMembers(guest, invitees)
        .filter((member) => !member.awaitingApproval)
        .map((member) => ({
          id: member.id,
          name: member.name,
          rsvpStatus: member.rsvpStatus,
          countedInEntryId: countedIn.get(member.id)?.entryId ?? null,
          countedInEntryNo: countedIn.get(member.id)?.entryNo ?? null,
        })),
    }))
    .sort((a, b) => (a.relationship || '').localeCompare(b.relationship || '') || a.name.localeCompare(b.name));

  return {
    ready: side.ready && other.ready,
    summaries: {
      side: sideSummary,
      other: otherSummary,
      both: { totals: combineTotals(sideSummary.totals, otherSummary.totals) },
    },
    entries: side.entries,
    guests,
  };
}

/** The summaries only, for the dashboard. Never throws: the dashboard still shows its RSVP numbers. */
export async function loadAttendanceDashboard(party) {
  try {
    const overview = await loadAttendanceOverview(party);
    return overview.ready ? overview.summaries : null;
  } catch (error) {
    console.error('loadAttendanceDashboard failed, hiding the attendance summary:', error);
    return null;
  }
}
