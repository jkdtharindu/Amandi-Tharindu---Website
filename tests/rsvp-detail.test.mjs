import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveRsvpDetail, withRsvpDetail } from '../src/admin/rsvpDetail.js';
import { filterGuests } from '../src/admin/guestQueries.js';

const guest = { id: 'g1', rsvpStatus: 'pending' };
const person = (rsvpStatus, approvalStatus = 'approved') => ({ guestId: 'g1', rsvpStatus, approvalStatus });

test('nobody answered is pending', () => {
  assert.equal(deriveRsvpDetail(guest, [person('pending'), person('pending')]), 'pending');
});
test('everyone accepted is totally accepted', () => {
  assert.equal(deriveRsvpDetail(guest, [person('accepted'), person('accepted')]), 'accepted_all');
});
test('some accepted, rest pending or declined is accepted partially', () => {
  assert.equal(deriveRsvpDetail(guest, [person('accepted'), person('pending')]), 'accepted_partial');
  assert.equal(deriveRsvpDetail(guest, [person('accepted'), person('declined')]), 'accepted_partial');
});
test('some declined, none accepted, is declined partially', () => {
  assert.equal(deriveRsvpDetail(guest, [person('declined'), person('pending')]), 'declined_partial');
});
test('everyone declined is declined', () => {
  assert.equal(deriveRsvpDetail(guest, [person('declined'), person('declined')]), 'declined');
});
test('people waiting for approval are ignored', () => {
  assert.equal(deriveRsvpDetail(guest, [person('accepted'), person('pending', 'pending_approval')]), 'accepted_all');
});
test('a party with no people uses its stored status', () => {
  assert.equal(deriveRsvpDetail({ id: 'x', rsvpStatus: 'accepted' }, []), 'accepted_all');
  assert.equal(deriveRsvpDetail({ id: 'x', rsvpStatus: 'declined' }, []), 'declined');
  assert.equal(deriveRsvpDetail({ id: 'x', rsvpStatus: 'pending' }, []), 'pending');
});
test('each guest carries its own people, in order, without rejected ones', () => {
  const named = (name, displayOrder, approvalStatus = 'approved', guestId = 'g1') => ({
    id: name, name, guestId, displayOrder, approvalStatus, rsvpStatus: 'pending',
  });
  const [row] = withRsvpDetail([guest], [
    named('second', 1),
    named('waiting', 2, 'pending_approval'),
    named('first', 0),
    named('refused', 3, 'rejected'),
    named('other-party', 0, 'approved', 'g2'),
  ]);
  assert.deepEqual(row.members.map((m) => m.name), ['first', 'second', 'waiting']);
  assert.deepEqual(row.members.map((m) => m.awaitingApproval), [false, false, true]);
});

test('the guest list status filter understands the new values', () => {
  const list = withRsvpDetail([guest], [person('accepted'), person('pending')]);
  assert.equal(filterGuests(list, { status: 'accepted_partial' }).length, 1);
  assert.equal(filterGuests(list, { status: 'accepted_all' }).length, 0);
  assert.equal(filterGuests(list, { status: 'pending' }).length, 0);
});

test('person filters show a party when at least one of its people matches', () => {
  const named = (rsvpStatus, extra = {}) => ({
    guestId: 'g1', name: 'x', displayOrder: 0, approvalStatus: 'approved', rsvpStatus, ...extra,
  });
  const list = withRsvpDetail([guest], [
    named('accepted'),
    named('declined', { declineRequested: true }),
  ]);
  const count = (status) => filterGuests(list, { status }).length;
  assert.equal(count('person:accepted'), 1);
  assert.equal(count('person:declined'), 1);
  assert.equal(count('person:decline_requested'), 1);
  assert.equal(count('person:pending'), 0);
  assert.equal(count('person:awaiting'), 0);
});

test('a person waiting for approval counts as waiting, not as pending', () => {
  const list = withRsvpDetail([guest], [
    { guestId: 'g1', displayOrder: 0, approvalStatus: 'approved', rsvpStatus: 'accepted' },
    { guestId: 'g1', displayOrder: 1, approvalStatus: 'pending_approval', rsvpStatus: 'pending' },
  ]);
  assert.equal(filterGuests(list, { status: 'person:awaiting' }).length, 1);
  assert.equal(filterGuests(list, { status: 'person:pending' }).length, 0);
});

test('a party with no named people is matched on its stored status', () => {
  const list = withRsvpDetail([{ id: 'x', rsvpStatus: 'declined' }], []);
  assert.equal(filterGuests(list, { status: 'person:declined' }).length, 1);
  assert.equal(filterGuests(list, { status: 'person:accepted' }).length, 0);
});
