-- ============================================================
-- Ephtopia Cleans — Automated Day-Before Cleaning Reminders
-- Run this in Supabase Dashboard → Database → SQL Editor
-- ============================================================

-- 1. Track when the day-before reminder email was sent for each cleaning
ALTER TABLE cleaning_records
  ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ DEFAULT NULL;

-- 2. Partial index for fast lookup of pending day-before reminders
CREATE INDEX IF NOT EXISTS idx_cleaning_records_reminder_pending
  ON cleaning_records (scheduled_date)
  WHERE reminder_sent_at IS NULL AND status IN ('scheduled', 'in_progress');

-- 3. Reset reminder_sent_at if a cleaning is rescheduled to a different date
CREATE OR REPLACE FUNCTION reset_cleaning_reminder_on_reschedule()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.scheduled_date IS DISTINCT FROM OLD.scheduled_date THEN
    NEW.reminder_sent_at = NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS cleaning_records_reset_reminder_on_reschedule ON cleaning_records;

CREATE TRIGGER cleaning_records_reset_reminder_on_reschedule
  BEFORE UPDATE ON cleaning_records
  FOR EACH ROW
  EXECUTE FUNCTION reset_cleaning_reminder_on_reschedule();
