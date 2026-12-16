import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import type { CleaningRecord } from '@/lib/types/cleanings';
import {
  getAthensClock,
  getTomorrowAthensDate,
  isValidIsoDate,
  isWithinAthensReminderWindow,
} from './athensTime';
import { buildCleaningDigestEmail, sortCleaningsForDigest } from './cleaningDigestTemplate';
import { DEFAULT_REMINDER_RECIPIENT, sendCleaningReminderEmail } from './gmailMailer';

const CLEANING_REMINDER_COLUMNS = [
  'id',
  'category',
  'client_name',
  'client_phone',
  'property_name',
  'address',
  'area',
  'floor',
  'access_code',
  'entry_instructions',
  'cleaning_instructions',
  'scheduled_date',
  'scheduled_time',
  'status',
  'priority',
  'cleaner_name',
  'driver_name',
  'linen_requirements',
  'special_notes',
  'reminder_sent_at',
].join(', ');

export interface RunCleaningRemindersOptions {
  targetDate?: string;
  force?: boolean;
  dryRun?: boolean;
  now?: Date;
}

export type ReminderRunStatus =
  | 'skipped_outside_window'
  | 'no_pending_cleanings'
  | 'dry_run'
  | 'sent';

export interface RunCleaningRemindersResult {
  ok: true;
  status: ReminderRunStatus;
  targetDate: string;
  athensDate: string;
  athensTime: string;
  sent: boolean;
  count: number;
  cleaningIds: string[];
  recipient?: string;
  subject?: string;
  messageId?: string;
}

function assertSupabaseEnv(): void {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) {
    throw new Error('Missing required env var: NEXT_PUBLIC_SUPABASE_URL');
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    throw new Error('Missing required env var: SUPABASE_SERVICE_ROLE_KEY');
  }
}

/**
 * Finds pending cleanings for tomorrow (or targetDate), sends a single Greek daily digest
 * via Gmail SMTP, and marks reminder_sent_at in Supabase to prevent duplicate sends.
 */
export async function runCleaningReminders(
  options: RunCleaningRemindersOptions = {}
): Promise<RunCleaningRemindersResult> {
  assertSupabaseEnv();

  const now = options.now ?? new Date();
  const clock = getAthensClock(now);
  const targetDate = options.targetDate ?? getTomorrowAthensDate(now);

  if (!isValidIsoDate(targetDate)) {
    throw new Error(`Invalid targetDate "${targetDate}". Expected YYYY-MM-DD.`);
  }

  if (!options.force && !options.dryRun && !isWithinAthensReminderWindow(now)) {
    return {
      ok: true,
      status: 'skipped_outside_window',
      targetDate,
      athensDate: clock.dateStr,
      athensTime: clock.timeStr,
      sent: false,
      count: 0,
      cleaningIds: [],
    };
  }

  const supabase = createAdminClient();
  let query = supabase
    .from('cleaning_records')
    .select(CLEANING_REMINDER_COLUMNS)
    .eq('scheduled_date', targetDate)
    .in('status', ['scheduled', 'in_progress']);

  if (!options.force) {
    query = query.is('reminder_sent_at', null);
  }

  const { data, error } = await query;

  if (error) {
    if (error.code === '42703' || error.message.includes('reminder_sent_at')) {
      throw new Error(
        'Database column cleaning_records.reminder_sent_at is missing. Run lib/supabase/migrations/add_cleaning_reminder_sent_at.sql in Supabase SQL Editor.'
      );
    }
    throw new Error(`Supabase query failed: ${error.message}`);
  }

  const records = (data ?? []) as unknown as CleaningRecord[];
  const sorted = sortCleaningsForDigest(records);
  const cleaningIds = sorted.map((record) => record.id);

  if (sorted.length === 0) {
    return {
      ok: true,
      status: 'no_pending_cleanings',
      targetDate,
      athensDate: clock.dateStr,
      athensTime: clock.timeStr,
      sent: false,
      count: 0,
      cleaningIds: [],
    };
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://www.ephtopia-cleans.gr';
  const digest = buildCleaningDigestEmail(sorted, targetDate, siteUrl);
  const recipient = process.env.CLEANING_REMINDER_TO?.trim() || DEFAULT_REMINDER_RECIPIENT;

  if (options.dryRun) {
    return {
      ok: true,
      status: 'dry_run',
      targetDate,
      athensDate: clock.dateStr,
      athensTime: clock.timeStr,
      sent: false,
      count: sorted.length,
      cleaningIds,
      recipient,
      subject: digest.subject,
    };
  }

  const mailResult = await sendCleaningReminderEmail({
    to: recipient,
    subject: digest.subject,
    html: digest.html,
    text: digest.text,
  });

  const sentAt = new Date().toISOString();
  const { error: updateError } = await supabase
    .from('cleaning_records')
    .update({ reminder_sent_at: sentAt })
    .in('id', cleaningIds);

  if (updateError) {
    console.error(
      `[runCleaningReminders] Email sent (messageId=${mailResult.messageId}) but failed to update reminder_sent_at:`,
      updateError.message
    );
    throw new Error(
      `Email sent (messageId=${mailResult.messageId}) but failed to record reminder_sent_at: ${updateError.message}`
    );
  }

  return {
    ok: true,
    status: 'sent',
    targetDate,
    athensDate: clock.dateStr,
    athensTime: clock.timeStr,
    sent: true,
    count: sorted.length,
    cleaningIds,
    recipient: mailResult.to,
    subject: digest.subject,
    messageId: mailResult.messageId,
  };
}
