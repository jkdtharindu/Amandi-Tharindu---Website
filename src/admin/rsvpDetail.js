/**
 * A finer RSVP status for the admin guest list, worked out from the people in
 * each party. The stored `rsvpStatus` (pending / accepted / declined) is NOT
 * changed -- seating, messaging and the dashboard all still use it. This is
 * only a label and a filter for the guest list.
 *
 *   accepted_all     every approved person accepted ("Totally accepted")
 *   accepted_partial at least one accepted, but not everyone
 *   declined_partial nobody accepted; some declined, the rest have not answered
 *   declined         every approved person declined
 *   pending          nobody has answered yet
 *
 * A party with no named people (older, headcount-only) falls back to its
 * stored status: accepted counts as totally accepted.
 */

export const RSVP_DETAIL_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'accepted_partial', label: 'Accepted partially' },
  { value: 'accepted_all', label: 'Totally accepted' },
  { value: 'declined_partial', label: 'Declined partially' },
  { value: 'declined', label: 'Declined' },
];

export const RSVP_DETAIL_LABELS = Object.fromEntries(
  RSVP_DETAIL_OPTIONS.map((option) => [option.value, option.label])
);

/**
 * Filters that look at single people: a party matches when at least one of its
 * people is in that state. Shown in the same dropdown as the party statuses, so
 * the values carry a `person:` prefix to keep the two apart.
 */
export const PERSON_FILTER_PREFIX = 'person:';

export const PERSON_FILTER_OPTIONS = [
  { value: 'person:accepted', label: 'Anyone accepted' },
  { value: 'person:declined', label: 'Anyone declined' },
  { value: 'person:pending', label: 'Anyone pending' },
  { value: 'person:awaiting', label: 'Awaiting approval' },
  { value: 'person:decline_requested', label: 'Asked to decline' },
];

/**
 * Whether a guest (carrying `members`) matches one of the filters above. A
 * party with no approved named people (older, headcount-only) is matched on its
 * stored status instead.
 */
export function matchesPersonFilter(guest, filter) {
  const wanted = String(filter).slice(PERSON_FILTER_PREFIX.length);
  const members = guest.members ?? [];

  if (wanted === 'awaiting') return members.some((member) => member.awaitingApproval);
  if (wanted === 'decline_requested') return members.some((member) => member.declineRequested);

  const approved = members.filter((member) => !member.awaitingApproval);
  if (approved.length === 0) return guest.rsvpStatus === wanted;
  return approved.some((member) => member.rsvpStatus === wanted);
}

export function deriveRsvpDetail(guest, inviteeList = []) {
  const people = inviteeList.filter(
    (invitee) => invitee.guestId === guest.id && invitee.approvalStatus === 'approved'
  );

  if (people.length === 0) {
    if (guest.rsvpStatus === 'accepted') return 'accepted_all';
    if (guest.rsvpStatus === 'declined') return 'declined';
    return 'pending';
  }

  const accepted = people.filter((person) => person.rsvpStatus === 'accepted').length;
  const declined = people.filter((person) => person.rsvpStatus === 'declined').length;

  if (accepted === people.length) return 'accepted_all';
  if (declined === people.length) return 'declined';
  if (accepted > 0) return 'accepted_partial';
  if (declined > 0) return 'declined_partial';
  return 'pending';
}

/**
 * The named people on one invitation, for the guest list's expandable rows:
 * approved people and those waiting for approval (rejected ones are left out),
 * in the order they were added.
 */
export function listPartyMembers(guest, inviteeList = []) {
  return inviteeList
    .filter((invitee) => invitee.guestId === guest.id && invitee.approvalStatus !== 'rejected')
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((invitee) => ({
      id: invitee.id,
      name: invitee.name,
      rsvpStatus: invitee.rsvpStatus,
      awaitingApproval: invitee.approvalStatus === 'pending_approval',
      declineRequested: Boolean(invitee.declineRequested),
    }));
}

/**
 * Whether nobody on the invitation still has to answer, so an RSVP reminder would
 * be pointless. A party with no named people goes by its stored status.
 */
export function hasFullyAnswered(guest, inviteeList = []) {
  const people = inviteeList.filter(
    (invitee) => invitee.guestId === guest.id && invitee.approvalStatus === 'approved'
  );
  if (people.length === 0) return guest.rsvpStatus !== 'pending';
  return people.every((person) => person.rsvpStatus !== 'pending');
}

/** Adds `rsvpDetail`, `answeredInFull` and `members` to every guest. */
export function withRsvpDetail(guests = [], inviteeList = []) {
  return guests.map((guest) => ({
    ...guest,
    rsvpDetail: deriveRsvpDetail(guest, inviteeList),
    answeredInFull: hasFullyAnswered(guest, inviteeList),
    members: listPartyMembers(guest, inviteeList),
  }));
}
