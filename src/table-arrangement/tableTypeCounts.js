/**
 * Counts for one kind of table (a side's own, or Common) on the seating summary.
 * `arranged` is real people; a probable-attendance placeholder is not one, but it
 * does take its seat, so it comes out of `available`.
 *
 * @param {Array<{capacity: number, seats: Array<object>}>} tables
 * @param {'bride' | 'groom'} party
 */
export function countTableType(tables, party) {
  let arranged = 0;
  let yours = 0;
  let held = 0;
  let available = 0;

  for (const table of tables) {
    const people = table.seats.filter((seat) => seat.guestId || seat.inviteeId);
    const placeholders = table.seats.filter((seat) => seat.probableAttendeeId).length;
    arranged += people.length;
    yours += people.filter((seat) => seat.occupantSide === party).length;
    held += placeholders;
    available += Math.max(0, table.capacity - people.length - placeholders);
  }

  return { tables: tables.length, arranged, yours, held, available };
}
