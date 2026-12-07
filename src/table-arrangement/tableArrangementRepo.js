import crypto from 'node:crypto';
import { query, withTransaction } from '../db.js';
import { seatingTables } from '../data/tableArrangementStore.js';
import { guestStore } from '../data/guestStore.js';
import { probableAttendees } from '../data/probableAttendeesStore.js';
import { invitees } from '../data/inviteesStore.js';
import { mapGuestRow } from '../guest-auth/guestRepo.js';
import { COMMON, TABLE_SIDES, isSeatOccupied } from './tableSides.js';

const useDb = Boolean(process.env.DATABASE_URL);

const DUPLICATE_TABLE_NUMBER = 'A table with that number already exists';
const DUPLICATE_TABLE_NAME = 'A table with that name already exists';
const SIDE_CHANGE_NOT_EMPTY = "A table's side can change only while nobody is seated at it.";
const COMMON_TABLE_NOT_EMPTY = 'A Common table can be removed only while nobody is seated at it.';
const CAPACITY_BELOW_SEATED = 'Cannot reduce the seats below the number of people already seated here — move someone to another table first.';
const GUEST_ALREADY_SEATED = 'Guest is already assigned to another seat';
const PROBABLE_ALREADY_SEATED = 'This probable attendee is already assigned to another seat';
const INVITEE_ALREADY_SEATED = 'This person is already assigned to another seat';
const SEAT_ALREADY_TAKEN = 'That seat already has someone on it.';
const BUFFER_BELOW_SEATED = 'Cannot reduce below the number already seated — unassign them first';
// A wedding is nowhere near this size; the cap just stops a typo creating thousands of placeholder rows.
const MAX_BUFFER_COUNT = 500;
const INVALID_BUFFER_COUNT = `Count must be a non-negative whole number, at most ${MAX_BUFFER_COUNT}`;
const GUEST_NOT_FOUND = 'That guest no longer exists (may have been removed).';
const GUEST_DECLINED = 'Cannot seat a guest who has declined their invitation.';
const GUEST_DELETED = 'Cannot seat a deleted guest — they have been removed.';
const INVITEE_NOT_FOUND = 'That person no longer exists (may have been removed).';
const INVITEE_DECLINED = 'Cannot seat a person who declined their invitation.';
const SEAT_NOT_FOUND = 'That seat no longer exists — the table may have been removed.';

/**
 * The errors above are written *for the admin reading the screen* — "that
 * table number is taken", "unassign them first". Everything else this module
 * can throw is a database or programming fault whose text (Postgres detail
 * lines, constraint names, column types) should never reach a client.
 *
 * Routes use this set to tell the two apart; see isUserFacingError below and
 * Next Action 34, which found six routes forwarding `error.message` verbatim.
 */
const USER_FACING_ERRORS = new Set([
  DUPLICATE_TABLE_NUMBER,
  DUPLICATE_TABLE_NAME,
  SIDE_CHANGE_NOT_EMPTY,
  COMMON_TABLE_NOT_EMPTY,
  CAPACITY_BELOW_SEATED,
  GUEST_ALREADY_SEATED,
  PROBABLE_ALREADY_SEATED,
  INVITEE_ALREADY_SEATED,
  SEAT_ALREADY_TAKEN,
  BUFFER_BELOW_SEATED,
  INVALID_BUFFER_COUNT,
  GUEST_NOT_FOUND,
  GUEST_DECLINED,
  GUEST_DELETED,
  INVITEE_NOT_FOUND,
  INVITEE_DECLINED,
  SEAT_NOT_FOUND,
]);

/** True when `error`'s message was written to be shown to an admin. */
export function isUserFacingError(error) {
  return USER_FACING_ERRORS.has(error?.message);
}

// A table that still has people on it is a conflict with the table's current
// state, not a bad request: empty it and the same request succeeds (Action 68).
const CONFLICT_ERRORS = new Set([SIDE_CHANGE_NOT_EMPTY, COMMON_TABLE_NOT_EMPTY, CAPACITY_BELOW_SEATED]);

/** The HTTP status for an admin-facing error (409 or 400), or null for any other fault. */
export function userFacingStatus(error) {
  if (!isUserFacingError(error)) return null;
  return CONFLICT_ERRORS.has(error.message) ? 409 : 400;
}

const PROBABLE_BUCKETS = ['declined', 'pending'];

// Postgres unique_violation.
const UNIQUE_VIOLATION = '23505';

// Migration 023's case-insensitive unique index on table names. Any other unique
// violation on seating_tables is the per-side table number (migration 022).
const TABLE_NAME_INDEX = 'seating_tables_name_unique';

function duplicateTableError(error) {
  return new Error(error.constraint === TABLE_NAME_INDEX ? DUPLICATE_TABLE_NAME : DUPLICATE_TABLE_NUMBER);
}

/** A table name as stored: trimmed, and null when blank (unnamed tables are exempt from uniqueness). */
function storedTableName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  return name || null;
}

const sameTableName = (a, b) => Boolean(a && b) && a.trim().toLowerCase() === b.trim().toLowerCase();

// A table or person created before migration 020/022 has no side recorded; the column defaults to the bride.
const sideOf = (record) => record?.assignedToParty ?? 'bride';

function assertKnownSide(side) {
  if (!TABLE_SIDES.includes(side)) throw new Error(`Unknown table side: ${side}`);
}

const SEAT_JSON = `
  COALESCE(
    json_agg(
      json_build_object(
        'id', ts.id,
        'seatNumber', ts.seat_number,
        'guestId', ts.guest_id,
        'guestName', g.name,
        'probableAttendeeId', ts.probable_attendee_id,
        'probableAttendeeLabel',
          CASE WHEN pa.id IS NOT NULL
            THEN 'Probable (' || initcap(pa.rsvp_bucket) || ') #' || pa.slot_index
            ELSE NULL
          END,
        'inviteeId', ts.invitee_id,
        'inviteeName', i.name,
        'inviteeGuestName', ig.name,
        'inviteeGuestId', i.guest_id,
        'inviteeDeclineRequested', (i.decline_requested_at IS NOT NULL),
        'occupantSide', COALESCE(g.assigned_to_party, ig.assigned_to_party),
        'occupantRsvpStatus', COALESCE(i.rsvp_status, g.rsvp_status),
        'occupantRemoved', COALESCE(g.is_deleted, ig.is_deleted, false),
        'dietaryRequirements', ts.dietary_requirements,
        'specialNotes', ts.special_notes
      ) ORDER BY ts.seat_number
    ) FILTER (WHERE ts.id IS NOT NULL),
    '[]'::json
  ) AS seats
`;

// Every table carries its side (bride, groom or common — Action 68), and every
// seat the side of whoever sits on it (`occupantSide`, null for a placeholder or
// an empty seat), so a Common table can show everyone while each admin acts only
// on their own side's people.
const TABLE_SELECT = `
  SELECT
    st.id,
    st.table_number,
    st.table_name,
    st.capacity,
    st.assigned_to_party AS side,
    ${SEAT_JSON}
  FROM seating_tables st
  LEFT JOIN table_seats ts ON st.id = ts.seating_table_id
  LEFT JOIN guests g ON ts.guest_id = g.id
  LEFT JOIN probable_attendees pa ON ts.probable_attendee_id = pa.id
  LEFT JOIN invitees i ON ts.invitee_id = i.id
  LEFT JOIN guests ig ON i.guest_id = ig.id
`;

