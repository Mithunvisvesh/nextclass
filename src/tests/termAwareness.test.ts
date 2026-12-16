import { describe, it, expect } from 'vitest';
import { getScheduleForDate, calendarEntryAppliesToDate } from '../core/scheduleEngine';
import { DEMO_TIMETABLE } from './fixtures/sampleTimetable';
import { WeeklyTimetable, TimetableClass } from '../types/timetable';
import { AcademicCalendar, CalendarEntry } from '../types/calendar';
import { DateOverride } from '../types/override';

const cal = (entries: CalendarEntry[] = [], teachingPeriod?: AcademicCalendar['teachingPeriod']): AcademicCalendar => ({
  id: 'c',
  name: 'Cal',
  entries,
  ...(teachingPeriod ? { teachingPeriod } : {}),
});

const TERM = { start: '2026-07-08', end: '2026-11-13' };

const extra = (date: string): DateOverride => ({
  id: `x-${date}`,
  date,
  type: 'extra',
  overrideData: { courseCode: 'REV', courseName: 'Revision Session', startTime: '10:00', endTime: '11:00', room: 'C404' },
  createdAt: '2026-07-01T00:00:00Z',
});

describe('M2 — Teaching period', () => {
  it('T1: inside the teaching period the normal weekly timetable applies (boundaries inclusive)', () => {
    // 2026-07-08 is a Wednesday (first day), 2026-11-13 a Friday (last day)
    const first = getScheduleForDate('2026-07-08', DEMO_TIMETABLE, cal([], TERM), [], '07:00');
    const last = getScheduleForDate('2026-11-13', DEMO_TIMETABLE, cal([], TERM), [], '07:00');
    expect(first.isOutsideTeachingPeriod).toBe(false);
    expect(first.classes.length).toBe(7);
    expect(last.isOutsideTeachingPeriod).toBe(false);
    expect(last.classes.length).toBe(7);
  });

  it('T2: after the last teaching day the weekly timetable is not shown and the reason is given', () => {
    // 2026-11-16 is a Monday after the last instruction day
    const s = getScheduleForDate('2026-11-16', DEMO_TIMETABLE, cal([], TERM), [], '09:00');
    expect(s.isOutsideTeachingPeriod).toBe(true);
    expect(s.classes).toHaveLength(0);
    expect(s.hasClasses).toBe(false);
    expect(s.currentClass).toBeNull();
    expect(s.nextClass).toBeNull();
    expect(s.teachingPeriodNote).toBe('Classes ended on 2026-11-13');
  });

  it('T3: before the first teaching day the weekly timetable is not shown', () => {
    const s = getScheduleForDate('2026-07-06', DEMO_TIMETABLE, cal([], TERM), [], '09:00');
    expect(s.isOutsideTeachingPeriod).toBe(true);
    expect(s.classes).toHaveLength(0);
    expect(s.teachingPeriodNote).toBe('Classes start on 2026-07-08');
  });

  it('T4: a special timetable day outside the teaching period does not bring classes back', () => {
    const special: CalendarEntry = {
      id: 's', date: '2026-11-21', title: 'Monday Timetable for all', type: 'special_timetable', timetableSourceDay: 'Monday',
    };
    const s = getScheduleForDate('2026-11-21', DEMO_TIMETABLE, cal([special], TERM), [], '09:00');
    expect(s.classes).toHaveLength(0);
  });

  it('T5: extra classes the student added still show outside the teaching period', () => {
    const s = getScheduleForDate('2026-11-16', DEMO_TIMETABLE, cal([], TERM), [extra('2026-11-16')], '09:00');
    expect(s.isOutsideTeachingPeriod).toBe(true);
    expect(s.classes.map(c => c.courseName)).toEqual(['Revision Session']);
    expect(s.nextClass?.courseName).toBe('Revision Session');
  });

  it('T6: no teaching period set → unchanged behaviour (existing data keeps working)', () => {
    const s = getScheduleForDate('2026-11-16', DEMO_TIMETABLE, cal(), [], '09:00');
    expect(s.isOutsideTeachingPeriod).toBe(false);
    expect(s.classes.length).toBe(6);
    expect(s.teachingPeriodNote).toBeUndefined();
  });

  it('T7: holidays still win inside or outside the teaching period', () => {
    const h: CalendarEntry = { id: 'h', date: '2026-12-25', title: 'Christmas (Holiday)', type: 'holiday' };
    const s = getScheduleForDate('2026-12-25', DEMO_TIMETABLE, cal([h], TERM), [], '09:00');
    expect(s.isHoliday).toBe(true);
    expect(s.holidayTitle).toBe('Christmas (Holiday)');
  });
});

