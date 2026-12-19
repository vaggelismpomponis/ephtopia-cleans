import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type * as AthensTimeModule from './athensTime';

let mod: typeof AthensTimeModule;

before(async () => {
  mod = (await import(new URL('./athensTime.ts', import.meta.url).href)) as typeof AthensTimeModule;
});

test('getAthensClock and window check during winter EET (UTC+2)', () => {
  // 2026-12-17 19:30 UTC => 21:30 EET (too early, winter cron slot is skipped)
  const earlyWinter = new Date('2026-12-17T19:30:00Z');
  assert.equal(mod.getAthensClock(earlyWinter).timeStr, '21:30');
  assert.equal(mod.isWithinAthensReminderWindow(earlyWinter), false);

  // 2026-12-17 20:30 UTC => 22:30 EET (exact target time)
  const targetWinter = new Date('2026-12-17T20:30:00Z');
  assert.equal(mod.getAthensClock(targetWinter).timeStr, '22:30');
  assert.equal(mod.isWithinAthensReminderWindow(targetWinter), true);

  // 2026-12-17 22:05 UTC => 2026-12-18 00:05 EET (midnight rollover excluded)
  const afterMidnightWinter = new Date('2026-12-17T22:05:00Z');
  const midnightClock = mod.getAthensClock(afterMidnightWinter);
  assert.equal(midnightClock.dateStr, '2026-12-18');
  assert.equal(midnightClock.timeStr, '00:05');
  assert.equal(mod.isWithinAthensReminderWindow(afterMidnightWinter), false);
});

test('getAthensClock and window check during summer EEST (UTC+3)', () => {
  // 2026-07-15 19:30 UTC => 22:30 EEST (exact target time)
  const targetSummer = new Date('2026-07-15T19:30:00Z');
  assert.equal(mod.getAthensClock(targetSummer).timeStr, '22:30');
  assert.equal(mod.isWithinAthensReminderWindow(targetSummer), true);

  // 2026-07-15 20:30 UTC => 23:30 EEST (backup slot also in evening window)
  const backupSummer = new Date('2026-07-15T20:30:00Z');
  assert.equal(mod.getAthensClock(backupSummer).timeStr, '23:30');
  assert.equal(mod.isWithinAthensReminderWindow(backupSummer), true);

  // 2026-07-15 21:05 UTC => 2026-07-16 00:05 EEST (midnight rollover excluded)
  const afterMidnightSummer = new Date('2026-07-15T21:05:00Z');
  const midnightClock = mod.getAthensClock(afterMidnightSummer);
  assert.equal(midnightClock.dateStr, '2026-07-16');
  assert.equal(midnightClock.timeStr, '00:05');
  assert.equal(mod.isWithinAthensReminderWindow(afterMidnightSummer), false);
});

test('getTomorrowAthensDate handles month-end, year-end, and EU DST transition days', () => {
  // Month-end (2026-02-28 22:30 EET => 2026-03-01)
  assert.equal(mod.getTomorrowAthensDate(new Date('2026-02-28T20:30:00Z')), '2026-03-01');

  // Year-end (2026-12-31 22:30 EET => 2027-01-01)
  assert.equal(mod.getTomorrowAthensDate(new Date('2026-12-31T20:30:00Z')), '2027-01-01');

  // Spring forward eve: 2026-03-28 22:30 EET (DST starts 2026-03-29 03:00 -> 23h day)
  assert.equal(mod.getTomorrowAthensDate(new Date('2026-03-28T20:30:00Z')), '2026-03-29');
  // Spring forward evening: 2026-03-29 22:30 EEST => 2026-03-30
  assert.equal(mod.getTomorrowAthensDate(new Date('2026-03-29T19:30:00Z')), '2026-03-30');

  // Fall back eve: 2026-10-24 22:30 EEST (DST ends 2026-10-25 04:00 -> 25h day)
  assert.equal(mod.getTomorrowAthensDate(new Date('2026-10-24T19:30:00Z')), '2026-10-25');
  // Fall back evening: 2026-10-25 22:30 EET => 2026-10-26
  assert.equal(mod.getTomorrowAthensDate(new Date('2026-10-25T20:30:00Z')), '2026-10-26');
});

test('isValidIsoDate and date arithmetic/formatting reject impossible calendar dates', () => {
  assert.equal(mod.isValidIsoDate('2026-12-18'), true);
  assert.equal(mod.isValidIsoDate('2024-02-29'), true); // leap year
  assert.equal(mod.isValidIsoDate('2026-02-29'), false); // non-leap year
  assert.equal(mod.isValidIsoDate('2026-02-31'), false);
  assert.equal(mod.isValidIsoDate('2026-13-01'), false);
  assert.equal(mod.isValidIsoDate('not-a-date'), false);

  assert.equal(mod.addDaysToIsoDate('2026-12-17', 1), '2026-12-18');
  assert.match(mod.formatGreekFullDate('2026-12-18'), /18/);
  assert.match(mod.formatGreekShortDate('2026-12-18'), /18\/12$/);
});

test('isWithinAthensReminderWindow supports VERCEL_CRON_WINDOW_START_MINUTES (22:00 Athens)', () => {
  // 2026-12-17 19:55 UTC => 21:55 EET (before 22:00 window)
  assert.equal(
    mod.isWithinAthensReminderWindow(
      new Date('2026-12-17T19:55:00Z'),
      mod.VERCEL_CRON_WINDOW_START_MINUTES
    ),
    false
  );

  // 2026-12-17 20:05 UTC => 22:05 EET (inside Vercel Cron window)
  assert.equal(
    mod.isWithinAthensReminderWindow(
      new Date('2026-12-17T20:05:00Z'),
      mod.VERCEL_CRON_WINDOW_START_MINUTES
    ),
    true
  );

  // 2026-12-17 22:05 UTC => 2026-12-18 00:05 EET (midnight rollover excluded)
  assert.equal(
    mod.isWithinAthensReminderWindow(
      new Date('2026-12-17T22:05:00Z'),
      mod.VERCEL_CRON_WINDOW_START_MINUTES
    ),
    false
  );
});