const TABLE_GROUP_BY = 'GROUP BY st.id, st.table_number, st.table_name, st.capacity, st.assigned_to_party';

// Seats that hold anyone, for the "only while empty" rules (Action 68).
const TABLE_HAS_OCCUPANT = `
  EXISTS (
    SELECT 1 FROM table_seats ts
    WHERE ts.seating_table_id = st.id
      AND (ts.guest_id IS NOT NULL OR ts.probable_attendee_id IS NOT NULL OR ts.invitee_id IS NOT NULL)
  )
`;

function guestNameFor(guestId) {
  if (!guestId) return null;
  const guest = guestStore.find((entry) => entry.id === guestId);
  return guest ? guest.name : null;
}

/** The side of whoever sits on an in-memory seat: their guest's side, or null for a placeholder/empty seat. */
function occupantSideFor(seat) {
  const guestId = seat.guestId || invitees.find((entry) => entry.id === seat.inviteeId)?.guestId;
  if (!guestId) return null;
  const guest = guestStore.find((entry) => entry.id === guestId);
  return guest ? sideOf(guest) : null;
}

/** The RSVP answer of whoever sits on an in-memory seat, null for a placeholder/empty seat. */
function occupantRsvpStatusFor(seat) {
  const invitee = seat.inviteeId ? invitees.find((entry) => entry.id === seat.inviteeId) : null;
  if (invitee?.rsvpStatus) return invitee.rsvpStatus;
  const guest = seat.guestId ? guestStore.find((entry) => entry.id === seat.guestId) : null;
  return guest?.rsvpStatus ?? null;
}

/** True when the guest (or the invitee's guest) on an in-memory seat has been removed. */
function occupantRemovedFor(seat) {
  const guestId = seat.guestId || invitees.find((entry) => entry.id === seat.inviteeId)?.guestId;
  return Boolean(guestId && guestStore.find((entry) => entry.id === guestId)?.isDeleted);
}

function probableAttendeeLabel(bucket, slotIndex) {
  const capitalized = bucket.charAt(0).toUpperCase() + bucket.slice(1);
  return `Probable (${capitalized}) #${slotIndex}`;
}

function probableAttendeeLabelFor(probableAttendeeId) {
  if (!probableAttendeeId) return null;
  const slot = probableAttendees.find((entry) => entry.id === probableAttendeeId);
  return slot ? probableAttendeeLabel(slot.bucket, slot.slotIndex) : null;
}

function inviteeNameFor(inviteeId) {
  if (!inviteeId) return null;
  const invitee = invitees.find((entry) => entry.id === inviteeId);
  return invitee ? invitee.name : null;
}

function inviteeGuestNameFor(inviteeId) {
  if (!inviteeId) return null;
  const invitee = invitees.find((entry) => entry.id === inviteeId);
  return invitee ? guestNameFor(invitee.guestId) : null;
}

/**
 * Project an in-memory table into the same shape the SQL path returns,
 * resolving guest names the way the LEFT JOIN does.
 */
function hydrateMemoryTable(table) {
  if (!table) return null;
  return {
    id: table.id,
    table_number: table.table_number,
    table_name: table.table_name,
    capacity: table.capacity,
    side: sideOf(table),
    seats: table.seats.map((seat) => ({
      id: seat.id,
      seatNumber: seat.seatNumber,
      guestId: seat.guestId,
      guestName: guestNameFor(seat.guestId),
      probableAttendeeId: seat.probableAttendeeId || null,
      probableAttendeeLabel: probableAttendeeLabelFor(seat.probableAttendeeId),
      inviteeId: seat.inviteeId || null,
      inviteeName: inviteeNameFor(seat.inviteeId),
      inviteeGuestName: inviteeGuestNameFor(seat.inviteeId),
      inviteeGuestId: invitees.find((entry) => entry.id === seat.inviteeId)?.guestId ?? null,
      inviteeDeclineRequested: Boolean(invitees.find((entry) => entry.id === seat.inviteeId)?.declineRequested),
      occupantSide: occupantSideFor(seat),
      occupantRsvpStatus: occupantRsvpStatusFor(seat),
      occupantRemoved: occupantRemovedFor(seat),
      dietaryRequirements: seat.dietaryRequirements,
      specialNotes: seat.specialNotes,
    })),
  };
}

function findMemorySeat(seatId) {
  for (const table of seatingTables) {
    const seat = table.seats.find((entry) => entry.id === seatId);
    if (seat) return { table, seat };
  }
  return null;
}

/**
 * A seat holds one occupant. Putting a *different* person on an occupied seat
 * used to succeed and silently unseat whoever was there — reachable from a stale
 * page or a second tab, because the screen has no live refresh (Next Action 59).
 * A write is allowed onto an empty seat, or onto the seat this same occupant
 * already holds (re-saving their dietary notes). Clearing a seat, which passes no
 * occupant, is never guarded.
 */
function seatHeldByAnother(seat, field, id) {
  const occupied = Boolean(seat.guestId || seat.probableAttendeeId || seat.inviteeId);
  return occupied && seat[field] !== id;
}

// The same rule as one predicate on the UPDATE, so the database decides it and
// two simultaneous assignments cannot both pass. `column` is one of our own
// constants, never user input; the occupant's id is always parameter $2.
const seatFreeOrHeldBy = (column) =>
  `AND ((guest_id IS NULL AND probable_attendee_id IS NULL AND invitee_id IS NULL) OR ${column} = $2)`;

// For a guarded UPDATE that changed no row: the seat either does not exist
// (null, as before) or is held by someone else.
async function seatTakenOrMissing(run, seatId) {
  const { rows } = await run('SELECT id FROM table_seats WHERE id = $1', [seatId]);
  if (rows[0]) throw new Error(SEAT_ALREADY_TAKEN);
  return null;
}

/**
 * Get all seating tables with their seats and guest information.
 */
export async function listSeatingTables() {
  if (!useDb) {
    return [...seatingTables]
      .sort((a, b) => a.table_number - b.table_number)
      .map(hydrateMemoryTable);
  }

  const { rows } = await query(`
    ${TABLE_SELECT}
    ${TABLE_GROUP_BY}
    ORDER BY st.table_number
  `);
  return rows;
}

/**
 * Get a single seating table with all its seats.
 * `exec` (optional, last) is a query function, used by tests; production omits it.
 */
export async function getSeatingTableById(tableId, exec) {
  const run = exec ?? (useDb ? query : null);
  if (!run) {
    return hydrateMemoryTable(seatingTables.find((table) => table.id === tableId));
  }

  const { rows } = await run(`
    ${TABLE_SELECT}
    WHERE st.id = $1
    ${TABLE_GROUP_BY}
  `, [tableId]);
  return rows[0] || null;
}

