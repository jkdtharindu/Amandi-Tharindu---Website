-- 043_create_gift_entries.sql
-- Added 2026-12-18: the attendance sheet is recorded the way the day happened, one gift
-- envelope at a time. An envelope names who gave it (a guest from the list, or a name
-- typed by the admin), which people arrived with it (people from that guest's party, and/or
-- names typed in because they were not on the list) and the gift amount. The final count
-- of people and the gift total are added up from these rows. Admin only: no guest page
-- reads them. Additive: no existing table is changed. (042's guest_attendance table is no
-- longer read; it is left in place so nothing is lost.)
-- HITL: the owner runs `npm run migrate` BEFORE the code is pushed. Until then the
-- Attendance page says it needs the database update and the rest of the site works.

CREATE TABLE IF NOT EXISTS gift_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The side (bride or groom) whose admin recorded it; only that admin edits it.
  party text NOT NULL CHECK (party IN ('bride', 'groom')),
  guest_id uuid REFERENCES guests(id) ON DELETE SET NULL,
  -- The giver's name as shown: the guest's name when picked, or the typed name.
  giver_label text NOT NULL,
  gift_amount numeric(12, 2) CHECK (gift_amount IS NULL OR gift_amount >= 0),
  gift_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gift_entries_party_idx ON gift_entries (party, created_at);

CREATE TABLE IF NOT EXISTS gift_entry_people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid NOT NULL REFERENCES gift_entries(id) ON DELETE CASCADE,
  -- Set for a person picked from the guest list; NULL for a name typed in by hand.
  invitee_id uuid REFERENCES invitees(id) ON DELETE SET NULL,
  name text NOT NULL,
  is_typed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS gift_entry_people_entry_idx ON gift_entry_people (entry_id);

-- A listed person is counted once: they can arrive with one envelope only.
CREATE UNIQUE INDEX IF NOT EXISTS gift_entry_people_invitee_uniq
  ON gift_entry_people (invitee_id) WHERE invitee_id IS NOT NULL;
