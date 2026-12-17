import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { parseAcademicCalendar, findNextTermStart } from '../services/pdf/calendarParser';
import { parseTimetable } from '../services/pdf/timetableParser';
import { getScheduleForDate } from '../core/scheduleEngine';
import { addDays } from '../core/timeUtils';
import { StudentCohort, calendarSemesters, semesterNotInCalendar } from '../core/cohort';
import { semesterTermMismatch } from '../mobile/profileOptions';
import { teachingPeriodFromCalendar, closeOpenVacations } from '../core/term';
import { validateCalendar } from '../core/validator';
import { AcademicCalendar } from '../types/calendar';
import { WeeklyTimetable } from '../types/timetable';

/**
 * WHOLE-TERM WALK — the real calendar and timetable PDFs through the real
 * parser and engine, every date from July 2026 to January 2027, for a
 * 5th-semester and a 1st-semester student. Pins what each day shows so a
 * wrong day is caught here, not on a phone.
 */
const ref = (f: string) => fs.readFileSync(path.resolve(process.cwd(), 'docs/reference', f));
const parsed = parseAcademicCalendar(ref('Academic_Calendar_2026_27_Odd.pdf'));
const calendar: AcademicCalendar = {
  id: 'c',
  name: 'c',
  entries: parsed.entries.map((e, i) => ({ id: `e${i}`, ...e })),
};
const timetable: WeeklyTimetable = {
  id: 't',
  name: 't',
  academicTerm: '',
  classes: parseTimetable(ref('Timetable_Sem5_CSE_C.pdf')).classes.map((c, i) => ({ id: `c${i}`, ...c })),
};

const S5: StudentCohort = { semester: 5, level: null };
const S1: StudentCohort = { semester: 1, level: null };

type Kind = 'classes' | 'holiday' | 'vacation' | 'outside';
function kindOf(date: string, student: StudentCohort | null, cal: AcademicCalendar = calendar): Kind {
  const s = getScheduleForDate(date, timetable, cal, [], '08:00', student);
  if (s.isVacation) return 'vacation';
  if (s.isHoliday) return 'holiday';
  if (s.isOutsideTeachingPeriod) return 'outside';
  return 'classes';
}
function datesWhere(from: string, to: string, student: StudentCohort | null, kind: Kind): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (kindOf(d, student) === kind) out.push(d);
  return out;
}