/**
 * Create a seating table along with its full set of empty seats.
 *
 * The SQL path does both inserts in one statement so a table can never be
 * left behind with a partial seat set.
 *
 * `party` is the table's side: 'bride', 'groom' or 'common' (Action 68). Table
 * numbers are unique across the whole venue (checked in code, so older tables
 * that already share a number across sides do not block new ones; the database
 * itself still only enforces migration 022's number-per-side rule); names are unique across the whole venue,
 * ignoring capital letters, and a table with no name is exempt — the route
 * requires one for every new table (validateNewTable), this function does not,
 * so tables created before names were required, and the legacy prototype's,
 * still work. On Postgres the two rules are migration 022's constraint and
 * migration 023's index, so two simultaneous creates cannot both pass.
 * `exec` (optional, last) is a query function, used by tests; production omits it.
 */
export async function createSeatingTable({ tableNumber, tableName, capacity = 10, party = 'bride' }, exec) {
  const number = Number(tableNumber);
  const seatCount = Number(capacity);
  const name = storedTableName(tableName);
  assertKnownSide(party);

  const run = exec ?? (useDb ? query : null);
  if (!run) {
    if (seatingTables.some((table) => table.table_number === number)) {
      throw new Error(DUPLICATE_TABLE_NUMBER);
    }
    if (name && seatingTables.some((table) => sameTableName(table.table_name, name))) {
      throw new Error(DUPLICATE_TABLE_NAME);
    }

    const table = {
      id: crypto.randomUUID(),
      table_number: number,
      table_name: name,
      assignedToParty: party,
      capacity: seatCount,
      seats: Array.from({ length: seatCount }, (_, index) => ({
        id: crypto.randomUUID(),
        seatNumber: index + 1,
        guestId: null,
        probableAttendeeId: null,
        inviteeId: null,
        dietaryRequirements: null,
        specialNotes: null,
      })),
    };

    seatingTables.push(table);
    return hydrateMemoryTable(table);
  }

  // A number is used once across the whole venue, whichever side has it, so a
  // guest never hears "Table 1" for two different tables. Checked here rather
  // than by a database rule so tables saved before this rule never block it.
  const { rows: numberTaken } = await run(
    'SELECT 1 FROM seating_tables WHERE table_number = $1 LIMIT 1',
    [number]
  );
  if (numberTaken.length > 0) throw new Error(DUPLICATE_TABLE_NUMBER);

  let created;
  try {
    const { rows } = await run(`
      WITH new_table AS (
        INSERT INTO seating_tables (table_number, table_name, capacity, assigned_to_party)
        VALUES ($1, $2, $3, $4)
        RETURNING id
      ), new_seats AS (
        INSERT INTO table_seats (seating_table_id, seat_number)
        SELECT id, generate_series(1, $3) FROM new_table
      )
      SELECT id FROM new_table
    `, [number, name, seatCount, party]);
    created = rows[0];
  } catch (error) {
    if (error.code === UNIQUE_VIOLATION) {
      throw duplicateTableError(error);
    }
    throw error;
  }

  return getSeatingTableById(created.id, exec);
}

/**
 * Rename a seating table and/or change its side (Action 68).
 *
 * A blank or missing name leaves the name as it is. A new side is refused while
 * anyone — a guest, one of their people, or a placeholder — sits at the table
 * (SIDE_CHANGE_NOT_EMPTY, which routes answer with 409): the owner's rule is
 * that a table's side is locked once anyone is seated. On Postgres the "empty"
 * test is part of the UPDATE itself, so it is decided in one statement. Moving
 * a table onto a side that already has its number, or renaming it to a name
 * another table has, is refused like creating one would be.
 *
 * `capacity` changes how many seats the table has. Adding seats is always
 * allowed. Removing seats takes away only empty ones (highest seat numbers
 * first), so everyone already seated stays exactly where they are; asking for
 * fewer seats than there are people seated is refused (CAPACITY_BELOW_SEATED,
 * a 409). On Postgres the whole edit is one transaction under a row lock on the
 * table, so a failed name or side change never leaves the seats half changed.
 *
 * Returns null when the table does not exist.
 * `exec` (optional, last) is a query function, used by tests; production omits it.
 */
export async function updateSeatingTable(tableId, { tableName, side, capacity } = {}, exec) {
  const name = storedTableName(tableName);
  if (side !== undefined) assertKnownSide(side);
  if (capacity !== undefined && (!Number.isInteger(capacity) || capacity < 1 || capacity > 100)) {
    throw new Error('capacity must be a whole number from 1 to 100');
  }

  if (capacity !== undefined && !exec && useDb) {
    return withTransaction((client) =>
      updateSeatingTable(tableId, { tableName, side, capacity }, (text, params) => client.query(text, params))
    );
  }

  const run = exec ?? (useDb ? query : null);
  if (!run) {
    const table = seatingTables.find((entry) => entry.id === tableId);
    if (!table) return null;

    if (name && seatingTables.some((other) => other.id !== table.id && sameTableName(other.table_name, name))) {
      throw new Error(DUPLICATE_TABLE_NAME);
    }
    const sideChanges = side !== undefined && side !== sideOf(table);
    if (sideChanges) {
      if (table.seats.some(isSeatOccupied)) throw new Error(SIDE_CHANGE_NOT_EMPTY);
      if (seatingTables.some((other) => other.id !== table.id && other.table_number === table.table_number && sideOf(other) === side)) {
        throw new Error(DUPLICATE_TABLE_NUMBER);
      }
    }

    if (capacity !== undefined && capacity < table.seats.filter(isSeatOccupied).length) {
      throw new Error(CAPACITY_BELOW_SEATED);
    }

    if (name) table.table_name = name;
    if (sideChanges) table.assignedToParty = side;
    if (capacity !== undefined) resizeMemoryTable(table, capacity);
    return hydrateMemoryTable(table);
  }

  if (capacity !== undefined) {
    await run('SELECT id FROM seating_tables WHERE id = $1 FOR UPDATE', [tableId]);
  }

  let rows;
  try {
    ({ rows } = await run(`
      UPDATE seating_tables st
      SET table_name = COALESCE($2, st.table_name),
          assigned_to_party = COALESCE($3::text, st.assigned_to_party),
          updated_at = now()
      WHERE st.id = $1
        AND ($3::text IS NULL OR $3::text = st.assigned_to_party OR NOT ${TABLE_HAS_OCCUPANT})
      RETURNING st.id
    `, [tableId, name, side ?? null]));
  } catch (error) {
    if (error.code === UNIQUE_VIOLATION) {
      throw duplicateTableError(error);
    }
    throw error;
  }

  if (!rows[0]) {
    // No row changed: either there is no such table, or the side change was
    // refused because someone is seated there.
    const { rows: existing } = await run('SELECT id FROM seating_tables WHERE id = $1', [tableId]);
    if (existing[0]) throw new Error(SIDE_CHANGE_NOT_EMPTY);
    return null;
  }
  if (capacity !== undefined) await resizeTableSeats(run, tableId, capacity);
  return getSeatingTableById(tableId, exec);
}

/** Memory-mode seat resize: add seats at the end, or drop empty ones from the highest number down. */
function resizeMemoryTable(table, capacity) {
  if (capacity > table.seats.length) {
    let next = Math.max(0, ...table.seats.map((seat) => seat.seatNumber)) + 1;
    while (table.seats.length < capacity) {
      table.seats.push({
        id: crypto.randomUUID(),
        seatNumber: next,
        guestId: null,
        probableAttendeeId: null,
        inviteeId: null,
        dietaryRequirements: null,
        specialNotes: null,
      });
      next += 1;
    }
  } else if (capacity < table.seats.length) {
    const dropIds = new Set(
      table.seats
        .filter((seat) => !isSeatOccupied(seat))
        .sort((a, b) => b.seatNumber - a.seatNumber)
        .slice(0, table.seats.length - capacity)
        .map((seat) => seat.id)
    );
    table.seats = table.seats.filter((seat) => !dropIds.has(seat.id));
  }
  table.capacity = capacity;
}

