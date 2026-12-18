-- 042_create_guest_attendance.sql
-- Added 2026-12-18: what actually happened on the day, one row per invitation (guest):
-- how many people came, whether that number is only an estimate, and the gift the party
-- gave (an amount, and/or a note for a gift that was not money). Admin only: no guest
-- page reads it. Additive: no existing table is changed. A guest with nothing recorded
-- has no row, so "not recorded yet" (no row) is different from "nobody came" (count 0).
-- Deleting a guest removes their row. The backup and restore scripts find the table
-- by themselves.
-- HITL: the owner runs `npm run migrate` BEFORE the code is pushed. Until then the
-- Attendance page shows "needs the database update" and the rest of the site works.

CREATE TABLE IF NOT EXISTS guest_attendance (
  guest_id uuid PRIMARY KEY REFERENCES guests(id) ON DELETE CASCADE,
  attended_count integer CHECK (attended_count IS NULL OR (attended_count >= 0 AND attended_count <= 999)),
  count_is_estimate boolean NOT NULL DEFAULT false,
  gift_amount numeric(12, 2) CHECK (gift_amount IS NULL OR gift_amount >= 0),
  gift_note text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
