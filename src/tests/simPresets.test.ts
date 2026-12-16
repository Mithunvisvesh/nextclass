import { describe, it, expect } from 'vitest';
import { buildSimulatorPresets } from '../core/simPresets';
import { getScheduleForDate } from '../core/scheduleEngine';
import { WeeklyTimetable, TimetableClass } from '../types/timetable';
import { AcademicCalendar } from '../types/calendar';
import { academicYearOptions } from '../mobile/profileOptions';

const cls = (id: string, day: TimetableClass['dayOfWeek'], start: string, end: string, name: string, type: TimetableClass['type'] = 'lecture'): TimetableClass => ({
  id, courseCode: id, courseName: name, faculty: '', dayOfWeek: day, startTime: start, endTime: end, room: '', type,
});

const timetable: WeeklyTimetable = {
  id: 't', name: 'T', academicTerm: '',
  classes: [
    cls('a', 'Thursday', '09:00', '09:50', 'Maths'),
    cls('b', 'Thursday', '09:50', '10:40', 'Physics'),
    cls('c', 'Thursday', '11:00', '11:50', 'Chemistry'),
    cls('d', 'Friday', '13:30', '16:00', 'Circuits', 'lab'),
  ],
};
const calendar: AcademicCalendar = {
  id: 'c', name: 'C',
  entries: [{ id: 'h', date: '2026-12-17', title: 'Holiday', type: 'holiday' }],
};
const getSchedule = (cal: AcademicCalendar) => (d: string) => getScheduleForDate(d, timetable, cal, [], '08:00');

describe('Simulator presets from the student timetable', () => {
  it('points at real classes on the next day with classes', () => {
    // 2026-12-16 is a Wednesday (no classes); Thursday the 17th has three.
    const p = buildSimulatorPresets('2026-12-16', getSchedule({ ...calendar, entries: [] }));
    expect(p.map(x => [x.date, x.time])).toEqual([
      ['2026-12-17', '08:50'], // before Maths
      ['2026-12-18', '13:45'], // during the Friday lab
      ['2026-12-17', '10:45'], // in the 10:40–11:00 break
      ['2026-12-17', '12:05'], // after classes
    ]);
    expect(p[0].label).toContain('before Maths');
    expect(p[1].label).toContain('during Circuits');
    expect(p[3].label).toContain('after classes');
  });

  it('skips holidays', () => {
    const p = buildSimulatorPresets('2026-12-16', getSchedule(calendar));
    expect(p[0].date).toBe('2026-12-18');
    expect(p[0].label).toContain('before Circuits');
  });

  it('gives no presets without a timetable', () => {
    const empty = (d: string) => getScheduleForDate(d, { ...timetable, classes: [] }, calendar, [], '08:00');
    expect(buildSimulatorPresets('2026-12-16', empty)).toEqual([]);
  });
});

describe('Academic year choices', () => {
  it('follow the current date instead of a fixed list', () => {
    expect(academicYearOptions(new Date(2026, 11, 16)).map(o => o.value)).toEqual(['2025–26', '2026–27', '2026–27 Even', '2027–28']);
    expect(academicYearOptions(new Date(2027, 2, 1)).map(o => o.value)).toEqual(['2025–26', '2026–27', '2026–27 Even', '2027–28']);
    expect(academicYearOptions(new Date(2027, 6, 1)).map(o => o.value)).toEqual(['2026–27', '2027–28', '2027–28 Even', '2028–29']);
  });
});
