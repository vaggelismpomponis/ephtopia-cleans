import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  formatPropertyTitle,
  type CleaningCategory,
  type CleaningPriority,
  type CleaningRecord,
} from '@/lib/types/cleanings';
import {
  REMINDER_WINDOW_START_MINUTES,
  VERCEL_CRON_WINDOW_START_MINUTES,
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

export interface CleaningReminderSummary {
  id: string;
  category: CleaningCategory;
  propertyTitle: string;
  address: string;
  scheduledTime: string | null;
  cleanerName: string | null;
  priority: CleaningPriority;
  reminderSentAt: string | null;
}

export interface RunCleaningRemindersOptions {
  targetDate?: string;
  force?: boolean;
  dryRun?: boolean;
  source?: 'vercel-cron';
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
  alreadySentCount: number;
  cleaningIds: string[];
  cleanings: CleaningReminderSummary[];
  recipient?: string;
  subject?: string;
  messageId?: string;
}

function toReminderSummary(
  record: CleaningRecord,
  overrideSentAt?: string
): CleaningReminderSummary {
  return {
    id: record.id,
    category: record.category,
    propertyTitle: formatPropertyTitle(record.property_name, record.address),
    address: record.address,
    scheduledTime: record.scheduled_time?.trim() || null,
    cleanerName: record.cleaner_name?.trim() || null,
    priority: record.priority,
    reminderSentAt: overrideSentAt ?? record.reminder_sent_at ?? null,
  };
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

  const minWindowMinutes =
    options.source === 'vercel-cron'
      ? VERCEL_CRON_WINDOW_START_MINUTES
      : REMINDER_WINDOW_START_MINUTES;

  if (!options.force && !options.dryRun && !isWithinAthensReminderWindow(now, minWindowMinutes)) {
    return {
      ok: true,
      status: 'skipped_outside_window',
      targetDate,
      athensDate: clock.dateStr,
      athensTime: clock.timeStr,
      sent: false,
      count: 0,
      alreadySentCount: 0,
      cleaningIds: [],
      cleanings: [],
    };
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('cleaning_records')
    .select(CLEANING_REMINDER_COLUMNS)
    .eq('scheduled_date', targetDate)
    .in('status', ['scheduled', 'in_progress']);

  if (error) {
    if (error.code === '42703' || error.message.includes('reminder_sent_at')) {
      throw new Error(
        'Database column cleaning_records.reminder_sent_at is missing. Run lib/supabase/migrations/add_cleaning_reminder_sent_at.sql in Supabase SQL Editor.'
      );
    }
    throw new Error(`Supabase query failed: ${error.message}`);
  }

  const allActive = sortCleaningsForDigest((data ?? []) as unknown as CleaningRecord[]);
  const alreadySent = allActive.filter((record) => Boolean(record.reminder_sent_at));
  const pending = allActive.filter((record) => !record.reminder_sent_at);
  const sorted = options.force ? allActive : pending;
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
      alreadySentCount: alreadySent.length,
      cleaningIds: [],
      cleanings: allActive.map((record) => toReminderSummary(record)),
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
      alreadySentCount: alreadySent.length,
      cleaningIds,
      cleanings: sorted.map((record) => toReminderSummary(record)),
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
    alreadySentCount: alreadySent.length,
    cleaningIds,
    cleanings: sorted.map((record) => toReminderSummary(record, sentAt)),
    recipient: mailResult.to,
    subject: digest.subject,
    messageId: mailResult.messageId,
  };
}
