import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { validateGiftEntry } from '../src/attendance/giftEntryValidation.js';
import { computeAttendanceSummary, combineTotals, partyHeadcounts, NOT_LISTED } from '../src/attendance/attendanceSummary.js';
import { createGiftEntry, deleteGiftEntry, listGiftEntriesByParty, updateGiftEntry } from '../src/attendance/giftEntryRepo.js';
import { loadAttendanceOverview } from '../src/attendance/loadAttendanceOverview.js';
import { computeCodeBreakdown } from '../src/admin/guestQueries.js';
import { guestIsOnSide } from '../src/admin/sideAccess.js';
import { guestStore } from '../src/data/guestStore.js';
import { invitees } from '../src/data/inviteesStore.js';
import { giftEntries } from '../src/data/giftEntryStore.js';
import { rsvpResponses } from '../src/data/rsvpStore.js';

// Gift envelopes: who gave, who arrived, the gift (migration 043). Runs the in-memory path.

const G = (id, name, relationship, slotCount, rsvpStatus, side, extra = {}) => ({
  id, code: id.toUpperCase(), name, relationship, slotCount, rsvpStatus, isDeleted: false, assignedToParty: side, ...extra,
});
const I = (id, guestId, name, rsvpStatus, order = 0, approvalStatus = 'approved') => ({
  id, guestId, name, rsvpStatus, approvalStatus, displayOrder: order,
});
const env = (overrides = {}) => ({ guestId: 'g1', giverName: '', inviteeIds: [], typedNames: [], giftAmount: null, giftNote: '', ...overrides });

beforeEach(() => {
  guestStore.length = 0;
  guestStore.push(
    G('g1', 'Family One', 'Relations', 4, 'accepted', 'groom'),
    G('g2', 'Friend Two', 'School Friends', 1, 'accepted', 'groom'),
    G('g3', 'Gone Three', 'Relations', 2, 'declined', 'groom'),
    G('g4', 'Removed Four', 'Relations', 1, 'accepted', 'groom', { isDeleted: true }),
    G('b1', 'Bride Friend', 'Friends', 2, 'accepted', 'bride'),
  );
  invitees.length = 0;
  invitees.push(
    I('i1', 'g1', 'A', 'accepted', 1), I('i2', 'g1', 'B', 'accepted', 2),
    I('i3', 'g1', 'C', 'declined', 3), I('i4', 'g1', 'D', 'pending', 4),
    I('i5', 'g2', 'E', 'accepted', 1),
    I('i6', 'g3', 'F', 'declined', 1), I('i7', 'g3', 'G', 'declined', 2),
    I('i8', 'b1', 'H', 'accepted', 1), I('i9', 'b1', 'I', 'accepted', 2),
  );
  rsvpResponses.length = 0;
  giftEntries.length = 0;
});

test('an envelope needs a giver and something to count', () => {
  assert.equal(validateGiftEntry({}).errors.giverName !== undefined, true);
  assert.equal(validateGiftEntry({ guestId: 'g1' }).errors.people !== undefined, true);
  assert.equal(validateGiftEntry({ guestId: 'g1', giftAmount: '5000' }).valid, true);
  assert.equal(validateGiftEntry({ guestId: 'g1', typedNames: ['New Person'] }).valid, true);
});

test('a giver typed by hand has no listed people, and names and amounts are cleaned up', () => {
  assert.equal(validateGiftEntry({ giverName: 'Uncle Bob', inviteeIds: ['i1'] }).valid, false);
  const ok = validateGiftEntry({ giverName: '  Uncle   Bob ', typedNames: [' Sam  Silva ', 'sam silva', ''], giftAmount: '10,000.50', giftNote: ' cash ' });
  assert.deepEqual(ok.value, { guestId: null, giverName: 'Uncle Bob', inviteeIds: [], typedNames: ['Sam Silva'], giftAmount: 10000.5, giftNote: 'cash' });
});

