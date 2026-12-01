import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTableArrangementExport,
  buildTableArrangementSummary,
} from '../src/table-arrangement/tableArrangementExport.js';
import {
  listSeatingTables,
  createSeatingTable,
  deleteSeatingTable,
  assignGuestToSeat,
  unassignGuestFromSeat,
  listUnassignedGuests,
  listAssignedGuests,
  getGuestWithTableAssignment,
  getProbableAttendanceSummary,
  setProbableAttendeeBuffer,
  listUnassignedProbableAttendees,
  assignProbableAttendeeToSeat,
  unassignProbableAttendeeFromSeat,
  listUnassignedInvitees,
  assignInviteeToSeat,
  unassignInviteeFromSeat,
  unassignSeatByInviteeId,
} from '../src/table-arrangement/tableArrangementRepo.js';
import { seatingTables } from '../src/data/tableArrangementStore.js';
import { guestStore } from '../src/data/guestStore.js';
import { probableAttendees } from '../src/data/probableAttendeesStore.js';
import { invitees } from '../src/data/inviteesStore.js';
import { createInviteesForGuest } from '../src/invitees/inviteesRepo.js';

// Table Arrangement (P2).
//
// The repo tests below exercise the in-memory path, which is what runs whenever
// DATABASE_URL is unset. That path is not a convenience: without it the admin
// nav link 500s on every admin page, since the nav is rendered by the shared
// adminPageWrapper.

const SEEDED_GUESTS = [
  { id: 'g1', code: 'A-001', name: 'Anula Gunasekara', relationship: 'Family', slotCount: 1, rsvpStatus: 'accepted', isDeleted: false },
  { id: 'g2', code: 'A-002', name: 'Nimal Silva', relationship: 'Family', slotCount: 2, rsvpStatus: 'accepted', isDeleted: false },
  { id: 'g3', code: 'A-003', name: 'Kumara Perera', relationship: 'Friend', slotCount: 1, rsvpStatus: 'declined', isDeleted: false },
  { id: 'g4', code: 'A-004', name: 'Sunil Fernando', relationship: 'Friend', slotCount: 1, rsvpStatus: 'pending', isDeleted: false },
  { id: 'g5', code: 'A-005', name: 'Removed Person', relationship: 'Friend', slotCount: 1, rsvpStatus: 'accepted', isDeleted: true },
];

function resetStores() {
  seatingTables.length = 0;
  guestStore.length = 0;
  guestStore.push(...SEEDED_GUESTS.map((guest) => ({ ...guest })));
  probableAttendees.length = 0;
  invitees.length = 0;
}

// --- Export -----------------------------------------------------------------

test('the export always emits its header row, even with no tables', () => {
  const tsv = buildTableArrangementExport([]);
  assert.equal(
    tsv,
    'Table,Table Name,Side,Seat,Guest Name,Contact,Dietary Requirements,Special Notes,Table Status\n'
  );
});

test('a table with no seats still gets a row, so it is not silently dropped', () => {
  const tsv = buildTableArrangementExport([
    { table_number: 3, table_name: 'Overflow', side: 'common', seats: [] },
  ]);
  const rows = tsv.trimEnd().split('\n');

  assert.equal(rows.length, 2, 'header plus the empty table');
  assert.match(rows[1], /^3,Overflow,Common,—,\(No seats assigned\)/);
});

test('unassigned seats are labelled rather than left blank', () => {
  const tsv = buildTableArrangementExport([
    {
      table_number: 1,
      table_name: 'Head Table',
      seats: [
        { seatNumber: 1, guestId: 'g1', guestName: 'Anula Gunasekara' },
        { seatNumber: 2, guestId: null, guestName: null },
      ],
    },
  ]);
  const rows = tsv.trimEnd().split('\n');

  assert.equal(rows.length, 3);
  assert.match(rows[1], /Anula Gunasekara/);
  assert.match(rows[2], /\(Unassigned\)/);
});

