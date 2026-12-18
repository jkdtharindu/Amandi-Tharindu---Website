import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { validateAttendanceInput, isEmptyAttendance } from '../src/attendance/attendanceValidation.js';
import { computeAttendanceSummary, combineTotals, partyHeadcounts } from '../src/attendance/attendanceSummary.js';
import { listAttendanceByParty, saveGuestAttendance } from '../src/attendance/attendanceRepo.js';
import { loadAttendanceOverview } from '../src/attendance/loadAttendanceOverview.js';
import { computeCodeBreakdown } from '../src/admin/guestQueries.js';
import { guestIsOnSide } from '../src/admin/sideAccess.js';
import { guestStore } from '../src/data/guestStore.js';
import { invitees } from '../src/data/inviteesStore.js';
import { attendanceRecords } from '../src/data/attendanceStore.js';
import { rsvpResponses } from '../src/data/rsvpStore.js';

// Attendance and gifts (migration 042). Runs the in-memory path.

const G = (id, name, relationship, slotCount, rsvpStatus, side, extra = {}) => ({
  id, code: id.toUpperCase(), name, relationship, slotCount, rsvpStatus, isDeleted: false, assignedToParty: side, ...extra,
});
const I = (id, guestId, name, rsvpStatus, order = 0, approvalStatus = 'approved') => ({
  id, guestId, name, rsvpStatus, approvalStatus, displayOrder: order,
});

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
  attendanceRecords.length = 0;
});

test('a blank count is "not recorded", 0 is "nobody came", and gifts accept commas', () => {
  const blank = validateAttendanceInput({ attendedCount: '', giftAmount: '', giftNote: '' });
  assert.equal(blank.value.attendedCount, null);
  assert.equal(isEmptyAttendance(blank.value), true);

  const zero = validateAttendanceInput({ attendedCount: '0', giftAmount: '10,000.50', giftNote: ' gift voucher ' });
  assert.equal(zero.valid, true);
  assert.deepEqual(zero.value, { attendedCount: 0, isEstimate: false, giftAmount: 10000.5, giftNote: 'gift voucher' });
  assert.equal(isEmptyAttendance(zero.value), false);
});

test('bad counts, amounts and notes are refused with a message each', () => {
  const result = validateAttendanceInput({ attendedCount: '2.5', giftAmount: '-5', giftNote: 'x'.repeat(201) });
  assert.equal(result.valid, false);
  assert.deepEqual(Object.keys(result.errors).sort(), ['attendedCount', 'giftAmount', 'giftNote']);
  assert.equal(validateAttendanceInput({ attendedCount: 500 }).valid, false);
  assert.equal(validateAttendanceInput({ giftAmount: 'lots' }).valid, false);
  assert.equal(validateAttendanceInput({ isEstimate: 'yes' }).valid, false);
});

test('"estimate" means nothing without a count', () => {
  assert.equal(validateAttendanceInput({ attendedCount: '', isEstimate: true }).value.isEstimate, false);
  assert.equal(validateAttendanceInput({ attendedCount: '3', isEstimate: true }).value.isEstimate, true);
});

test('expected people match the RSVP dashboard, person by person', () => {
  const guests = guestStore.filter((guest) => guest.assignedToParty === 'groom');
  const dashboard = computeCodeBreakdown(guests, rsvpResponses, invitees);
  const mine = computeAttendanceSummary({ guests, invitees, responses: rsvpResponses }).totals;
  assert.equal(mine.invited, dashboard.totals.invited);
  assert.equal(mine.saidYes, dashboard.totals.accepted);
  assert.equal(mine.parties, dashboard.totals.codes);
});

test('a headcount-only party goes by its status and seat count', () => {
  const legacy = G('old', 'Old Party', 'Relations', 3, 'accepted', 'groom');
  assert.deepEqual(partyHeadcounts(legacy, []), { invited: 3, saidYes: 3 });
  assert.deepEqual(partyHeadcounts({ ...legacy, rsvpStatus: 'declined' }, []), { invited: 3, saidYes: 0 });
});