describe('M2 — Multi-day events', () => {
  it('R1: holiday, exam and other entries can span an inclusive date range', () => {
    for (const type of ['holiday', 'exam', 'other'] as const) {
      const e: CalendarEntry = { id: type, date: '2026-10-19', startDate: '2026-10-19', endDate: '2026-10-23', title: type, type };
      expect(calendarEntryAppliesToDate(e, '2026-10-18'), type).toBe(false);
      expect(calendarEntryAppliesToDate(e, '2026-10-19'), type).toBe(true);
      expect(calendarEntryAppliesToDate(e, '2026-10-21'), type).toBe(true);
      expect(calendarEntryAppliesToDate(e, '2026-10-23'), type).toBe(true);
      expect(calendarEntryAppliesToDate(e, '2026-10-24'), type).toBe(false);
    }
  });

  it('R2: special timetable and working day entries stay single-day even if a range is present', () => {
    for (const type of ['special_timetable', 'working_day'] as const) {
      const e: CalendarEntry = { id: type, date: '2026-10-01', startDate: '2026-10-01', endDate: '2026-10-05', title: type, type };
      expect(calendarEntryAppliesToDate(e, '2026-10-01'), type).toBe(true);
      expect(calendarEntryAppliesToDate(e, '2026-10-02'), type).toBe(false);
    }
  });

  it('R3: a multi-day holiday suppresses classes on every day of the range', () => {
    const dussehra: CalendarEntry = {
      id: 'd', date: '2026-10-19', startDate: '2026-10-19', endDate: '2026-10-21', title: 'Dussehra break', type: 'holiday',
    };
    for (const d of ['2026-10-19', '2026-10-20', '2026-10-21']) {
      const s = getScheduleForDate(d, DEMO_TIMETABLE, cal([dussehra]), [], '09:00');
      expect(s.isHoliday, d).toBe(true);
      expect(s.classes, d).toHaveLength(0);
    }
    expect(getScheduleForDate('2026-10-22', DEMO_TIMETABLE, cal([dussehra]), [], '09:00').isHoliday).toBe(false);
  });

  it('R4: exam days are flagged for display but do not hide classes', () => {
    const midsem: CalendarEntry = {
      id: 'm', date: '2026-09-02', startDate: '2026-09-02', endDate: '2026-09-04', title: 'Mid semester exams', type: 'exam',
    };
    const s = getScheduleForDate('2026-09-03', DEMO_TIMETABLE, cal([midsem]), [], '09:00');
    expect(s.examTitle).toBe('Mid semester exams');
    expect(s.classes.length).toBeGreaterThan(0);
    expect(getScheduleForDate('2026-09-07', DEMO_TIMETABLE, cal([midsem]), [], '09:00').examTitle).toBeUndefined();
  });
});

describe('M2 — Overlapping classes', () => {
  const mk = (id: string, start: string, end: string): TimetableClass => ({
    id, courseCode: id.toUpperCase(), courseName: id, faculty: '', dayOfWeek: 'Thursday', startTime: start, endTime: end, room: '', type: 'lecture',
  });
  const tt = (classes: TimetableClass[]): WeeklyTimetable => ({ id: 't', name: 't', academicTerm: '', classes });
  const THU = '2026-10-08';

  it('O1: no free period is reported while a longer class is still running', () => {
    // Lab 10:50-13:05 overlaps a lecture 11:50-12:40; next class 14:00.
    const s = getScheduleForDate(THU, tt([mk('lab', '10:50', '13:05'), mk('c', '11:50', '12:40'), mk('e', '14:00', '14:50')]), cal(), [], '08:00');
    expect(s.freePeriods).toEqual([
      { startTime: '13:05', endTime: '14:00', durationMinutes: 55, label: 'Lunch Break (55 mins)' },
    ]);
  });

  it('O2: every class happening now is reported, not only the first', () => {
    const s = getScheduleForDate(THU, tt([mk('lab', '10:50', '13:05'), mk('c', '11:50', '12:40')]), cal(), [], '12:00');
    expect(s.currentClasses.map(c => c.id)).toEqual(['lab', 'c']);
    expect(s.currentClass?.id).toBe('lab');
  });

  it('O3: free periods between non-overlapping classes are unchanged', () => {
    const s = getScheduleForDate(THU, tt([mk('a', '08:10', '09:00'), mk('b', '09:50', '10:40')]), cal(), [], '08:00');
    expect(s.freePeriods.map(f => `${f.startTime}-${f.endTime}`)).toEqual(['09:00-09:50']);
    expect(s.currentClasses).toEqual([]);
  });
});

describe('M2 — Teaching period does not report a special day it cannot apply', () => {
  it('T8: outside the teaching period a special timetable day is not flagged', () => {
    const special: CalendarEntry = {
      id: 's', date: '2026-11-21', title: 'Monday Timetable for all', type: 'special_timetable', timetableSourceDay: 'Monday',
    };
    const s = getScheduleForDate('2026-11-21', DEMO_TIMETABLE, cal([special], TERM), [], '09:00');
    expect(s.isSpecialTimetable).toBe(false);
  });
});

describe('M2 — Teaching period persistence', () => {
  it('P1: survives save → app relaunch (loadUserData) and backup export → import', async () => {
    const { mobileStorageService, EMPTY_PROFILE } = await import('../storage/mobileStorage');
    const data = {
      profile: EMPTY_PROFILE,
      timetable: { id: 'tt', name: 'T', academicTerm: '', classes: [] },
      calendar: { id: 'c', name: 'C', entries: [], teachingPeriod: TERM },
      overrides: [],
    };
    await mobileStorageService.saveUserData(data);
    const loaded = await mobileStorageService.loadUserData();
    expect(loaded.calendar.teachingPeriod).toEqual(TERM);

    const restored = mobileStorageService.validateAndParseBackup(mobileStorageService.exportBackup(loaded));
    expect(restored.success).toBe(true);
    expect(restored.data!.calendar.teachingPeriod).toEqual(TERM);
  });
});
