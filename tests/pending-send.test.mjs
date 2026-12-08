import test from 'node:test';
import assert from 'node:assert/strict';

import {
  readPendingRaw,
  parsePending,
  savePending,
  clearPending,
  subscribePending,
} from '../src/messaging/pendingSend.js';

const send = { guestId: 'g1', guestName: 'Kamala', eventName: 'Guest Code', label: 'Step 2' };

test('a send stays pending until it is cleared, and each side has its own', () => {
  savePending('bride', send);

  assert.equal(parsePending(readPendingRaw('bride')).guestId, 'g1');
  assert.equal(parsePending(readPendingRaw('groom')), null);

  clearPending('bride');
  assert.equal(parsePending(readPendingRaw('bride')), null);
});

test('listeners hear about a new and a cleared send, until they unsubscribe', () => {
  let calls = 0;
  const unsubscribe = subscribePending(() => calls++);
  savePending('groom', send);
  clearPending('groom');
  unsubscribe();
  savePending('groom', send);
  clearPending('groom');

  assert.equal(calls, 2);
});

test('damaged or incomplete stored text is treated as nothing pending', () => {
  assert.equal(parsePending(null), null);
  assert.equal(parsePending('{oops'), null);
  assert.equal(parsePending('{"guestId":"g1"}'), null);
});
