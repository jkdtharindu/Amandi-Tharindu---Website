import test from 'node:test';
import assert from 'node:assert/strict';
import { countTableType } from '../src/table-arrangement/tableTypeCounts.js';
import { setProbableAttendeeTotal } from '../src/table-arrangement/tableArrangementRepo.js';

test('counts people, your own side, held placeholders and free seats', () => {
  const tables = [
    {
      capacity: 5,
      seats: [
        { guestId: 'g1', occupantSide: 'groom' },
        { inviteeId: 'i1', occupantSide: 'bride' },
        { probableAttendeeId: 'p1', occupantSide: null },
        {},
        {},
      ],
    },
    { capacity: 2, seats: [{}, {}] },
  ];

  assert.deepEqual(countTableType(tables, 'groom'), { tables: 2, arranged: 2, yours: 1, held: 1, available: 4 });
});

test('no tables of a type is all zeros', () => {
  assert.deepEqual(countTableType([], 'bride'), { tables: 0, arranged: 0, yours: 0, held: 0, available: 0 });
});

test('one estimate sets the total across both stored buckets', async () => {
  const total = (summary) => summary.reduce((sum, row) => sum + row.bufferCount, 0);

  assert.equal(total(await setProbableAttendeeTotal(7)), 7);
  assert.equal(total(await setProbableAttendeeTotal(2)), 2);
  await assert.rejects(setProbableAttendeeTotal(''));
  assert.equal(total(await setProbableAttendeeTotal(0)), 0);
});