/**
 * Postgres seat resize, run inside the caller's transaction with the table row
 * already locked. Empty seats are deleted by a statement that re-checks they are
 * still empty, so a seat taken a moment earlier is never deleted from under its
 * occupant: if fewer rows go than planned, the whole edit is rolled back.
 */
async function resizeTableSeats(run, tableId, capacity) {
  const { rows: seats } = await run(
    `SELECT id, seat_number,
            (guest_id IS NOT NULL OR probable_attendee_id IS NOT NULL OR invitee_id IS NOT NULL) AS occupied
     FROM table_seats WHERE seating_table_id = $1 ORDER BY seat_number`,
    [tableId]
  );
  const occupiedCount = seats.filter((seat) => seat.occupied).length;
  if (capacity < occupiedCount) throw new Error(CAPACITY_BELOW_SEATED);

  if (capacity > seats.length) {
    const firstNew = Math.max(0, ...seats.map((seat) => seat.seat_number)) + 1;
    await run(
      `INSERT INTO table_seats (seating_table_id, seat_number)
       SELECT $1, n FROM generate_series($2::int, $3::int) AS n`,
      [tableId, firstNew, firstNew + (capacity - seats.length) - 1]
    );
  } else if (capacity < seats.length) {
    const dropIds = seats
      .filter((seat) => !seat.occupied)
      .sort((a, b) => b.seat_number - a.seat_number)
      .slice(0, seats.length - capacity)
      .map((seat) => seat.id);
    const { rows: deleted } = await run(
      `DELETE FROM table_seats
       WHERE id = ANY($1::uuid[])
         AND guest_id IS NULL AND probable_attendee_id IS NULL AND invitee_id IS NULL
       RETURNING id`,
      [dropIds]
    );
    if (deleted.length !== dropIds.length) throw new Error(CAPACITY_BELOW_SEATED);
  }

  await run('UPDATE seating_tables SET capacity = $2, updated_at = now() WHERE id = $1', [tableId, capacity]);
}

/**
 * Delete a seating table and all its seats.
 *
 * With `onlyIfEmpty` — how a Common table is deleted (Action 68) — a table that
 * anyone sits at is refused (COMMON_TABLE_NOT_EMPTY, a 409): either admin may
 * delete an empty Common table, but neither may unseat the other side's people
 * by deleting the table under them. A side's own table is deleted as before and
 * its people become unseated.
 * `exec` (optional, last) is a query function, used by tests; production omits it.
 */
export async function deleteSeatingTable(tableId, { onlyIfEmpty = false } = {}, exec) {
  const run = exec ?? (useDb ? query : null);
  if (!run) {
    const index = seatingTables.findIndex((table) => table.id === tableId);
    if (index === -1) return { success: true };
    if (onlyIfEmpty && seatingTables[index].seats.some(isSeatOccupied)) {
      throw new Error(COMMON_TABLE_NOT_EMPTY);
    }
    seatingTables.splice(index, 1);
    return { success: true };
  }

  const { rows } = await run(
    `DELETE FROM seating_tables st WHERE st.id = $1 ${onlyIfEmpty ? `AND NOT ${TABLE_HAS_OCCUPANT}` : ''} RETURNING st.id`,
    [tableId]
  );
  if (!rows[0] && onlyIfEmpty) {
    const { rows: existing } = await run('SELECT id FROM seating_tables WHERE id = $1', [tableId]);
    if (existing[0]) throw new Error(COMMON_TABLE_NOT_EMPTY);
  }
  return { success: true };
}

/**
 * Assign a guest to a specific seat.
 *
 * Uniqueness is enforced by a partial unique index on table_seats(guest_id),
 * so two concurrent assignments cannot both succeed. A seat that already holds a
 * different person is refused (SEAT_ALREADY_TAKEN); guestId null clears the seat.
 * `exec` (optional, last) is a query function, used by tests; production omits it.
 */
export async function assignGuestToSeat(seatId, guestId, { dietaryRequirements, specialNotes } = {}, exec) {
  const run = exec ?? (useDb ? query : null);
  if (!run) {
    const found = findMemorySeat(seatId);
    if (!found) return null;

    if (guestId) {
      // Validate guest exists and is in a valid state to be seated
      const guest = guestStore.find((g) => g.id === guestId);
      if (!guest) throw new Error(GUEST_NOT_FOUND);
      if (guest.isDeleted) throw new Error(GUEST_DELETED);
      if (guest.rsvpStatus === 'declined') throw new Error(GUEST_DECLINED);

      if (seatHeldByAnother(found.seat, 'guestId', guestId)) {
        throw new Error(SEAT_ALREADY_TAKEN);
      }

      const clash = seatingTables.some((table) =>
        table.seats.some((seat) => seat.guestId === guestId && seat.id !== seatId)
      );
      if (clash) throw new Error(GUEST_ALREADY_SEATED);
    }

    const { seat } = found;
    seat.guestId = guestId || null;
    // A seat holds one occupant -- real Guest, ProbableAttendee, or Invitee -- never more than one.
    seat.probableAttendeeId = null;
    seat.inviteeId = null;
    seat.dietaryRequirements = dietaryRequirements || null;
    seat.specialNotes = specialNotes || null;

    return { id: seat.id, seat_number: seat.seatNumber, guest_id: seat.guestId };
  }

  try {
    // Validate guest exists and is in a valid state if assigning (not clearing)
    if (guestId) {
      const { rows: guestRows } = await run(
        'SELECT is_deleted, rsvp_status FROM guests WHERE id = $1',
        [guestId]
      );
      if (!guestRows.length) throw new Error(GUEST_NOT_FOUND);
      const guest = guestRows[0];
      if (guest.is_deleted) throw new Error(GUEST_DELETED);
      if (guest.rsvp_status === 'declined') throw new Error(GUEST_DECLINED);
    }

    const { rows } = await run(`
      UPDATE table_seats
      SET guest_id = $2,
          probable_attendee_id = NULL,
          invitee_id = NULL,
          dietary_requirements = $3,
          special_notes = $4,
          updated_at = now()
      WHERE id = $1
        ${guestId ? seatFreeOrHeldBy('guest_id') : ''}
      RETURNING id, seat_number, guest_id
    `, [seatId, guestId || null, dietaryRequirements || null, specialNotes || null]);

    if (rows[0]) return rows[0];
    return guestId ? await seatTakenOrMissing(run, seatId) : null;
  } catch (error) {
    if (error.code === UNIQUE_VIOLATION) {
      throw new Error(GUEST_ALREADY_SEATED);
    }
    throw error;
  }
}

/**
 * Remove guest from a seat. Also clears any ProbableAttendee occupant, since
 * a seat only ever holds one or the other — this is the general "clear seat"
 * path, reused by unassignProbableAttendeeFromSeat below.
 */
export async function unassignGuestFromSeat(seatId) {
  return assignGuestToSeat(seatId, null, {});
}

