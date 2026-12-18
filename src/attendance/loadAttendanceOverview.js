import { listAllInvitees, listAllRsvpResponses, listGuestsByParty } from '../admin/adminRepo.js';
import { listPartyMembers } from '../admin/rsvpDetail.js';
import { listAttendanceByParty } from './attendanceRepo.js';
import { combineTotals, computeAttendanceSummary, partyHeadcounts } from './attendanceSummary.js';

/**
 * Everything the Attendance page and the dashboard card need, for the signed-in side:
 * its own summary (with a row per invitation to fill in), the other side's summary and both
 * together. The other side contributes counts and totals only, never rows or names,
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
    listAttendanceByParty(party),
    listAttendanceByParty(otherParty),
  ]);

  const sideSummary = computeAttendanceSummary({ guests: sideGuests, invitees, responses, attendance: side.records });
  const otherSummary = computeAttendanceSummary({ guests: otherGuests, invitees, responses, attendance: other.records });
  const responseByGuestId = new Map(responses.map((response) => [response.guestId, response]));
  const recordByGuestId = new Map(side.records.map((record) => [record.guestId, record]));

  const rows = sideGuests.map((guest) => {
    const record = recordByGuestId.get(guest.id);
    return {
      id: guest.id,
      name: guest.name,
      code: guest.code,
      relationship: guest.relationship,
      rsvpStatus: guest.rsvpStatus,
      ...partyHeadcounts(guest, invitees, responseByGuestId),
      members: listPartyMembers(guest, invitees)
        .filter((member) => !member.awaitingApproval)
        .map(({ id, name, rsvpStatus }) => ({ id, name, rsvpStatus })),
      attendedCount: record?.attendedCount ?? null,
      isEstimate: record?.isEstimate ?? false,
      giftAmount: record?.giftAmount ?? null,
      giftNote: record?.giftNote ?? '',
    };
  });

  return {
    ready: side.ready && other.ready,
    summaries: {
      side: sideSummary,
      other: otherSummary,
      both: { totals: combineTotals(sideSummary.totals, otherSummary.totals) },
    },
    rows,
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
