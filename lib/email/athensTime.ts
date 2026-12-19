export const ATHENS_TIMEZONE = 'Europe/Athens';

/**
 * Start of the Athens evening send window (22:25 local time).
 * Gives a 5-minute buffer before the 22:30 target while remaining 55 minutes
 * after the 21:30 winter cron trigger and excluding 00:00+ of the next day.
 */
export const REMINDER_WINDOW_START_MINUTES = 22 * 60 + 25;

/**
 * Start of the Vercel Cron window (22:00 local Athens time).
 * Vercel Hobby runs `0 20 * * *` within 20:00–20:59 UTC (22:00–22:59 EET winter,
 * 23:00–23:59 EEST summer) — always the same evening before midnight.
 */
export const VERCEL_CRON_WINDOW_START_MINUTES = 22 * 60;

export interface AthensClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dateStr: string;
  timeStr: string;
}

const athensClockFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ATHENS_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const greekFullDateFormatter = new Intl.DateTimeFormat('el-GR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const greekShortDateFormatter = new Intl.DateTimeFormat('el-GR', {
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  timeZone: 'UTC',
});

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseIsoDateParts(isoDate: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

/** Returns the current calendar date and wall-clock time in Europe/Athens. */
export function getAthensClock(now: Date = new Date()): AthensClock {
  const parts = athensClockFormatter.formatToParts(now);
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((p) => p.type === type)?.value;
    if (!found) {
      throw new Error(`Missing Intl part "${type}" for Europe/Athens clock`);
    }
    return Number(found);
  };

  const year = lookup('year');
  const month = lookup('month');
  const day = lookup('day');
  const hour = lookup('hour');
  const minute = lookup('minute');

  return {
    year,
    month,
    day,
    hour,
    minute,
    dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
    timeStr: `${pad2(hour)}:${pad2(minute)}`,
  };
}

/** Validates a strict YYYY-MM-DD calendar date (rejecting impossible dates like 2026-02-31). */
export function isValidIsoDate(value: string): boolean {
  return parseIsoDateParts(value) !== null;
}

/** Performs DST-safe calendar day arithmetic on a YYYY-MM-DD date string. */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    throw new Error(`Invalid ISO date: "${isoDate}"`);
  }

  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

/** Returns tomorrow's YYYY-MM-DD date in Europe/Athens. */
export function getTomorrowAthensDate(now: Date = new Date()): string {
  const { dateStr } = getAthensClock(now);
  return addDaysToIsoDate(dateStr, 1);
}

/**
 * Checks whether the current Europe/Athens wall-clock time is within the evening
 * reminder send window (default 22:25–23:59, or custom start–23:59).
 */
export function isWithinAthensReminderWindow(
  now: Date = new Date(),
  minMinutesSinceMidnight: number = REMINDER_WINDOW_START_MINUTES
): boolean {
  const clock = getAthensClock(now);
  const minutesSinceMidnight = clock.hour * 60 + clock.minute;
  return minutesSinceMidnight >= minMinutesSinceMidnight;
}

/** Formats a YYYY-MM-DD date in full Greek long form (e.g. "Παρασκευή, 18 Δεκεμβρίου 2026"). */
export function formatGreekFullDate(isoDate: string): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    throw new Error(`Invalid ISO date: "${isoDate}"`);
  }

  return greekFullDateFormatter.format(new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0)));
}

/** Formats a YYYY-MM-DD date in concise Greek form (e.g. "Παρ 18/12") for email subjects. */
export function formatGreekShortDate(isoDate: string): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    throw new Error(`Invalid ISO date: "${isoDate}"`);
  }

  const formatParts = greekShortDateFormatter.formatToParts(
    new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0))
  );
  const weekday = (formatParts.find((p) => p.type === 'weekday')?.value ?? '').replace(/\.$/, '');
  const day = formatParts.find((p) => p.type === 'day')?.value ?? pad2(parts.day);
  const month = formatParts.find((p) => p.type === 'month')?.value ?? pad2(parts.month);

  return `${weekday} ${day}/${month}`.trim();
}