/**
 * Assign a ProbableAttendee placeholder to a seat. Mirrors assignGuestToSeat:
 * same concurrency-safe partial-unique-index pattern, same clash handling,
 * but for the anonymous buffer pool instead of a real Guest. A seat that already
 * holds a different occupant is refused (SEAT_ALREADY_TAKEN).
 */
export async function assignProbableAttendeeToSeat(seatId, probableAttendeeId, { dietaryRequirements, specialNotes } = {}, exec) {
  const run = exec ?? (useDb ? query : null);
  if (!run) {
    const found = findMemorySeat(seatId);
    if (!found) return null;

    if (probableAttendeeId && seatHeldByAnother(found.seat, 'probableAttendeeId', probableAttendeeId)) {
      throw new Error(SEAT_ALREADY_TAKEN);
    }

    if (probableAttendeeId) {
      const clash = seatingTables.some((table) =>
        table.seats.some((seat) => seat.probableAttendeeId === probableAttendeeId && seat.id !== seatId)
      );
      if (clash) throw new Error(PROBABLE_ALREADY_SEATED);
    }

    const { seat } = found;
    seat.probableAttendeeId = probableAttendeeId || null;
    seat.guestId = null;
    seat.inviteeId = null;
    seat.dietaryRequirements = dietaryRequirements || null;
    seat.specialNotes = specialNotes || null;

    return { id: seat.id, seat_number: seat.seatNumber, probable_attendee_id: seat.probableAttendeeId };
  }

  try {
    const { rows } = await run(`
      UPDATE table_seats
      SET probable_attendee_id = $2,
          guest_id = NULL,
          invitee_id = NULL,
          dietary_requirements = $3,
          special_notes = $4,
          updated_at = now()
      WHERE id = $1
        ${probableAttendeeId ? seatFreeOrHeldBy('probable_attendee_id') : ''}
      RETURNING id, seat_number, probable_attendee_id
    `, [seatId, probableAttendeeId || null, dietaryRequirements || null, specialNotes || null]);

    if (rows[0]) return rows[0];
    return probableAttendeeId ? await seatTakenOrMissing(run, seatId) : null;
  } catch (error) {
    if (error.code === UNIQUE_VIOLATION) {
      throw new Error(PROBABLE_ALREADY_SEATED);
    }
    throw error;
  }
}

/**
 * Remove a ProbableAttendee from a seat. A thin alias — clearing a seat is
 * the same operation regardless of what occupied it.
 */
export async function unassignProbableAttendeeFromSeat(seatId) {
  return assignGuestToSeat(seatId, null, {});
}

/**
 * Assign an individual Invitee (a named person from a multi-person
 * invitation) to a seat. Mirrors assignGuestToSeat/assignProbableAttendeeToSeat:
 * same concurrency-safe partial-unique-index pattern. A seat that already holds
 * a different occupant is refused (SEAT_ALREADY_TAKEN).
 */
export async function assignInviteeToSeat(seatId, inviteeId, { dietaryRequirements, specialNotes } = {}, exec) {
  const run = exec ?? (useDb ? query : null);
  if (!run) {
    const found = findMemorySeat(seatId);
    if (!found) return null;

    if (inviteeId) {
      // Validate invitee exists and is in a valid state to be seated
      const invitee = invitees.find((i) => i.id === inviteeId);
      if (!invitee) throw new Error(INVITEE_NOT_FOUND);
      // Derive invitee's RSVP status from their guest's status (invitees inherit their party's status)
      const guest = guestStore.find((g) => g.id === invitee.guestId);
      if (!guest || guest.isDeleted) throw new Error(INVITEE_NOT_FOUND);
      // A person the admin has not approved is not on the list yet (a guest's own request to add someone).
      if (invitee.approvalStatus && invitee.approvalStatus !== 'approved') throw new Error(INVITEE_NOT_FOUND);
      // The party may have accepted while this one person declined (each person RSVPs on their own).
      if (guest.rsvpStatus === 'declined' || invitee.rsvpStatus === 'declined') throw new Error(INVITEE_DECLINED);

      if (seatHeldByAnother(found.seat, 'inviteeId', inviteeId)) {
        throw new Error(SEAT_ALREADY_TAKEN);
      }

      const clash = seatingTables.some((table) =>
        table.seats.some((seat) => seat.inviteeId === inviteeId && seat.id !== seatId)
      );
      if (clash) throw new Error(INVITEE_ALREADY_SEATED);
    }

    const { seat } = found;
    seat.inviteeId = inviteeId || null;
    seat.guestId = null;
    seat.probableAttendeeId = null;
    seat.dietaryRequirements = dietaryRequirements || null;
    seat.specialNotes = specialNotes || null;

    return { id: seat.id, seat_number: seat.seatNumber, invitee_id: seat.inviteeId };
  }

  try {
    // Validate invitee exists and is in a valid state if assigning (not clearing)
    if (inviteeId) {
      const { rows: inviteeRows } = await run(
        `SELECT i.id, i.approval_status, i.rsvp_status AS invitee_rsvp_status, g.is_deleted, g.rsvp_status
         FROM invitees i JOIN guests g ON g.id = i.guest_id WHERE i.id = $1`,
        [inviteeId]
      );
      if (!inviteeRows.length) throw new Error(INVITEE_NOT_FOUND);
      const invitee = inviteeRows[0];
      if (invitee.is_deleted || invitee.approval_status !== 'approved') throw new Error(INVITEE_NOT_FOUND);
      if (invitee.rsvp_status === 'declined' || invitee.invitee_rsvp_status === 'declined') {
        throw new Error(INVITEE_DECLINED);
      }
    }

    const { rows } = await run(`
      UPDATE table_seats
      SET invitee_id = $2,
          guest_id = NULL,
          probable_attendee_id = NULL,
          dietary_requirements = $3,
          special_notes = $4,
          updated_at = now()
      WHERE id = $1
        ${inviteeId ? seatFreeOrHeldBy('invitee_id') : ''}
      RETURNING id, seat_number, invitee_id
    `, [seatId, inviteeId || null, dietaryRequirements || null, specialNotes || null]);

    if (rows[0]) return rows[0];
    return inviteeId ? await seatTakenOrMissing(run, seatId) : null;
  } catch (error) {
    if (error.code === UNIQUE_VIOLATION) {
      throw new Error(INVITEE_ALREADY_SEATED);
    }
    throw error;
  }
}

/**
 * True when this named person currently holds a seat. A guest may not decline a seated
 * person on their own: they must ask the couple to free the seat first.
 * `exec` (optional) is the open transaction's query function.
 */
export async function isInviteeSeated(inviteeId, exec) {
  const run = exec ?? (useDb ? query : null);
  if (!run) {
    return seatingTables.some((table) => table.seats.some((seat) => seat.inviteeId === inviteeId));
  }
  const { rows } = await run('SELECT 1 FROM table_seats WHERE invitee_id = $1 LIMIT 1', [inviteeId]);
  return rows.length > 0;
}

/**
 * Remove an Invitee from a seat. A thin alias — clearing a seat is the same
 * operation regardless of what occupied it.
 */
export async function unassignInviteeFromSeat(seatId) {
  return assignGuestToSeat(seatId, null, {});
}

