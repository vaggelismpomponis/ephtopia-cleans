-- ============================================================
-- OPTIONAL Reference Migration for future SabeeApp API / Cron Sync
-- The CSV Importer works today without running this migration,
-- using [SabeeApp #<reservation_id>] tagging on cleaning_records.
-- Run this only when connecting automated SabeeApp Connect API / iCal sync.
-- ============================================================

ALTER TABLE cleaning_properties
  ADD COLUMN IF NOT EXISTS external_source TEXT,
  ADD COLUMN IF NOT EXISTS external_room_id TEXT,
  ADD COLUMN IF NOT EXISTS ical_url TEXT;

ALTER TABLE cleaning_records
  ADD COLUMN IF NOT EXISTS external_source TEXT,
  ADD COLUMN IF NOT EXISTS external_booking_id TEXT;

CREATE INDEX IF NOT EXISTS idx_cleaning_properties_external
  ON cleaning_properties(external_source, external_room_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cleaning_records_external_unique
  ON cleaning_records(external_source, external_booking_id, scheduled_date)
  WHERE external_source IS NOT NULL AND external_booking_id IS NOT NULL;