test('bad amounts, notes and lists are refused', () => {
  const bad = validateGiftEntry({ guestId: 'g1', typedNames: ['x'], giftAmount: '-5', giftNote: 'x'.repeat(201) });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['giftAmount', 'giftNote']);
  assert.equal(validateGiftEntry({ guestId: 'g1', giftAmount: 'lots' }).valid, false);
  assert.equal(validateGiftEntry({ guestId: 'g1', inviteeIds: 'i1' }).valid, false);
  assert.equal(validateGiftEntry({ guestId: 'g1', typedNames: Array.from({ length: 41 }, (_, n) => `P${n}`) }).valid, false);
});

test('picked and typed people both count, and the envelope is stored in order', async () => {
  await createGiftEntry('groom', env({ inviteeIds: ['i1', 'i2'], typedNames: ['Guest Plus One'], giftAmount: 25000 }));
  await createGiftEntry('groom', env({ guestId: null, giverName: 'Neighbour Mr Perera', typedNames: ['Mr Perera'], giftAmount: 5000, giftNote: 'cash' }));

  const { entries } = await listGiftEntriesByParty('groom');
  assert.deepEqual(entries.map((entry) => [entry.no, entry.giverName, entry.people.length]), [[1, 'Family One', 3], [2, 'Neighbour Mr Perera', 1]]);
  assert.deepEqual(entries[0].people.map((p) => [p.name, p.isTyped]), [['A', false], ['B', false], ['Guest Plus One', true]]);
  assert.equal(entries[1].groupName, null);
});

test('a listed person is counted once, and only people of that guest can be picked', async () => {
  await createGiftEntry('groom', env({ inviteeIds: ['i1'] }));
  await assert.rejects(createGiftEntry('groom', env({ inviteeIds: ['i1'] })), { reason: 'already_counted' });
  await assert.rejects(createGiftEntry('groom', env({ inviteeIds: ['i5'] })), { reason: 'invalid_people' });
  assert.equal((await listGiftEntriesByParty('groom')).entries.length, 1);
});

test('editing replaces the people and gift, and may keep its own people', async () => {
  const id = await createGiftEntry('groom', env({ inviteeIds: ['i1'], giftAmount: 1000 }));
  assert.equal(await updateGiftEntry('groom', id, env({ inviteeIds: ['i1', 'i2'], giftAmount: 2000, giftNote: 'topped up' })), true);

  const [entry] = (await listGiftEntriesByParty('groom')).entries;
  assert.deepEqual([entry.people.length, entry.giftAmount, entry.giftNote], [2, 2000, 'topped up']);
});

test("each side reaches only its own envelopes", async () => {
  const id = await createGiftEntry('bride', env({ guestId: 'b1', inviteeIds: ['i8'], giftAmount: 3000 }));
  assert.equal(await updateGiftEntry('groom', id, env({ typedNames: ['x'] })), false);
  assert.equal(await deleteGiftEntry('groom', id), false);
  assert.equal((await listGiftEntriesByParty('groom')).entries.length, 0);
  assert.equal(await deleteGiftEntry('bride', id), true);
  assert.equal(await guestIsOnSide('b1', 'groom'), false);
});

test('removing an envelope frees its people to be counted elsewhere', async () => {
  const id = await createGiftEntry('groom', env({ inviteeIds: ['i1'] }));
  await deleteGiftEntry('groom', id);
  await createGiftEntry('groom', env({ inviteeIds: ['i1'] }));
  assert.equal((await listGiftEntriesByParty('groom')).entries.length, 1);
});

test('expected people match the RSVP dashboard, person by person', () => {
  const guests = guestStore.filter((guest) => guest.assignedToParty === 'groom');
  const dashboard = computeCodeBreakdown(guests, rsvpResponses, invitees);
  const { totals } = computeAttendanceSummary({ guests, invitees, responses: rsvpResponses });
  assert.equal(totals.invited, dashboard.totals.invited);
  assert.equal(totals.saidYes, dashboard.totals.accepted);
  assert.equal(totals.parties, dashboard.totals.codes);
});

test('a headcount-only party goes by its status and seat count', () => {
  const legacy = G('old', 'Old Party', 'Relations', 3, 'accepted', 'groom');
  assert.deepEqual(partyHeadcounts(legacy, []), { invited: 3, saidYes: 3 });
  assert.deepEqual(partyHeadcounts({ ...legacy, rsvpStatus: 'declined' }, []), { invited: 3, saidYes: 0 });
});