/**
 * Finds whichever seat (if any) currently holds this invitee and clears it,
 * so deleting the invitee doesn't leave a seat stranded on a now-nonexistent
 * occupant. A no-op if the invitee was never seated. Called before deleting
 * the invitee row itself (see removeInvitee.js).
 *
 * `exec` (optional) is the open transaction's query function. On Postgres this is
 * one UPDATE that clears exactly what assignGuestToSeat(seatId, null) clears —
 * the invitee link plus the dietary requirements and notes — so it can run inside
 * the removal transaction without dragging assignGuestToSeat into it. The seat's
 * invitee_id has a unique partial index, so at most one seat can match.
 */
export async function unassignSeatByInviteeId(inviteeId, exec) {
  const run = exec ?? (useDb ? query : null);
  if (!run) {
    for (const table of seatingTables) {
      const seat = table.seats.find((entry) => entry.inviteeId === inviteeId);
      if (seat) return unassignInviteeFromSeat(seat.id);
    }
    return null;
  }

  const { rows } = await run(
    `UPDATE table_seats
     SET invitee_id = NULL,
         dietary_requirements = NULL,
         special_notes = NULL,
         updated_at = now()
     WHERE invitee_id = $1
     RETURNING id, seat_number, guest_id`,
    [inviteeId]
  );
  return rows[0] || null;
}

/**
 * Frees every seat held by a guest, or by any of that guest's invitees, and
 * wipes the dietary requirements and notes on them — the same end state as
 * assignGuestToSeat(seatId, null) leaves. Used when a whole guest is removed:
 * the table window reads seats with no is_deleted filter, so a removed guest
 * whose seats were never freed keeps showing on them. Returns how many seats
 * were freed.
 *
 * `exec` (optional) is the open transaction's query function.
 */
export async function unassignSeatsForGuest(guestId, exec) {
  const run = exec ?? (useDb ? query : null);
  if (!run) {
    const inviteeIds = new Set(
      invitees.filter((entry) => entry.guestId === guestId).map((entry) => entry.id)
    );
    let freed = 0;
    for (const table of seatingTables) {
      for (const seat of table.seats) {
        if (seat.guestId === guestId || (seat.inviteeId && inviteeIds.has(seat.inviteeId))) {
          seat.guestId = null;
          seat.inviteeId = null;
          seat.dietaryRequirements = null;
          seat.specialNotes = null;
          freed += 1;
        }
      }
    }
    return freed;
  }

  const { rows } = await run(
    `UPDATE table_seats
     SET guest_id = NULL,
         invitee_id = NULL,
         dietary_requirements = NULL,
         special_notes = NULL,
         updated_at = now()
     WHERE guest_id = $1
        OR invitee_id IN (SELECT id FROM invitees WHERE guest_id = $1)
     RETURNING id`,
    [guestId]
  );
  return rows.length;
}

// Only approved people take over from the guest's own name: a person still
// waiting for approval (or rejected) is not seatable, so it must not hide the guest.
function guestIdsWithApprovedInvitees() {
  return new Set(
    invitees.filter((invitee) => invitee.approvalStatus === 'approved').map((invitee) => invitee.guestId)
  );
}

/**
 * Get all accepted guests who are not yet seated. A guest that has any
 * approved invitee rows is seated individually instead (see
 * listUnassignedInvitees), so it's excluded here even if the party itself
 * shows 'accepted'.
 */