test('leading formula characters are neutralised so Excel does not execute them', () => {
  const tsv = buildTableArrangementExport([
    {
      table_number: 1,
      table_name: '',
      seats: [
        { seatNumber: 1, guestId: 'g1', guestName: '=HYPERLINK("http://evil.test")' },
        { seatNumber: 2, guestId: 'g2', guestName: '+1 555 0100' },
        { seatNumber: 3, guestId: 'g3', guestName: '@lookup' },
        { seatNumber: 4, guestId: 'g4', guestName: '-5' },
      ],
    },
  ]);

  assert.match(tsv, /'=HYPERLINK/, 'formula prefix is quoted out');
  assert.match(tsv, /'\+1 555 0100/);
  assert.match(tsv, /'@lookup/);
  assert.match(tsv, /'-5/);
});

test('commas, newlines and quotes inside a value cannot break the column layout', () => {
  const tsv = buildTableArrangementExport([
    {
      table_number: 1,
      table_name: '',
      seats: [
        {
          seatNumber: 1,
          guestId: 'g1',
          guestName: 'Anula',
          dietaryRequirements: 'nuts, dairy',
          specialNotes: 'says "no seafood"',
        },
      ],
    },
  ]);

  assert.match(tsv, /"nuts, dairy"/, 'a value with a comma is wrapped in quotes');
  assert.match(tsv, /"says ""no seafood"""/, 'inner quotes are doubled');
});

test('the summary counts capacity, assignment and the gap between them', () => {
  const summary = buildTableArrangementSummary([
    {
      table_number: 1,
      capacity: 4,
      seats: [
        { seatNumber: 1, guestId: 'g1', guestName: 'Anula' },
        { seatNumber: 2, guestId: 'g2', guestName: 'Nimal' },
        { seatNumber: 3, guestId: null },
        { seatNumber: 4, guestId: null },
      ],
    },
    { table_number: 2, capacity: 6, seats: [] },
  ]);

  assert.match(summary, /Total Tables,2/);
  assert.match(summary, /Total Capacity,10/);
  assert.match(summary, /Assigned Guests,2/);
  assert.match(summary, /Unassigned Seats,8/);
});

test('dietary requirements and special notes only appear when there are some', () => {
  const withNone = buildTableArrangementSummary([
    { table_number: 1, capacity: 1, seats: [{ seatNumber: 1, guestId: 'g1', guestName: 'Anula' }] },
  ]);
  assert.doesNotMatch(withNone, /DIETARY REQUIREMENTS/);
  assert.doesNotMatch(withNone, /SPECIAL NOTES/);

  const withSome = buildTableArrangementSummary([
    {
      table_number: 1,
      capacity: 1,
      seats: [
        {
          seatNumber: 1,
          guestId: 'g1',
          guestName: 'Anula',
          dietaryRequirements: 'vegetarian',
          specialNotes: 'wheelchair access',
        },
      ],
    },
  ]);
  assert.match(withSome, /DIETARY REQUIREMENTS/);
  assert.match(withSome, /vegetarian/);
  assert.match(withSome, /SPECIAL NOTES/);
  assert.match(withSome, /wheelchair access/);
});

test('a ProbableAttendee-occupied seat exports its placeholder label, not a real name (P1-16)', () => {
  const tsv = buildTableArrangementExport([
    {
      table_number: 1,
      table_name: '',
      seats: [
        { seatNumber: 1, guestId: null, guestName: null, probableAttendeeId: 'p1', probableAttendeeLabel: 'Probable (Declined) #1' },
      ],
    },
  ]);
  const rows = tsv.trimEnd().split('\n');

  assert.match(rows[1], /Probable \(Declined\) #1/);
  assert.doesNotMatch(rows[1], /\(Unassigned\)/);
});

test('the summary counts a ProbableAttendee-occupied seat as assigned (P1-16)', () => {
  const summary = buildTableArrangementSummary([
    {
      table_number: 1,
      capacity: 2,
      seats: [
        { seatNumber: 1, guestId: null, probableAttendeeId: 'p1', probableAttendeeLabel: 'Probable (Pending) #1', dietaryRequirements: 'vegetarian' },
        { seatNumber: 2, guestId: null, probableAttendeeId: null },
      ],
    },
  ]);

  assert.match(summary, /Assigned Guests,1/);
  assert.match(summary, /Unassigned Seats,1/);
  assert.match(summary, /Probable \(Pending\) #1/, 'the placeholder label is used for the dietary requirements row');
});

test('a requirement on an unassigned seat is not counted', () => {
  const summary = buildTableArrangementSummary([
    {
      table_number: 1,
      capacity: 2,
      seats: [
        { seatNumber: 1, guestId: null, dietaryRequirements: 'stale leftover' },
        { seatNumber: 2, guestId: 'g1', guestName: 'Anula' },
      ],
    },
  ]);

  assert.match(summary, /Dietary Requirements,0/);
  assert.doesNotMatch(summary, /stale leftover/);
});

// --- Repo (in-memory path) --------------------------------------------------

test('creating a table generates exactly `capacity` empty seats', async (t) => {
  resetStores();
  t.after(resetStores);

  const table = await createSeatingTable({ tableNumber: 1, tableName: 'Head Table', capacity: 8 });

  assert.equal(table.table_number, 1);
  assert.equal(table.table_name, 'Head Table');
  assert.equal(table.seats.length, 8);
  assert.deepEqual(
    table.seats.map((seat) => seat.seatNumber),
    [1, 2, 3, 4, 5, 6, 7, 8]
  );
  assert.ok(table.seats.every((seat) => seat.guestId === null));
});

test('a table with no seats reports an empty array, never a phantom seat', async (t) => {
  resetStores();
  t.after(resetStores);

  await createSeatingTable({ tableNumber: 1, capacity: 0 });
  const [table] = await listSeatingTables();

  assert.deepEqual(table.seats, [], 'an empty table has zero seats, not one null-filled seat');
});

test('duplicate table numbers are rejected', async (t) => {
  resetStores();
  t.after(resetStores);

  await createSeatingTable({ tableNumber: 4, capacity: 2 });
  await assert.rejects(
    () => createSeatingTable({ tableNumber: 4, capacity: 2 }),
    /already exists/
  );
});

test('tables list in table-number order regardless of creation order', async (t) => {
  resetStores();
  t.after(resetStores);

  await createSeatingTable({ tableNumber: 3, capacity: 1 });
  await createSeatingTable({ tableNumber: 1, capacity: 1 });
  await createSeatingTable({ tableNumber: 2, capacity: 1 });

  const tables = await listSeatingTables();
  assert.deepEqual(tables.map((table) => table.table_number), [1, 2, 3]);
});

test('assigning a guest resolves their name on read', async (t) => {
  resetStores();
  t.after(resetStores);

  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  await assignGuestToSeat(table.seats[0].id, 'g2', { dietaryRequirements: 'vegetarian' });

  const [refreshed] = await listSeatingTables();
  assert.equal(refreshed.seats[0].guestId, 'g2');
  assert.equal(refreshed.seats[0].guestName, 'Nimal Silva');
  assert.equal(refreshed.seats[0].dietaryRequirements, 'vegetarian');
});

test('one guest cannot occupy two seats', async (t) => {
  resetStores();
  t.after(resetStores);

  const table = await createSeatingTable({ tableNumber: 1, capacity: 3 });
  await assignGuestToSeat(table.seats[0].id, 'g1');

  await assert.rejects(
    () => assignGuestToSeat(table.seats[1].id, 'g1'),
    /already assigned/
  );

  const [refreshed] = await listSeatingTables();
  assert.equal(refreshed.seats[1].guestId, null, 'the rejected seat is left untouched');
});

test('reassigning a guest to the seat they already hold is not a clash', async (t) => {
  resetStores();
  t.after(resetStores);

  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  const seatId = table.seats[0].id;

  await assignGuestToSeat(seatId, 'g1', { dietaryRequirements: 'vegetarian' });
  await assignGuestToSeat(seatId, 'g1', { dietaryRequirements: 'vegan' });

  const [refreshed] = await listSeatingTables();
  assert.equal(refreshed.seats[0].dietaryRequirements, 'vegan');
});

test('unassigning frees the guest to be seated elsewhere', async (t) => {
  resetStores();
  t.after(resetStores);

  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  await assignGuestToSeat(table.seats[0].id, 'g1');
  await unassignGuestFromSeat(table.seats[0].id);

  const [afterUnassign] = await listSeatingTables();
  assert.equal(afterUnassign.seats[0].guestId, null);
  assert.equal(afterUnassign.seats[0].guestName, null);

  await assignGuestToSeat(table.seats[1].id, 'g1');
  const [afterReseat] = await listSeatingTables();
  assert.equal(afterReseat.seats[1].guestId, 'g1');
});

test('only accepted, undeleted, unseated guests are offered for assignment', async (t) => {
  resetStores();
  t.after(resetStores);

  const available = await listUnassignedGuests();
  assert.deepEqual(
    available.map((guest) => guest.id),
    ['g1', 'g2'],
    'declined (g3), pending (g4) and deleted (g5) guests are excluded, sorted by name'
  );

  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  await assignGuestToSeat(table.seats[0].id, 'g1');

  const afterSeating = await listUnassignedGuests();
  assert.deepEqual(afterSeating.map((guest) => guest.id), ['g2'], 'a seated guest drops off the list');
});

test('deleting a table releases everyone sitting at it', async (t) => {
  resetStores();
  t.after(resetStores);

  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  await assignGuestToSeat(table.seats[0].id, 'g1');

  await deleteSeatingTable(table.id);

  assert.deepEqual(await listSeatingTables(), []);
  const available = await listUnassignedGuests();
  assert.ok(available.some((guest) => guest.id === 'g1'), 'the guest is assignable again');
});

test('a guest reports where they are seated', async (t) => {
  resetStores();
  t.after(resetStores);

  const table = await createSeatingTable({ tableNumber: 7, tableName: 'Cousins', capacity: 3 });
  await assignGuestToSeat(table.seats[2].id, 'g2');

  const seated = await getGuestWithTableAssignment('g2');
  assert.equal(seated.table_number, 7);
  assert.equal(seated.seat_number, 3);

  const unseated = await getGuestWithTableAssignment('g1');
  assert.equal(unseated.table_number, null);
  assert.equal(unseated.seat_number, null);
});

// --- ProbableAttendee buffer (P1-16) -----------------------------------------

test('both buckets are always reported, even at zero', async (t) => {
  resetStores();
  t.after(resetStores);

  const summary = await getProbableAttendanceSummary();
  assert.deepEqual(summary, [
    { bucket: 'declined', bufferCount: 0, seatedCount: 0, unseatedCount: 0 },
    { bucket: 'pending', bufferCount: 0, seatedCount: 0, unseatedCount: 0 },
  ]);
});

test('raising a bucket estimate creates that many unseated placeholders', async (t) => {
  resetStores();
  t.after(resetStores);

  await setProbableAttendeeBuffer('declined', 3);

  const unassigned = await listUnassignedProbableAttendees();
  assert.deepEqual(
    unassigned.map((p) => p.label),
    ['Probable (Declined) #1', 'Probable (Declined) #2', 'Probable (Declined) #3']
  );

  const [declined, pending] = await getProbableAttendanceSummary();
  assert.deepEqual(declined, { bucket: 'declined', bufferCount: 3, seatedCount: 0, unseatedCount: 3 });
  assert.equal(pending.bufferCount, 0);
});

test('lowering a bucket estimate removes only unseated placeholders', async (t) => {
  resetStores();
  t.after(resetStores);

  await setProbableAttendeeBuffer('pending', 3);
  const [slot1, , slot3] = await listUnassignedProbableAttendees();
  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  await assignProbableAttendeeToSeat(table.seats[0].id, slot1.id);

  await setProbableAttendeeBuffer('pending', 1);

  const remaining = await listUnassignedProbableAttendees();
  assert.deepEqual(remaining, [], 'the two unseated slots were removed, leaving none unseated');
  const [, pending] = await getProbableAttendanceSummary();
  assert.equal(pending.bufferCount, 1, 'the seated slot survives the reduction');
  assert.equal(pending.seatedCount, 1);
  assert.ok(slot3, 'sanity: three slots existed before the reduction');
});

test('a bucket estimate cannot drop below the number already seated', async (t) => {
  resetStores();
  t.after(resetStores);

  await setProbableAttendeeBuffer('declined', 2);
  const [slot1] = await listUnassignedProbableAttendees();
  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  await assignProbableAttendeeToSeat(table.seats[0].id, slot1.id);

  await assert.rejects(
    () => setProbableAttendeeBuffer('declined', 0),
    /already seated/
  );

  const [declined] = await getProbableAttendanceSummary();
  assert.equal(declined.bufferCount, 2, 'the rejected resize left the buffer untouched');
});

test('rejects an unknown bucket or a negative/non-integer count', async (t) => {
  resetStores();
  t.after(resetStores);

  await assert.rejects(() => setProbableAttendeeBuffer('maybe', 1), /Unknown RSVP bucket/);
  await assert.rejects(() => setProbableAttendeeBuffer('declined', -1), /non-negative/);
  await assert.rejects(() => setProbableAttendeeBuffer('declined', 1.5), /non-negative/);
});

test('a ProbableAttendee can be assigned to a seat and shows its label, never a real name', async (t) => {
  resetStores();
  t.after(resetStores);

  await setProbableAttendeeBuffer('declined', 1);
  const [slot] = await listUnassignedProbableAttendees();
  const table = await createSeatingTable({ tableNumber: 1, capacity: 1 });
  await assignProbableAttendeeToSeat(table.seats[0].id, slot.id, { dietaryRequirements: 'none' });

  const [refreshed] = await listSeatingTables();
  assert.equal(refreshed.seats[0].probableAttendeeId, slot.id);
  assert.equal(refreshed.seats[0].probableAttendeeLabel, 'Probable (Declined) #1');
  assert.equal(refreshed.seats[0].guestId, null);
  assert.equal(refreshed.seats[0].guestName, null);
});

test('one ProbableAttendee cannot occupy two seats', async (t) => {
  resetStores();
  t.after(resetStores);

  await setProbableAttendeeBuffer('pending', 1);
  const [slot] = await listUnassignedProbableAttendees();
  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  await assignProbableAttendeeToSeat(table.seats[0].id, slot.id);

  await assert.rejects(
    () => assignProbableAttendeeToSeat(table.seats[1].id, slot.id),
    /already assigned/
  );
});

// A seat holds one occupant. Until Next Action 59 a different occupant assigned on
// top silently evicted the first; it is now refused, and the seat has to be
// emptied (the screen's Remove) first. The one-occupant end state is unchanged.
test('a seat holds one occupant: a guest and a ProbableAttendee swap places only after the seat is emptied', async (t) => {
  resetStores();
  t.after(resetStores);

  await setProbableAttendeeBuffer('declined', 1);
  const [slot] = await listUnassignedProbableAttendees();
  const table = await createSeatingTable({ tableNumber: 1, capacity: 1 });

  await assignProbableAttendeeToSeat(table.seats[0].id, slot.id);
  await assert.rejects(() => assignGuestToSeat(table.seats[0].id, 'g1'), /already has someone/);
  const [refused] = await listSeatingTables();
  assert.equal(refused.seats[0].probableAttendeeId, slot.id, 'the refused guest did not displace the placeholder');
  assert.equal(refused.seats[0].guestId, null);

  await unassignProbableAttendeeFromSeat(table.seats[0].id);
  await assignGuestToSeat(table.seats[0].id, 'g1');

  const [afterGuest] = await listSeatingTables();
  assert.equal(afterGuest.seats[0].guestId, 'g1');
  assert.equal(afterGuest.seats[0].probableAttendeeId, null, 'the seat can only hold one occupant');

  await assert.rejects(() => assignProbableAttendeeToSeat(table.seats[0].id, slot.id), /already has someone/);
  await unassignGuestFromSeat(table.seats[0].id);
  await assignProbableAttendeeToSeat(table.seats[0].id, slot.id);
  const [afterProbable] = await listSeatingTables();
  assert.equal(afterProbable.seats[0].guestId, null);
  assert.equal(afterProbable.seats[0].probableAttendeeId, slot.id);
});

test('unassigning a ProbableAttendee frees it to be seated elsewhere', async (t) => {
  resetStores();
  t.after(resetStores);

  await setProbableAttendeeBuffer('pending', 1);
  const [slot] = await listUnassignedProbableAttendees();
  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });

  await assignProbableAttendeeToSeat(table.seats[0].id, slot.id);
  await unassignProbableAttendeeFromSeat(table.seats[0].id);

  assert.deepEqual((await listUnassignedProbableAttendees()).map((p) => p.id), [slot.id]);

  await assignProbableAttendeeToSeat(table.seats[1].id, slot.id);
  const [refreshed] = await listSeatingTables();
  assert.equal(refreshed.seats[1].probableAttendeeId, slot.id);
});

test('"Table Arranged" candidates (accepted, seated guests) cannot include declined/pending guests (Action 61)', async (t) => {
  resetStores();
  t.after(resetStores);

  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  await assignGuestToSeat(table.seats[0].id, 'g1'); // accepted — succeeds

  // Decline guest 'g3' (currently accepted) and try to seat them
  const g3 = guestStore.find((g) => g.id === 'g3');
  g3.rsvpStatus = 'declined';

  await assert.rejects(
    () => assignGuestToSeat(table.seats[1].id, 'g3'),
    /Cannot seat a guest who has declined/
  );

  // Only g1 is seated
  const assigned = await listAssignedGuests();
  assert.deepEqual(assigned.map((g) => g.id), ['g1']);
});

// --- Individual invitee seating (multi-person invitations) -----------------

test('a guest with invitees is excluded from listUnassignedGuests -- seated individually instead', async (t) => {
  resetStores();
  t.after(resetStores);

  await createInviteesForGuest('g2', ['Nimal Silva', 'Anu Silva']);

  const available = await listUnassignedGuests();
  assert.deepEqual(available.map((guest) => guest.id), ['g1'], 'g2 has invitees, so it drops off the party-level list');
});

test('listUnassignedInvitees only returns approved, accepted, unseated invitees', async (t) => {
  resetStores();
  t.after(resetStores);

  const [john, maria] = await createInviteesForGuest('g2', ['John', 'Maria']);
  john.rsvpStatus = 'accepted';
  maria.rsvpStatus = 'declined';

  const available = await listUnassignedInvitees();
  assert.deepEqual(available.map((i) => i.name), ['John']);
  assert.equal(available[0].guestId, 'g2');
  assert.equal(available[0].guestName, 'Nimal Silva');
});

test('an invitee can be seated individually, distinct from their party seat', async (t) => {
  resetStores();
  t.after(resetStores);

  const [john] = await createInviteesForGuest('g2', ['John']);
  john.rsvpStatus = 'accepted';

  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  await assignInviteeToSeat(table.seats[0].id, john.id);

  const [afterSeat] = await listSeatingTables();
  assert.equal(afterSeat.seats[0].inviteeId, john.id);
  assert.equal(afterSeat.seats[0].inviteeName, 'John');
  assert.equal(afterSeat.seats[0].guestId, null, 'the seat holds the invitee, not the party');

  const remaining = await listUnassignedInvitees();
  assert.equal(remaining.length, 0, 'seated invitee drops off the assignable list');
});

test('one invitee cannot occupy two seats', async (t) => {
  resetStores();
  t.after(resetStores);

  const [john] = await createInviteesForGuest('g2', ['John']);
  john.rsvpStatus = 'accepted';

  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  await assignInviteeToSeat(table.seats[0].id, john.id);

  await assert.rejects(() => assignInviteeToSeat(table.seats[1].id, john.id), /already assigned/);
});

test('an invitee cannot be put on a seat that already holds a guest until the seat is emptied', async (t) => {
  resetStores();
  t.after(resetStores);

  const [john] = await createInviteesForGuest('g2', ['John']);
  john.rsvpStatus = 'accepted';

  const table = await createSeatingTable({ tableNumber: 1, capacity: 1 });
  await assignGuestToSeat(table.seats[0].id, 'g1');
  await assert.rejects(() => assignInviteeToSeat(table.seats[0].id, john.id), /already has someone/);
  const [refused] = await listSeatingTables();
  assert.equal(refused.seats[0].guestId, 'g1', 'the refused invitee did not displace the guest');
  assert.equal(refused.seats[0].inviteeId, null);

  await unassignGuestFromSeat(table.seats[0].id);
  await assignInviteeToSeat(table.seats[0].id, john.id);

  const [after] = await listSeatingTables();
  assert.equal(after.seats[0].guestId, null);
  assert.equal(after.seats[0].inviteeId, john.id);
});

test('unassigning an invitee frees them to be seated elsewhere', async (t) => {
  resetStores();
  t.after(resetStores);

  const [john] = await createInviteesForGuest('g2', ['John']);
  john.rsvpStatus = 'accepted';

  const table = await createSeatingTable({ tableNumber: 1, capacity: 2 });
  await assignInviteeToSeat(table.seats[0].id, john.id);
  await unassignInviteeFromSeat(table.seats[0].id);

  assert.deepEqual((await listUnassignedInvitees()).map((i) => i.id), [john.id]);

  await assignInviteeToSeat(table.seats[1].id, john.id);
  const [refreshed] = await listSeatingTables();
  assert.equal(refreshed.seats[1].inviteeId, john.id);
});

test('unassignSeatByInviteeId frees the seat a specific invitee occupies', async (t) => {
  resetStores();
  t.after(resetStores);

  const [john] = await createInviteesForGuest('g2', ['John']);
  john.rsvpStatus = 'accepted';

  const table = await createSeatingTable({ tableNumber: 1, capacity: 1 });
  await assignInviteeToSeat(table.seats[0].id, john.id);

  await unassignSeatByInviteeId(john.id);

  const [after] = await listSeatingTables();
  assert.equal(after.seats[0].inviteeId, null, 'the seat is open again');
  assert.deepEqual((await listUnassignedInvitees()).map((i) => i.id), [john.id]);
});

test('unassignSeatByInviteeId is a no-op when the invitee was never seated', async (t) => {
  resetStores();
  t.after(resetStores);

  const [john] = await createInviteesForGuest('g2', ['John']);
  john.rsvpStatus = 'accepted';

  await assert.doesNotReject(() => unassignSeatByInviteeId(john.id));
  assert.deepEqual((await listUnassignedInvitees()).map((i) => i.id), [john.id]);
});

test('two invitees from the same party can be seated at different tables independently', async (t) => {
  resetStores();
  t.after(resetStores);

  const [john, maria] = await createInviteesForGuest('g2', ['John', 'Maria']);
  john.rsvpStatus = 'accepted';
  maria.rsvpStatus = 'accepted';

  const tableA = await createSeatingTable({ tableNumber: 1, capacity: 1 });
  const tableB = await createSeatingTable({ tableNumber: 2, capacity: 1 });

  await assignInviteeToSeat(tableA.seats[0].id, john.id);
  await assignInviteeToSeat(tableB.seats[0].id, maria.id);

  const tables = await listSeatingTables();
  const seatedNames = tables.flatMap((t) => t.seats.map((s) => s.inviteeName)).filter(Boolean);
  assert.deepEqual(seatedNames.sort(), ['John', 'Maria']);
});

test('the export shows an invitee by their own name, not the party name', () => {
  const tables = [
    {
      table_number: 1,
      table_name: 'Family Table',
      seats: [
        { seatNumber: 1, guestId: null, guestName: null, probableAttendeeId: null, probableAttendeeLabel: null, inviteeId: 'i1', inviteeName: 'John', dietaryRequirements: null, specialNotes: null },
      ],
    },
  ];
  const tsv = buildTableArrangementExport(tables);
  assert.ok(tsv.includes('John'));
});

// --- Export: contact, declined and removed people (Action 61, finding 3) ----------------

test('the Contact column shows the guest\'s WhatsApp number, also for a named person in their party', () => {
  const csv = buildTableArrangementExport(
    [
      {
        table_number: 1,
        table_name: 'Rose',
        side: 'bride',
        seats: [
          { seatNumber: 1, guestId: 'g1', guestName: 'Anula' },
          { seatNumber: 2, guestId: null, inviteeId: 'i1', inviteeName: 'Kamala', inviteeGuestId: 'g2' },
          { seatNumber: 3, guestId: 'g3', guestName: 'No Number' },
        ],
      },
    ],
    { contactsByGuestId: { g1: '+94771111111', g2: '+94772222222' } }
  );
  const rows = csv.trimEnd().split('\n');

  assert.match(rows[1], /Anula,\+94771111111/);
  assert.match(rows[2], /Kamala,\+94772222222/);
  assert.match(rows[3], /No Number,,/, 'no number on file leaves the cell blank');
});

test("a person without a number in the map (the other side's) shows no contact", () => {
  const csv = buildTableArrangementExport([
    { table_number: 1, side: 'common', seats: [{ seatNumber: 1, guestId: 'other', guestName: 'Other Side' }] },
  ]);
  assert.match(csv.trimEnd().split('\n')[1], /Other Side,,/);
});

test('a seated person who has declined is marked, so the team can fix the seat', () => {
  const csv = buildTableArrangementExport([
    {
      table_number: 1,
      seats: [{ seatNumber: 1, inviteeId: 'i1', inviteeName: 'Binu', occupantRsvpStatus: 'declined' }],
    },
  ]);
  assert.match(csv, /Binu \(Declined\)/);
});

test('a seat left over from a removed guest is shown empty and is not counted as assigned', () => {
  const tables = [
    {
      table_number: 1,
      capacity: 2,
      seats: [
        { seatNumber: 1, guestId: 'g1', guestName: 'Removed Person', occupantRemoved: true, dietaryRequirements: 'vegan' },
        { seatNumber: 2, guestId: 'g2', guestName: 'Still Here' },
      ],
    },
  ];
  const csv = buildTableArrangementExport(tables);
  const summary = buildTableArrangementSummary(tables);

  assert.doesNotMatch(csv, /Removed Person/);
  assert.doesNotMatch(csv, /vegan/);
  assert.match(csv, /\(Unassigned\)/);
  assert.match(summary, /Assigned Guests,1/);
  assert.doesNotMatch(summary, /vegan/);
});

test('a comma-separated row with a comma in a value keeps its columns', () => {
  const csv = buildTableArrangementExport([
    { table_number: 1, seats: [{ seatNumber: 1, guestId: 'g1', guestName: 'Perera, Anula' }] },
  ]);
  assert.match(csv, /"Perera, Anula"/);
});

test('a contact value that is not a plain phone number is still neutralised against formulas', () => {
  const csv = buildTableArrangementExport(
    [{ table_number: 1, seats: [{ seatNumber: 1, guestId: 'g1', guestName: 'Anula' }] }],
    { contactsByGuestId: { g1: '=HYPERLINK("http://evil.test")' } }
  );
  assert.match(csv, /'=HYPERLINK/);
});

test('Table Status marks seated people, lists people without a seat, and skips empty seats', () => {
  const csv = buildTableArrangementExport(
    [{ table_number: 1, side: 'bride', seats: [{ seatNumber: 1, guestId: 'g1', guestName: 'Anula' }, { seatNumber: 2 }] }],
    {
      contactsByGuestId: { g2: '+94772222222' },
      unseated: [{ name: 'Kamala', guestId: 'g2', side: 'bride' }],
    }
  );
  const [header, seated, empty, waiting] = csv.trimEnd().split('\n');

  assert.ok(header.endsWith(',Table Status'));
  assert.ok(seated.endsWith(',Assigned'));
  assert.match(empty, /\(Unassigned\),,,,$/);
  assert.equal(waiting, ',,Bride,,Kamala,+94772222222,,,Not Assigned');
});

// --- Small fixes (Action 61, finding 4) -------------------------------------------------

import { deleteTableWarning } from '../src/table-arrangement/deleteTableWarning.js';

test('the delete warning says how many people are seated and what is lost', () => {
  assert.match(deleteTableWarning({ side: 'bride', seats: [{}, {}] }, 'Rose'), /no one seated/);

  const warning = deleteTableWarning(
    {
      side: 'bride',
      seats: [
        { guestId: 'g1', specialNotes: 'near the door' },
        { inviteeId: 'i1' },
        { probableAttendeeId: 'p1', dietaryRequirements: 'vegan' },
        { guestId: null },
      ],
    },
    'Rose'
  );
  assert.match(warning, /3 people are seated here/);
  assert.match(warning, /2 seats will be lost for good/);

  assert.match(deleteTableWarning({ side: 'bride', seats: [{ guestId: 'g1' }] }, 'Rose'), /1 person is seated here/);
  assert.doesNotMatch(deleteTableWarning({ side: 'bride', seats: [{ guestId: 'g1' }] }, 'Rose'), /lost/);
  assert.equal(deleteTableWarning({ side: 'common', seats: [] }, 'Lotus'), 'Delete the Common table "Lotus"?');
});

test('the probable estimate must be a real number: blank, missing or huge values are refused', async () => {
  for (const bad of ['', null, undefined, '  ', true, 501, 1e9]) {
    await assert.rejects(() => setProbableAttendeeBuffer('declined', bad), /non-negative whole number/, String(bad));
  }
  await setProbableAttendeeBuffer('declined', 500);
  const [declined] = await getProbableAttendanceSummary();
  assert.equal(declined.bufferCount, 500);
  await setProbableAttendeeBuffer('declined', '3');
  assert.equal((await getProbableAttendanceSummary())[0].bufferCount, 3, 'a numeric string still works');
});

test('the seating list and spreadsheet routes answer a clean 500 instead of throwing', async () => {
  const { readFileSync } = await import('node:fs');
  for (const file of ['app/api/admin/table-arrangement/route.ts', 'app/api/admin/table-arrangement/export/route.ts']) {
    const get = readFileSync(file, 'utf8').split(/export async function POST/)[0];
    assert.match(get, /try \{/, `${file} GET has a try block`);
    assert.match(get, /status: 500/, `${file} GET answers 500 on a fault`);
  }
});