describe('whole term from the reference calendar', () => {
  it('reads the next term start from the note on the last page', () => {
    expect(findNextTermStart(['Note: Commencement of AY 2026-27 Even : 4', 'th', 'Jan 2027'], 2026)).toBe('2027-01-04');
    expect(findNextTermStart(['Commencement of classes for UG-S3'], 2026)).toBeNull();
  });

  it('takes each semester\'s own first and last day of classes from the calendar', () => {
    expect(teachingPeriodFromCalendar(calendar.entries, S5)).toEqual({ start: '2026-07-08', end: '2026-11-13' });
    // UG-S1 starts 15 Jul, PG-S1 13 Jul; UG/PG unknown → the earlier date.
    expect(teachingPeriodFromCalendar(calendar.entries, S1)).toEqual({ start: '2026-07-13', end: '2026-11-20' });
    // No semester: the calendar's dates are all per group, so none is assumed.
    expect(teachingPeriodFromCalendar(calendar.entries, null)).toBeUndefined();
  });

  it('Semester 5: no classes before 8 Jul, classes until 13 Nov, then none; vacation 10 Dec – 3 Jan', () => {
    expect(datesWhere('2026-07-01', '2026-07-07', S5, 'classes')).toEqual([]);
    expect(kindOf('2026-07-08', S5)).toBe('classes');
    expect(kindOf('2026-11-13', S5)).toBe('classes');
    expect(datesWhere('2026-11-14', '2027-01-10', S5, 'classes')).toEqual([]);
    expect(kindOf('2026-12-09', S5)).toBe('outside');
    // The case found on the phone: every day of the break is vacation,
    // weekends and Christmas included.
    const vac = datesWhere('2026-12-01', '2027-01-10', S5, 'vacation');
    expect(vac[0]).toBe('2026-12-10');
    expect(vac[vac.length - 1]).toBe('2027-01-03');
    expect(vac).toHaveLength(25);
  });

  it('Semester 1: classes from 13 Jul to 20 Nov; vacation 17 Dec – 3 Jan, not from 10 Dec', () => {
    expect(datesWhere('2026-07-01', '2026-07-12', S1, 'classes')).toEqual([]);
    expect(kindOf('2026-07-13', S1)).toBe('classes');
    expect(kindOf('2026-11-20', S1)).toBe('classes');
    expect(datesWhere('2026-11-21', '2027-01-10', S1, 'classes')).toEqual([]);
    expect(kindOf('2026-12-10', S1)).toBe('outside');
    const vac = datesWhere('2026-12-01', '2027-01-10', S1, 'vacation');
    expect(vac[0]).toBe('2026-12-17');
    expect(vac[vac.length - 1]).toBe('2027-01-03');
  });

  it('holidays for everyone apply to every semester inside the term', () => {
    for (const d of ['2026-08-15', '2026-10-02', '2026-10-20', '2026-11-10']) {
      expect(kindOf(d, S5), d).toBe('holiday');
      expect(kindOf(d, S1), d).toBe('holiday');
    }
  });

  it('special timetable days use the printed weekday', () => {
    const day = (d: string) => getScheduleForDate(d, timetable, calendar, [], '08:00', S5).effectiveSourceDay;
    expect(day('2026-10-01')).toBe('Monday');
    expect(day('2026-10-31')).toBe('Friday');
    expect(day('2026-11-07')).toBe('Monday');
    expect(day('2026-11-12')).toBe('Tuesday');
  });

  it('a calendar saved before the fix gets its vacations as ranges on load', () => {
    const old = {
      ...calendar,
      entries: calendar.entries.map(e =>
        e.type === 'vacation' ? { ...e, startDate: undefined, endDate: undefined } : e
      ),
    };
    const loaded = validateCalendar(JSON.parse(JSON.stringify(old)));
    expect(loaded.isValid).toBe(true);
    // The note is not stored, so the break runs to the end of the calendar.
    expect(kindOf('2026-12-11', S5, loaded.data!)).toBe('vacation');
    expect(kindOf('2026-12-31', S5, loaded.data!)).toBe('vacation');
  });

  it('leaves vacations with a printed end, and other rows, alone', () => {
    const rows = [
      { date: '2026-12-10', title: 'Winter vacation 10-Dec to 20-Dec', type: 'vacation' as const, startDate: '2026-12-10', endDate: '2026-12-20' },
      { date: '2026-12-12', title: 'Holiday', type: 'holiday' as const },
      { date: '2026-12-15', title: 'Commencement of vacation for First Years', type: 'vacation' as const },
    ];
    const out = closeOpenVacations(rows, '2027-01-04');
    expect(out[0]).toBe(rows[0]);
    expect(out[1]).toBe(rows[1]);
    expect(out[2].endDate).toBe('2027-01-03');
  });
});

describe('a semester the calendar is not written for (found on a real phone)', () => {
  it('reads which semesters the odd-semester calendar is for', () => {
    expect(calendarSemesters(calendar.entries)).toEqual([1, 3, 5, 7]);
  });

  it('flags Semester 6 against it, not 5 or 1', () => {
    expect(semesterNotInCalendar(calendar.entries, { semester: 6, level: null })).toEqual([1, 3, 5, 7]);
    expect(semesterNotInCalendar(calendar.entries, S5)).toBeNull();
    expect(semesterNotInCalendar(calendar.entries, S1)).toBeNull();
    expect(semesterNotInCalendar(calendar.entries, { semester: null, level: null })).toBeNull();
  });

  it('Semester 6 gets no term dates from it', () => {
    expect(teachingPeriodFromCalendar(calendar.entries, { semester: 6, level: null })).toBeUndefined();
  });

  it('names nothing for a calendar without numbered groups', () => {
    expect(calendarSemesters([{ title: 'Holiday' }, { title: 'Vacation for First Years' }])).toBeNull();
  });
});

describe('semester vs the half of the academic year', () => {
  it('notes an even semester in the odd half and the reverse', () => {
    expect(semesterTermMismatch('Semester 6', '2026–27')).toContain('even half');
    expect(semesterTermMismatch('Semester 5', '2026–27 Even')).toContain('odd half');
    expect(semesterTermMismatch('Semester 6', '2026–27 Even')).toBeNull();
    expect(semesterTermMismatch('Semester 5', '2026–27')).toBeNull();
    expect(semesterTermMismatch('', '2026–27')).toBeNull();
    expect(semesterTermMismatch('Semester 5', '')).toBeNull();
  });
});
