import crypto from 'node:crypto';
import { query, withTransaction } from '../db.js';
import { guestStore } from '../data/guestStore.js';
import { invitees } from '../data/inviteesStore.js';
import { giftEntries } from '../data/giftEntryStore.js';

/**
 * Gift envelopes (migration 043): who gave, which people arrived with it, and the gift.
 * Admin only. The caller has already checked the guest (if any) is on the signed-in
 * side; this file checks the people belong to that guest and that nobody listed is
 * counted twice. A refused save throws an Error carrying `reason`
 * ('invalid_people' | 'already_counted').
 */

const dbEnabled = () => Boolean(process.env.DATABASE_URL);

const UNDEFINED_TABLE = '42P01'; // migration 043 not run yet
const UNIQUE_VIOLATION = '23505';
const INVALID_UUID = '22P02';

export const isMissingTable = (error) => error?.code === UNDEFINED_TABLE;
const fail = (reason, message) => Object.assign(new Error(message), { reason });

const toAmount = (value) => (value === null || value === undefined ? null : Number(value));

function shape(entry, no) {
  return {
    id: entry.id,
    no,
    guestId: entry.guestId,
    giverName: entry.giverName,
    groupName: entry.groupName ?? null,
    giftAmount: toAmount(entry.giftAmount),
    giftNote: entry.giftNote ?? '',
    createdAt: entry.createdAt,
    people: entry.people.map((person) => ({
      id: person.id,
      inviteeId: person.inviteeId ?? null,
      name: person.name,
      isTyped: Boolean(person.isTyped),
    })),
  };
}

/** One side's envelopes in the order they were added, numbered from 1. `ready` is false until migration 043 is run. */
export async function listGiftEntriesByParty(party) {
  if (!dbEnabled()) {
    const rows = giftEntries.filter((entry) => entry.party === party).map((entry) => {
      const guest = entry.guestId ? guestStore.find((item) => item.id === entry.guestId) : null;
      return { ...entry, giverName: guest?.name ?? entry.giverName, groupName: guest?.relationship ?? null };
    });
    return { ready: true, entries: rows.map((entry, index) => shape(entry, index + 1)) };
  }

  try {
    const { rows: entryRows } = await query(
      `SELECT e.*, g.name AS guest_name, g.relationship
       FROM gift_entries e LEFT JOIN guests g ON g.id = e.guest_id
       WHERE e.party = $1 ORDER BY e.created_at, e.id`,
      [party]
    );
    const { rows: peopleRows } = await query(
      `SELECT p.* FROM gift_entry_people p JOIN gift_entries e ON e.id = p.entry_id
       WHERE e.party = $1 ORDER BY p.created_at, p.id`,
      [party]
    );
    const peopleByEntry = new Map();
    for (const row of peopleRows) {
      const list = peopleByEntry.get(row.entry_id) ?? [];
      list.push({ id: row.id, inviteeId: row.invitee_id, name: row.name, isTyped: row.is_typed });
      peopleByEntry.set(row.entry_id, list);
    }
    return {
      ready: true,
      entries: entryRows.map((row, index) =>
        shape(
          {
            id: row.id,
            guestId: row.guest_id,
            giverName: row.guest_name ?? row.giver_label,
            groupName: row.relationship,
            giftAmount: row.gift_amount,
            giftNote: row.gift_note,
            createdAt: new Date(row.created_at).toISOString(),
            people: peopleByEntry.get(row.id) ?? [],
          },
          index + 1
        )
      ),
    };
  } catch (error) {
    if (isMissingTable(error)) return { ready: false, entries: [] };
    throw error;
  }
}

/* ---------- in-memory path ---------- */

function memoryPeople(value, ownEntryId) {
  const members = invitees.filter(
    (invitee) => invitee.guestId === value.guestId && invitee.approvalStatus === 'approved'
  );
  const people = [];
  for (const id of value.inviteeIds) {
    const member = members.find((invitee) => invitee.id === id);
    if (!member) throw fail('invalid_people', 'One of the people is not part of that guest.');
    const elsewhere = giftEntries.some(
      (entry) => entry.id !== ownEntryId && entry.people.some((person) => person.inviteeId === id)
    );
    if (elsewhere) throw fail('already_counted', `${member.name} is already counted on another envelope.`);
    people.push({ id: crypto.randomUUID(), inviteeId: id, name: member.name, isTyped: false });
  }
  for (const name of value.typedNames) people.push({ id: crypto.randomUUID(), inviteeId: null, name, isTyped: true });
  return people;
}

