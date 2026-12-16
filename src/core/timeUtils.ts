import { DayOfWeek } from '../types/timetable';

const DAYS_OF_WEEK: DayOfWeek[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday'
];

/**
 * Parses YYYY-MM-DD to DayOfWeek
 */
export function getDayOfWeek(dateStr: string): DayOfWeek {
  const parts = dateStr.split('-').map(Number);
  // Using UTC or local with fixed year/month/day
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return DAYS_OF_WEEK[d.getDay()];
}

/**
 * Formats YYYY-MM-DD to "Wednesday, Sep 16, 2026"
 */
export function formatDatePretty(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

/**
 * Formats YYYY-MM-DD to "Sep 16"
 */
export function formatDateShort(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric'
  });
}

const STRICT_HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Strict 24-hour HH:mm validation ("00:00" through "23:59").
 * Rejects malformed values like "9am", "9:0", "24:00", "12:60" instead of coercing them.
 */
export function isValidTimeString(timeStr: string): boolean {
  if (typeof timeStr !== 'string') return false;
  return STRICT_HHMM_REGEX.test(timeStr.trim());
}

const STRICT_ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Strict YYYY-MM-DD validation, including real calendar dates
 * (rejects "2026-02-30", "2026-13-01", "2026-9-4").
 */
export function isValidIsoDateString(dateStr: string): boolean {
  if (typeof dateStr !== 'string') return false;
  const clean = dateStr.trim();
  if (!STRICT_ISO_DATE_REGEX.test(clean)) return false;
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/**
 * Converts a strictly valid "HH:mm" (00:00–23:59) to minutes since midnight.
 * Returns NaN for anything else — callers must treat non-finite results as
 * "unknown time" rather than midnight; garbage is never silently coerced.
 */
export function parseTimeToMinutes(timeStr: string): number {
  if (!isValidTimeString(timeStr)) return NaN;
  const parts = timeStr.trim().split(':');
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  return h * 60 + m;
}

/**
 * Converts minutes since midnight back to "HH:mm"
 */
export function formatMinutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

/**
 * Converts "14:00" to "2:00 PM"
 */
export function formatTime12Hour(timeStr: string): string {
  if (!timeStr) return '';
  const [hStr, mStr] = timeStr.split(':');
  const h = parseInt(hStr, 10);
  const m = mStr || '00';
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${ampm}`;
}

/**
 * Adds n days to ISO date string
 */
export function addDays(dateStr: string, days: number): string {
  const parts = dateStr.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() + days);
  const year = d.getFullYear();
  const month = (d.getMonth() + 1).toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns today's ISO date string 'YYYY-MM-DD'
 */
export function getTodayIsoString(overrideDate?: string): string {
  if (overrideDate) return overrideDate;
  const d = new Date();
  const year = d.getFullYear();
  const month = (d.getMonth() + 1).toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns current time 'HH:mm'
 */
export function getCurrentTimeIso(overrideTime?: string): string {
  if (overrideTime) return overrideTime;
  const d = new Date();
  const hours = d.getHours().toString().padStart(2, '0');
  const minutes = d.getMinutes().toString().padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * The date and time the app should treat as "now".
 * With simulation active, the simulated values win. Otherwise both values are
 * read from the same instant, so the date can never lag the clock (e.g. an
 * app left open overnight showing yesterday's schedule against today's time).
 */
export function resolveEffectiveNow(
  sim: { isSimulationActive: boolean; simulatedDate?: string; simulatedTime?: string },
  now: Date = new Date()
): { date: string; time: string } {
  const pad = (n: number) => n.toString().padStart(2, '0');
  const realDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const realTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return {
    date: sim.isSimulationActive && sim.simulatedDate ? sim.simulatedDate : realDate,
    time: sim.isSimulationActive && sim.simulatedTime ? sim.simulatedTime : realTime,
  };
}

/**
 * Year and 0-based month of a YYYY-MM-DD date, read from the string itself.
 * (new Date('2026-12-01') is UTC midnight, which is still November in
 * timezones behind UTC.) Invalid input gives the current month.
 */
export function yearMonthOfIsoDate(dateStr: string): { year: number; month: number } {
  if (isValidIsoDateString(dateStr)) {
    const [y, m] = dateStr.split('-').map(Number);
    return { year: y, month: m - 1 };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}