test('totals add up from the envelopes: people, typed-ins, gifts, and who is still unmarked', async () => {
  await createGiftEntry('groom', env({ inviteeIds: ['i1', 'i3'], typedNames: ['Plus One'], giftAmount: 25000 })); // C declined but came
  await createGiftEntry('groom', env({ guestId: 'g2', giftNote: 'saree' }));                                    // note only, nobody ticked
  await createGiftEntry('groom', env({ guestId: null, giverName: 'Doctor', typedNames: ['Doctor Mathugama'], giftAmount: 5000 }));

  const guests = guestStore.filter((guest) => guest.assignedToParty === 'groom');
  const { entries } = await listGiftEntriesByParty('groom');
  const summary = computeAttendanceSummary({ guests, invitees, entries });

  assert.deepEqual(
    { ...summary.totals, averagePerHead: undefined },
    {
      parties: 3, invited: 7, saidYes: 3,
      envelopes: 3, arrived: 4, fromList: 2, typedIn: 2,
      notYetMarked: 2, // B and E said yes and are on no envelope
      cameWithoutYes: 1, // C
      giftTotal: 30000, giftEnvelopes: 2,
      averagePerHead: undefined,
    }
  );
  assert.equal(summary.totals.averagePerHead, 7500);
  assert.equal(summary.byGroup.at(-1).group, NOT_LISTED);
  assert.deepEqual(summary.byGroup.find((row) => row.group === 'Relations').arrived, 3);
});

test('the group rows add up to the totals', async () => {
  await createGiftEntry('groom', env({ inviteeIds: ['i1'], giftAmount: 1000 }));
  await createGiftEntry('groom', env({ guestId: null, giverName: 'X', typedNames: ['X'], giftAmount: 500 }));
  const guests = guestStore.filter((guest) => guest.assignedToParty === 'groom');
  const { entries } = await listGiftEntriesByParty('groom');
  const { totals, byGroup } = computeAttendanceSummary({ guests, invitees, entries });
  for (const key of ['parties', 'saidYes', 'arrived', 'envelopes', 'giftTotal', 'notYetMarked']) {
    assert.equal(byGroup.reduce((sum, row) => sum + row[key], 0), totals[key], key);
  }
});

test('both sides add up', async () => {
  await createGiftEntry('groom', env({ inviteeIds: ['i1'], giftAmount: 1000 }));
  await createGiftEntry('bride', env({ guestId: 'b1', inviteeIds: ['i8', 'i9'], giftAmount: 3000 }));
  const sides = await Promise.all(['groom', 'bride'].map(async (side) =>
    computeAttendanceSummary({
      guests: guestStore.filter((guest) => guest.assignedToParty === side), invitees,
      entries: (await listGiftEntriesByParty(side)).entries,
    }).totals));
  const both = combineTotals(sides[0], sides[1]);
  assert.equal(both.arrived, 3);
  assert.equal(both.giftTotal, 4000);
  assert.equal(both.averagePerHead, 4000 / 3);
});

test('the overview gives one side its envelopes and picker, the other side only totals', async () => {
  await createGiftEntry('groom', env({ inviteeIds: ['i1'], giftAmount: 25000 }));
  await createGiftEntry('bride', env({ guestId: 'b1', inviteeIds: ['i8'], giftAmount: 8000 }));

  const overview = await loadAttendanceOverview('groom');
  assert.equal(overview.ready, true);
  assert.deepEqual(overview.guests.map((guest) => guest.id).sort(), ['g1', 'g2', 'g3']);
  const family = overview.guests.find((guest) => guest.id === 'g1');
  assert.deepEqual(family.members.map((m) => [m.name, m.countedInEntryNo]), [['A', 1], ['B', null], ['C', null], ['D', null]]);

  assert.equal(overview.summaries.side.totals.arrived, 1);
  assert.equal(overview.summaries.other.totals.arrived, 1);
  assert.equal(overview.summaries.both.totals.arrived, 2);
  assert.equal(overview.summaries.both.totals.giftTotal, 33000);
  assert.equal('byGroup' in overview.summaries.both, false);
  assert.equal(JSON.stringify(overview).includes('Bride Friend'), false, "the other side's names stay out");
});
