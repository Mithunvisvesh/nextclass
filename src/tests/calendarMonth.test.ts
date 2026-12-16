import { describe, it, expect, afterEach } from 'vitest';
import { yearMonthOfIsoDate } from '../core/timeUtils';

const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

describe('Calendar month for a selected date', () => {
  it('M1: the 1st of a month opens that month even in timezones behind UTC', () => {
    process.env.TZ = 'America/New_York';
    // The old code, new Date('2026-12-01'), is UTC midnight = Nov 30 in New York.
    expect(new Date('2026-12-01').getMonth()).toBe(10);
    expect(yearMonthOfIsoDate('2026-12-01')).toEqual({ year: 2026, month: 11 });
    expect(yearMonthOfIsoDate('2027-01-01')).toEqual({ year: 2027, month: 0 });
  });

  it('M2: works in India and for ordinary dates', () => {
    process.env.TZ = 'Asia/Kolkata';
    expect(yearMonthOfIsoDate('2026-07-08')).toEqual({ year: 2026, month: 6 });
  });

  it('M3: an invalid date falls back to the current month', () => {
    const now = new Date();
    expect(yearMonthOfIsoDate('not-a-date')).toEqual({ year: now.getFullYear(), month: now.getMonth() });
  });
});