function memoryGiver(value) {
  const guest = value.guestId ? guestStore.find((item) => item.id === value.guestId) : null;
  return guest?.name ?? value.giverName;
}

/* ---------- writes ---------- */

async function insertPeople(client, entryId, value) {
  if (value.inviteeIds.length > 0) {
    let result;
    try {
      result = await client.query(
        `INSERT INTO gift_entry_people (entry_id, invitee_id, name, is_typed)
         SELECT $1, i.id, i.name, false FROM invitees i
         WHERE i.id = ANY($2::uuid[]) AND i.guest_id = $3 AND i.approval_status = 'approved'
         ORDER BY i.display_order, i.name`,
        [entryId, value.inviteeIds, value.guestId]
      );
    } catch (error) {
      if (error.code === UNIQUE_VIOLATION) throw fail('already_counted', 'Someone is already counted on another envelope.');
      if (error.code === INVALID_UUID) throw fail('invalid_people', 'The people picked are not valid.');
      throw error;
    }
    if (result.rowCount !== value.inviteeIds.length) {
      throw fail('invalid_people', 'One of the people is not part of that guest.');
    }
  }
  for (const name of value.typedNames) {
    await client.query(
      'INSERT INTO gift_entry_people (entry_id, invitee_id, name, is_typed) VALUES ($1, NULL, $2, true)',
      [entryId, name]
    );
  }
}

async function giverLabel(client, value) {
  if (!value.guestId) return value.giverName;
  const { rows } = await client.query('SELECT name FROM guests WHERE id = $1', [value.guestId]);
  return rows[0]?.name ?? value.giverName;
}

/** @returns {Promise<string>} the new envelope's id */
export async function createGiftEntry(party, value) {
  if (!dbEnabled()) {
    const people = memoryPeople(value, null);
    const entry = {
      id: crypto.randomUUID(),
      party,
      guestId: value.guestId,
      giverName: memoryGiver(value),
      giftAmount: value.giftAmount,
      giftNote: value.giftNote,
      createdAt: new Date().toISOString(),
      people,
    };
    giftEntries.push(entry);
    return entry.id;
  }

  return withTransaction(async (client) => {
    const label = await giverLabel(client, value);
    const { rows } = await client.query(
      `INSERT INTO gift_entries (party, guest_id, giver_label, gift_amount, gift_note)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [party, value.guestId, label, value.giftAmount, value.giftNote]
    );
    await insertPeople(client, rows[0].id, value);
    return rows[0].id;
  });
}

/** @returns {Promise<boolean>} false when the envelope is not this side's (or no longer exists) */
export async function updateGiftEntry(party, entryId, value) {
  if (!dbEnabled()) {
    const entry = giftEntries.find((item) => item.id === entryId && item.party === party);
    if (!entry) return false;
    const people = memoryPeople(value, entryId);
    Object.assign(entry, {
      guestId: value.guestId,
      giverName: memoryGiver(value),
      giftAmount: value.giftAmount,
      giftNote: value.giftNote,
      people,
    });
    return true;
  }

  try {
    return await withTransaction(async (client) => {
      const owned = await client.query('SELECT 1 FROM gift_entries WHERE id = $1 AND party = $2', [entryId, party]);
      if (owned.rowCount === 0) return false;
      const label = await giverLabel(client, value);
      await client.query('DELETE FROM gift_entry_people WHERE entry_id = $1', [entryId]);
      await client.query(
        `UPDATE gift_entries SET guest_id = $2, giver_label = $3, gift_amount = $4, gift_note = $5, updated_at = now()
         WHERE id = $1`,
        [entryId, value.guestId, label, value.giftAmount, value.giftNote]
      );
      await insertPeople(client, entryId, value);
      return true;
    });
  } catch (error) {
    if (error.code === INVALID_UUID) return false;
    throw error;
  }
}

/** @returns {Promise<boolean>} */
export async function deleteGiftEntry(party, entryId) {
  if (!dbEnabled()) {
    const index = giftEntries.findIndex((item) => item.id === entryId && item.party === party);
    if (index < 0) return false;
    giftEntries.splice(index, 1);
    return true;
  }
  try {
    const result = await query('DELETE FROM gift_entries WHERE id = $1 AND party = $2', [entryId, party]);
    return result.rowCount > 0;
  } catch (error) {
    if (error.code === INVALID_UUID) return false;
    throw error;
  }
}