export async function listUnassignedGuests() {
  if (!useDb) {
    const seated = memorySeatedGuestIds();
    const guestIdsWithInvitees = guestIdsWithApprovedInvitees();
    return guestStore
      .filter(
        (guest) =>
          guest.rsvpStatus === 'accepted' &&
          guest.isDeleted !== true &&
          !seated.has(guest.id) &&
          !guestIdsWithInvitees.has(guest.id)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const { rows } = await query(`
    SELECT g.* FROM guests g
    WHERE g.rsvp_status = 'accepted'
      AND g.is_deleted = false
      AND NOT EXISTS (
        SELECT 1 FROM table_seats ts WHERE ts.guest_id = g.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM invitees i WHERE i.guest_id = g.id AND i.approval_status = 'approved'
      )
    ORDER BY g.name
  `);
  return rows;
}

/**
 * Individually accepted invitees (approved + accepted) with no seat yet —
 * feeds the "Accepted invitees" seat-assignment picker and the Balance to
 * Arrange count. People belonging to a removed (soft-deleted) guest are left
 * out: their records are kept for RSVP history, but they are no longer coming,
 * so they must not be offered for a seat or counted as still to arrange
 * (Next Action 57 — the guest list side of this, listUnassignedGuests, has
 * always skipped removed guests).
 */
export async function listUnassignedInvitees() {
  if (!useDb) {
    const seated = new Set(
      seatingTables.flatMap((table) => table.seats.map((seat) => seat.inviteeId).filter(Boolean))
    );
    const removedGuestIds = new Set(
      guestStore.filter((guest) => guest.isDeleted === true).map((guest) => guest.id)
    );
    return invitees
      .filter(
        (invitee) =>
          invitee.approvalStatus === 'approved' &&
          invitee.rsvpStatus === 'accepted' &&
          !seated.has(invitee.id) &&
          !removedGuestIds.has(invitee.guestId)
      )
      .map((invitee) => ({
        id: invitee.id,
        name: invitee.name,
        guestId: invitee.guestId,
        guestName: guestNameFor(invitee.guestId),
      }))
      .sort((a, b) => (a.guestName || '').localeCompare(b.guestName || '') || a.name.localeCompare(b.name));
  }

  const { rows } = await query(`
    SELECT i.id, i.name, i.guest_id AS "guestId", g.name AS "guestName"
    FROM invitees i
    JOIN guests g ON g.id = i.guest_id
    WHERE i.approval_status = 'approved'
      AND i.rsvp_status = 'accepted'
      AND g.is_deleted = false
      AND NOT EXISTS (SELECT 1 FROM table_seats ts WHERE ts.invitee_id = i.id)
    ORDER BY g.name, i.name
  `);
  return rows;
}

/**
 * Get all seated guests with their table info.
 */
export async function listAssignedGuests() {
  if (!useDb) {
    return [...seatingTables]
      .sort((a, b) => a.table_number - b.table_number)
      .flatMap((table) =>
        table.seats
          .filter((seat) => seat.guestId)
          .sort((a, b) => a.seatNumber - b.seatNumber)
          .map((seat) => {
            const guest = guestStore.find((entry) => entry.id === seat.guestId);
            return { ...guest, table_number: table.table_number, seat_number: seat.seatNumber };
          })
      );
  }

  const { rows } = await query(`
    SELECT
      g.*,
      st.table_number,
      ts.seat_number
    FROM table_seats ts
    JOIN guests g ON ts.guest_id = g.id
    JOIN seating_tables st ON ts.seating_table_id = st.id
    ORDER BY st.table_number, ts.seat_number
  `);
  return rows.map((row) => ({
    ...mapGuestRow(row),
    table_number: row.table_number,
    seat_number: row.seat_number,
  }));
}

/**
 * Get a single guest with their current table assignment.
 */
export async function getGuestWithTableAssignment(guestId) {
  if (!useDb) {
    const guest = guestStore.find((entry) => entry.id === guestId);
    if (!guest) return null;

    for (const table of seatingTables) {
      const seat = table.seats.find((entry) => entry.guestId === guestId);
      if (seat) {
        return {
          ...guest,
          table_number: table.table_number,
          seating_table_id: table.id,
          seat_number: seat.seatNumber,
          table_seat_id: seat.id,
        };
      }
    }

    return { ...guest, table_number: null, seating_table_id: null, seat_number: null, table_seat_id: null };
  }

  const { rows } = await query(`
    SELECT
      g.*,
      st.table_number,
      st.id as seating_table_id,
      ts.seat_number,
      ts.id as table_seat_id
    FROM guests g
    LEFT JOIN table_seats ts ON g.id = ts.guest_id
    LEFT JOIN seating_tables st ON ts.seating_table_id = st.id
    WHERE g.id = $1
  `, [guestId]);
  return rows[0] || null;
}

function memorySeatedProbableIds() {
  return new Set(
    seatingTables.flatMap((table) => table.seats.map((seat) => seat.probableAttendeeId).filter(Boolean))
  );
}

/**
 * Ids of whole parties already sitting on a seat, for the in-memory path.
 *
 * Added 2026-09-21 (Action 69): the party-aware functions below already called
 * this, but it was never written, so the no-DATABASE_URL path threw a
 * ReferenceError — which is the path the throwaway dev server uses for
 * click-testing.
 */
function memorySeatedGuestIds() {
  return new Set(
    seatingTables.flatMap((table) => table.seats.map((seat) => seat.guestId).filter(Boolean))
  );
}

/**
 * ProbableAttendee buffer per RSVP bucket (declined | pending) — see
 * PRD §16. Always returns both buckets, even at zero, so the dashboard
 * doesn't need to special-case an empty bucket.
 */
export async function getProbableAttendanceSummary() {
  if (!useDb) {
    const seatedIds = memorySeatedProbableIds();
    return PROBABLE_BUCKETS.map((bucket) => {
      const slots = probableAttendees.filter((slot) => slot.bucket === bucket);
      const seatedCount = slots.filter((slot) => seatedIds.has(slot.id)).length;
      return {
        bucket,
        bufferCount: slots.length,
        seatedCount,
        unseatedCount: slots.length - seatedCount,
      };
    });
  }

  const { rows } = await query(`
    SELECT pa.rsvp_bucket AS bucket, COUNT(*)::int AS buffer_count, COUNT(ts.id)::int AS seated_count
    FROM probable_attendees pa
    LEFT JOIN table_seats ts ON ts.probable_attendee_id = pa.id
    GROUP BY pa.rsvp_bucket
  `);
  const byBucket = new Map(rows.map((row) => [row.bucket, row]));

  return PROBABLE_BUCKETS.map((bucket) => {
    const row = byBucket.get(bucket);
    const bufferCount = row ? row.buffer_count : 0;
    const seatedCount = row ? row.seated_count : 0;
    return { bucket, bufferCount, seatedCount, unseatedCount: bufferCount - seatedCount };
  });
}

/**
 * Resize a bucket's ProbableAttendee pool to exactly `count`. Raising it
 * appends new anonymous slots; lowering it removes unseated slots first
 * (highest slot_index first) and refuses to drop below the currently-seated
 * count — the Admin must unassign those seats first.
 */
export async function setProbableAttendeeBuffer(bucket, count) {
  if (!PROBABLE_BUCKETS.includes(bucket)) {
    throw new Error(`Unknown RSVP bucket: ${bucket}`);
  }
  // Number('') and Number(null) are 0, so a blank box would silently save 0 — only a real number or numeric text counts.
  const isNumeric = typeof count === 'number' || (typeof count === 'string' && count.trim() !== '');
  const targetCount = isNumeric ? Number(count) : NaN;
  if (!Number.isInteger(targetCount) || targetCount < 0 || targetCount > MAX_BUFFER_COUNT) {
    throw new Error(INVALID_BUFFER_COUNT);
  }

  if (!useDb) {
    const seatedIds = memorySeatedProbableIds();
    const current = probableAttendees.filter((slot) => slot.bucket === bucket);
    const seatedSlots = current.filter((slot) => seatedIds.has(slot.id));

    if (targetCount < seatedSlots.length) {
      throw new Error(BUFFER_BELOW_SEATED);
    }

    if (targetCount > current.length) {
      const maxIndex = current.reduce((max, slot) => Math.max(max, slot.slotIndex), 0);
      for (let i = 1; i <= targetCount - current.length; i += 1) {
        probableAttendees.push({ id: crypto.randomUUID(), bucket, slotIndex: maxIndex + i });
      }
    } else if (targetCount < current.length) {
      const removable = current
        .filter((slot) => !seatedIds.has(slot.id))
        .sort((a, b) => b.slotIndex - a.slotIndex);
      const removeIds = new Set(removable.slice(0, current.length - targetCount).map((slot) => slot.id));
      for (let i = probableAttendees.length - 1; i >= 0; i -= 1) {
        if (removeIds.has(probableAttendees[i].id)) probableAttendees.splice(i, 1);
      }
    }

    return getProbableAttendanceSummary();
  }

  const { rows: seatedRows } = await query(`
    SELECT COUNT(*)::int AS seated_count
    FROM probable_attendees pa
    JOIN table_seats ts ON ts.probable_attendee_id = pa.id
    WHERE pa.rsvp_bucket = $1
  `, [bucket]);
  const seatedCount = seatedRows[0]?.seated_count || 0;
  if (targetCount < seatedCount) {
    throw new Error(BUFFER_BELOW_SEATED);
  }

  const { rows: countRows } = await query(`
    SELECT COUNT(*)::int AS total, COALESCE(MAX(slot_index), 0) AS max_index
    FROM probable_attendees WHERE rsvp_bucket = $1
  `, [bucket]);
  const total = countRows[0]?.total || 0;
  const maxIndex = countRows[0]?.max_index || 0;

  if (targetCount > total) {
    const params = [bucket];
    const valueRows = [];
    for (let i = 1; i <= targetCount - total; i += 1) {
      params.push(maxIndex + i);
      valueRows.push(`($1, $${params.length})`);
    }
    await query(
      `INSERT INTO probable_attendees (rsvp_bucket, slot_index) VALUES ${valueRows.join(', ')}`,
      params
    );
  } else if (targetCount < total) {
    await query(`
      DELETE FROM probable_attendees
      WHERE id IN (
        SELECT pa.id FROM probable_attendees pa
        LEFT JOIN table_seats ts ON ts.probable_attendee_id = pa.id
        WHERE pa.rsvp_bucket = $1 AND ts.id IS NULL
        ORDER BY pa.slot_index DESC
        LIMIT $2
      )
    `, [bucket, total - targetCount]);
  }

  return getProbableAttendanceSummary();
}

/**
 * Set the single "estimated to attend" number the screen shows. The two stored
 * buckets are an internal detail: new slots go to `pending`, and `declined`
 * keeps only the slots already seated.
 */
export async function setProbableAttendeeTotal(count) {
  const isNumeric = typeof count === 'number' || (typeof count === 'string' && count.trim() !== '');
  const total = isNumeric ? Number(count) : NaN;
  if (!Number.isInteger(total) || total < 0 || total > MAX_BUFFER_COUNT) {
    throw new Error(INVALID_BUFFER_COUNT);
  }

  const summary = await getProbableAttendanceSummary();
  // Checked before anything changes, so a refusal leaves both buckets as they were.
  if (total < summary.reduce((sum, row) => sum + row.seatedCount, 0)) {
    throw new Error(BUFFER_BELOW_SEATED);
  }

  const declinedSeated = summary.find((row) => row.bucket === 'declined').seatedCount;
  await setProbableAttendeeBuffer('declined', declinedSeated);
  return setProbableAttendeeBuffer('pending', total - declinedSeated);
}

/**
 * ProbableAttendee placeholders not currently seated — feeds the seat
 * assignment picker, grouped by bucket.
 */
export async function listUnassignedProbableAttendees() {
  if (!useDb) {
    const seatedIds = memorySeatedProbableIds();
    return [...probableAttendees]
      .filter((slot) => !seatedIds.has(slot.id))
      .sort((a, b) => a.bucket.localeCompare(b.bucket) || a.slotIndex - b.slotIndex)
      .map((slot) => ({
        id: slot.id,
        bucket: slot.bucket,
        slotIndex: slot.slotIndex,
        label: probableAttendeeLabel(slot.bucket, slot.slotIndex),
      }));
  }

  const { rows } = await query(`
    SELECT pa.id, pa.rsvp_bucket AS bucket, pa.slot_index AS "slotIndex"
    FROM probable_attendees pa
    WHERE NOT EXISTS (SELECT 1 FROM table_seats ts WHERE ts.probable_attendee_id = pa.id)
    ORDER BY pa.rsvp_bucket, pa.slot_index
  `);
  return rows.map((row) => ({ ...row, label: probableAttendeeLabel(row.bucket, row.slotIndex) }));
}

/**
 * PARTY-AWARE FUNCTIONS (2026-09-20, P1-14H)
 * Filter table arrangement data by party (bride or groom).
 */

/**
 * The tables one side works with: its own, then every Common table (Action 68),
 * each in number order and labelled with its `side`. The other side's own
 * tables are never returned. A Common table comes back with everyone seated at
 * it — the owner's decision is that both admins see who sits there.
 */
export async function listSeatingTablesByParty(party) {
  if (!useDb) {
    return [...seatingTables]
      .filter((t) => sideOf(t) === party || sideOf(t) === COMMON)
      .sort((a, b) => (sideOf(a) === COMMON) - (sideOf(b) === COMMON) || a.table_number - b.table_number)
      .map(hydrateMemoryTable);
  }

  const { rows } = await query(`
    ${TABLE_SELECT}
    WHERE st.assigned_to_party = $1 OR st.assigned_to_party = '${COMMON}'
    ${TABLE_GROUP_BY}
    ORDER BY (st.assigned_to_party = '${COMMON}'), st.table_number
  `, [party]);
  return rows;
}

/**
 * One side's individually accepted people with no seat yet — `listUnassignedInvitees`
 * filtered in SQL by their guest's side, the only place the side is reliable
 * (`mapGuestRow` drops `assigned_to_party`). Feeds the seat picker, Balance to
 * Arrange and the leftover summary (Action 68).
 */
export async function listUnassignedInviteesByParty(party) {
  if (!useDb) {
    const seated = new Set(
      seatingTables.flatMap((table) => table.seats.map((seat) => seat.inviteeId).filter(Boolean))
    );
    const sideGuestIds = new Set(
      guestStore
        .filter((guest) => guest.isDeleted !== true && sideOf(guest) === party)
        .map((guest) => guest.id)
    );
    return invitees
      .filter(
        (invitee) =>
          invitee.approvalStatus === 'approved' &&
          invitee.rsvpStatus === 'accepted' &&
          !seated.has(invitee.id) &&
          sideGuestIds.has(invitee.guestId)
      )
      .map((invitee) => ({
        id: invitee.id,
        name: invitee.name,
        guestId: invitee.guestId,
        guestName: guestNameFor(invitee.guestId),
      }))
      .sort((a, b) => (a.guestName || '').localeCompare(b.guestName || '') || a.name.localeCompare(b.name));
  }

  const { rows } = await query(`
    SELECT i.id, i.name, i.guest_id AS "guestId", g.name AS "guestName"
    FROM invitees i
    JOIN guests g ON g.id = i.guest_id
    WHERE g.assigned_to_party = $1
      AND i.approval_status = 'approved'
      AND i.rsvp_status = 'accepted'
      AND g.is_deleted = false
      AND NOT EXISTS (SELECT 1 FROM table_seats ts WHERE ts.invitee_id = i.id)
    ORDER BY g.name, i.name
  `, [party]);
  return rows;
}

/**
 * Get unassigned guests for a specific party.
 *
 * Mirrors `listUnassignedGuests`, including its rule that a party with named
 * people is left out: those are seated one person at a time through
 * `listUnassignedInvitees`, so offering the whole party as well would let the
 * same people be seated twice and counted twice in Balance to Arrange. The
 * party-aware copy dropped that rule (Action 69); restored 2026-09-21. Since
 * Action 67 every new party has named people, so without it almost every
 * party would have shown up in both pickers.
 */
export async function listUnassignedGuestsByParty(party) {
  if (!useDb) {
    const seatedIds = memorySeatedGuestIds();
    const guestIdsWithInvitees = guestIdsWithApprovedInvitees();
    return [...guestStore]
      .filter(
        (g) =>
          (g.assignedToParty ?? 'bride') === party &&
          g.rsvpStatus === 'accepted' &&
          !seatedIds.has(g.id) &&
          !guestIdsWithInvitees.has(g.id) &&
          !g.isDeleted
      )
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  const { rows } = await query(`
    SELECT g.id, g.name, g.code, g.relationship, g.slot_count
    FROM guests g
    WHERE g.assigned_to_party = $1
      AND g.rsvp_status = 'accepted'
      AND NOT EXISTS (SELECT 1 FROM table_seats ts WHERE ts.guest_id = g.id)
      AND NOT EXISTS (SELECT 1 FROM invitees i WHERE i.guest_id = g.id AND i.approval_status = 'approved')
      AND g.is_deleted = false
    ORDER BY g.created_at DESC
  `, [party]);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    code: row.code,
    relationship: row.relationship,
    slotCount: row.slot_count,
  }));
}

/** Get assigned guests for a specific party. */
export async function listAssignedGuestsByParty(party) {
  if (!useDb) {
    const seatedIds = memorySeatedGuestIds();
    return [...guestStore]
      .filter((g) => (g.assignedToParty ?? 'bride') === party && seatedIds.has(g.id) && !g.isDeleted)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  // EXISTS rather than SELECT DISTINCT: Postgres rejects DISTINCT with an ORDER BY
  // column that is not selected. rsvp_status feeds the "Table Arranged" count.
  const { rows } = await query(`
    SELECT g.id, g.name, g.code, g.relationship, g.slot_count, g.rsvp_status
    FROM guests g
    WHERE g.assigned_to_party = $1
      AND g.is_deleted = false
      AND EXISTS (SELECT 1 FROM table_seats ts WHERE ts.guest_id = g.id)
    ORDER BY g.created_at DESC
  `, [party]);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    code: row.code,
    relationship: row.relationship,
    slotCount: row.slot_count,
    rsvpStatus: row.rsvp_status,
  }));
}