test('totals split sure from estimated, add gifts, and only chase parties that said yes', () => {
  const guests = guestStore.filter((guest) => guest.assignedToParty === 'groom');
  const summary = computeAttendanceSummary({
    guests, invitees,
    attendance: [
      { guestId: 'g1', attendedCount: 3, isEstimate: true, giftAmount: 25000, giftNote: '' },
      { guestId: 'g2', attendedCount: 2, isEstimate: false, giftAmount: null, giftNote: 'saree' },
    ],
  });

  assert.deepEqual(
    { ...summary.totals, averageGiftPerHead: undefined },
    {
      parties: 3, invited: 7, saidYes: 3,
      attendedConfirmed: 2, attendedEstimated: 3, attended: 5,
      recordedParties: 2, notRecordedParties: 0,
      extraBeyondRsvp: 2, // g1: 3 came, 2 said yes; g2: 2 came, 1 said yes
      giftTotal: 25000, giftParties: 1, noteOnlyParties: 1,
      averageGiftPerHead: undefined,
    }
  );
  assert.equal(summary.totals.averageGiftPerHead, 5000);
  assert.deepEqual(summary.byGroup.map((row) => [row.group, row.attended]), [['Relations', 3], ['School Friends', 2]]);
});

test('a party that said yes and has no count is still to record; one that declined is not', () => {
  const guests = guestStore.filter((guest) => guest.assignedToParty === 'groom');
  const { totals } = computeAttendanceSummary({ guests, invitees, attendance: [] });
  assert.equal(totals.notRecordedParties, 2);
  assert.equal(totals.averageGiftPerHead, null);
});

test('both sides add up', () => {
  const sides = ['groom', 'bride'].map((side) =>
    computeAttendanceSummary({
      guests: guestStore.filter((guest) => guest.assignedToParty === side), invitees,
      attendance: [{ guestId: side === 'groom' ? 'g1' : 'b1', attendedCount: 2, isEstimate: false, giftAmount: 1000, giftNote: '' }],
    }).totals
  );
  const both = combineTotals(sides[0], sides[1]);
  assert.equal(both.attended, 4);
  assert.equal(both.giftTotal, 2000);
  assert.equal(both.averageGiftPerHead, 500);
});

test('saving upserts, and clearing every field removes the record', async () => {
  await saveGuestAttendance('g1', { attendedCount: 3, isEstimate: true, giftAmount: 5000, giftNote: '' });
  await saveGuestAttendance('g1', { attendedCount: 4, isEstimate: false, giftAmount: 5000, giftNote: '' });
  assert.equal(attendanceRecords.length, 1);
  assert.equal(attendanceRecords[0].attendedCount, 4);

  assert.equal(await saveGuestAttendance('g1', { attendedCount: null, isEstimate: false, giftAmount: null, giftNote: '' }), null);
  assert.equal(attendanceRecords.length, 0);
});

test("each side lists only its own guests' records, and removed guests drop out", async () => {
  for (const id of ['g1', 'g4', 'b1']) {
    await saveGuestAttendance(id, { attendedCount: 1, isEstimate: false, giftAmount: null, giftNote: '' });
  }
  assert.deepEqual((await listAttendanceByParty('groom')).records.map((r) => r.guestId), ['g1']);
  assert.deepEqual((await listAttendanceByParty('bride')).records.map((r) => r.guestId), ['b1']);
});

test("a guest on the other side is not reachable, so the route answers 404", async () => {
  assert.equal(await guestIsOnSide('b1', 'groom'), false);
  assert.equal(await guestIsOnSide('g1', 'groom'), true);
});

test('the overview gives one side its rows, and the other side only totals', async () => {
  await saveGuestAttendance('g1', { attendedCount: 3, isEstimate: true, giftAmount: 25000, giftNote: 'cash' });
  await saveGuestAttendance('b1', { attendedCount: 2, isEstimate: false, giftAmount: 8000, giftNote: '' });

  const overview = await loadAttendanceOverview('groom');
  assert.equal(overview.ready, true);
  assert.deepEqual(overview.rows.map((row) => row.id).sort(), ['g1', 'g2', 'g3']);
  const family = overview.rows.find((row) => row.id === 'g1');
  assert.deepEqual(
    { came: family.attendedCount, estimate: family.isEstimate, gift: family.giftAmount, yes: family.saidYes, invited: family.invited },
    { came: 3, estimate: true, gift: 25000, yes: 2, invited: 4 }
  );
  assert.deepEqual(family.members.map((member) => member.name), ['A', 'B', 'C', 'D']);

  assert.equal(overview.summaries.side.totals.attended, 3);
  assert.equal(overview.summaries.other.totals.attended, 2);
  assert.equal(overview.summaries.both.totals.attended, 5);
  assert.equal(overview.summaries.both.totals.giftTotal, 33000);
  assert.equal('byGroup' in overview.summaries.both, false);
  assert.equal(JSON.stringify(overview).includes('Bride Friend'), false, 'the other side\'s names stay out');
});
