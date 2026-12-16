import { DailySchedule } from '../types/schedule';
import {
  addDays,
  formatDateShort,
  formatMinutesToTime,
  formatTime12Hour,
  getDayOfWeek,
  parseTimeToMinutes,
} from './timeUtils';

/** A moment the time simulator can jump to. */
export interface SimPreset {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  label: string;
}

/**
 * Quick presets for the time simulator, worked out from the student's own
 * schedule (timetable, calendar and changes), so they point at real classes:
 * just before the first class, during a lab, in a break, after classes.
 *
 * Looks at the next `daysAhead` days from `from` and uses the first day that
 * has classes (holidays, vacations and days outside the teaching period are
 * skipped by the schedule itself). Returns [] when there are no classes.
 */
export function buildSimulatorPresets(
  from: string,
  getSchedule: (date: string) => DailySchedule,
  daysAhead = 14
): SimPreset[] {
  const days: DailySchedule[] = [];
  for (let i = 0; i < daysAhead; i++) {
    const day = getSchedule(addDays(from, i));
    if (day.classes.length > 0) days.push(day);
  }
  if (days.length === 0) return [];

  const at = (date: string, minutes: number, what: string): SimPreset => {
    const time = formatMinutesToTime(Math.max(0, Math.min(minutes, 23 * 60 + 59)));
    const day = getDayOfWeek(date).slice(0, 3);
    return {
      date,
      time,
      label: `${day} ${formatDateShort(date)}, ${formatTime12Hour(time)} · ${what}`,
    };
  };
  const sorted = (d: DailySchedule) =>
    [...d.classes].sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  const first = days[0];
  const classes = sorted(first);
  const presets: SimPreset[] = [];

  presets.push(at(first.date, parseTimeToMinutes(classes[0].startTime) - 10, `before ${classes[0].courseName}`));

  // A lab on the first such day if there is one, else the second class.
  let lab: { date: string; start: number; name: string } | null = null;
  for (const d of days) {
    const c = sorted(d).find(x => x.type === 'lab');
    if (c) {
      lab = { date: d.date, start: parseTimeToMinutes(c.startTime), name: c.courseName };
      break;
    }
  }
  if (lab) presets.push(at(lab.date, lab.start + 15, `during ${lab.name}`));
  else if (classes[1]) {
    presets.push(at(first.date, parseTimeToMinutes(classes[1].startTime) + 15, `during ${classes[1].courseName}`));
  }

  const gap = first.freePeriods[0];
  if (gap) {
    const name = gap.label.replace(/\s*\(\d+ mins\)$/, '').toLowerCase();
    presets.push(at(first.date, parseTimeToMinutes(gap.startTime) + 5, `in a ${name}`));
  }

  const lastEnd = Math.max(...classes.map(c => parseTimeToMinutes(c.endTime)));
  presets.push(at(first.date, lastEnd + 15, 'after classes'));

  return presets;
}
