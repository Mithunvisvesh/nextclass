import { describe, it, expect } from 'vitest';
import {
  parseCohortGroups,
  studentCohortFromProfile,
  entryAppliesToStudent,
  cohortMatch,
  calendarNamesGroups,
  StudentCohort,
} from '../core/cohort';
import { getScheduleForDate } from '../core/scheduleEngine';
import { DEMO_TIMETABLE } from './fixtures/sampleTimetable';
import { AcademicCalendar } from '../types/calendar';

const sem = (semester: number | null, level: 'UG' | 'PG' | null = null): StudentCohort => ({
  semester,
  level,
});
const applies = (title: string, s: StudentCohort) => entryAppliesToStudent({ title }, s);

describe('Reading groups from event titles', () => {
  it('reads UG/PG semester lists, each S<n> taking the level before it', () => {
    expect(parseCohortGroups('Last Instruction Day for UG-S3,S5, S7 and PG S3')).toEqual([
      { semester: 3, level: 'UG' },
      { semester: 5, level: 'UG' },
      { semester: 7, level: 'UG' },
      { semester: 3, level: 'PG' },
    ]);
    expect(parseCohortGroups('Commencement of End Semester Exam for UG-S1and PG S1')).toEqual([
      { semester: 1, level: 'UG' },
      { semester: 1, level: 'PG' },
    ]);
    expect(parseCohortGroups('Program Commencement for 2026 admission (PG S1)')).toEqual([
      { semester: 1, level: 'PG' },
    ]);
  });

  it('reads years, semester numbers and "higher semesters"', () => {
    const sems = (t: string) => parseCohortGroups(t)?.map(g => g.semester);
    expect(sems('Commencement of vacation for First Years')).toEqual([1, 2]);
    expect(sems('Industrial visit for 3rd year students')).toEqual([5, 6]);
    expect(sems('Seminar for III Year B.Tech')).toEqual([5, 6]);
    expect(sems('Results for Semester 5')).toEqual([5]);
    expect(sems('Lab exam for 5th semester')).toEqual([5]);
    expect(sems('Commencement of vacation for Higher Semesters')).toContain(3);
    expect(sems('Commencement of vacation for Higher Semesters')).not.toContain(1);
  });

  it('finds no group in events for everyone', () => {
    for (const t of [
      'Gandhi Jayanti (Holiday)',
      'Commencement of mid semester exam',
      'End Semester Exam',
      'Holiday in lieu of Diwali',
      'Academic year 2026–27 begins',
      'Workshop in room S1',
      'Odd Semester registration',
    ]) {
      expect(parseCohortGroups(t), t).toBeNull();
    }
  });
});

describe('Which events apply to a student', () => {
  it('keeps first-years events away from a 5th-semester student and the other way round', () => {
    expect(applies('Commencement of vacation for First Years', sem(5))).toBe(false);
    expect(applies('Commencement of vacation for First Years', sem(1))).toBe(true);
    expect(applies('Commencement of vacation for Higher Semesters', sem(5))).toBe(true);
    expect(applies('Commencement of vacation for Higher Semesters', sem(1))).toBe(false);
    expect(applies('Last Instruction Day for UG-S3,S5, S7 and PG S3', sem(5))).toBe(true);
    expect(applies('Last Instruction Day for UG-S1 and PG S1', sem(5))).toBe(false);
  });

  it('uses UG/PG only when both sides know it', () => {
    expect(applies('Program Commencement (PG S1)', sem(1))).toBe(true);
    expect(applies('Program Commencement (PG S1)', sem(1, 'UG'))).toBe(false);
    expect(applies('Program Commencement (PG S1)', sem(1, 'PG'))).toBe(true);
    expect(applies('Classes for UG-S3, S5 and PG S3', sem(3, 'PG'))).toBe(true);
    expect(applies('Classes for UG-S3, S5 and PG S3', sem(5, 'PG'))).toBe(false);
  });

  it('does not apply group events until the semester is set (found on a real phone)', () => {
    expect(applies('Commencement of vacation for First Years', sem(null))).toBe(false);
    expect(entryAppliesToStudent({ title: 'Vacation for First Years' }, null)).toBe(false);
    expect(cohortMatch({ title: 'Vacation for First Years' }, sem(null))).toBe('unknown');
    // Events for everyone still apply.
    expect(applies('Christmas (Holiday)', sem(null))).toBe(true);
    expect(cohortMatch({ title: 'Christmas (Holiday)' }, null)).toBe('everyone');
  });

  it('names the match for the screens', () => {
    expect(cohortMatch({ title: 'Vacation for First Years' }, sem(1))).toBe('yours');
    expect(cohortMatch({ title: 'Vacation for First Years' }, sem(5))).toBe('others');
    expect(calendarNamesGroups([{ title: 'Holiday' }])).toBe(false);
    expect(calendarNamesGroups([{ title: 'Holiday' }, { title: 'Exam for UG-S1' }])).toBe(true);
  });

  it('reads the student from their profile', () => {
    expect(studentCohortFromProfile({ semester: 'Semester 5' })).toEqual(sem(5));
    expect(studentCohortFromProfile({ semester: '3' })).toEqual(sem(3));
    expect(studentCohortFromProfile({ semester: '' })).toEqual(sem(null));
    expect(studentCohortFromProfile(null)).toEqual(sem(null));
    expect(studentCohortFromProfile({ semester: 'Semester 1', course: 'M.Tech CSE' })).toEqual(sem(1, 'PG'));
    expect(studentCohortFromProfile({ semester: 'Semester 5', course: 'B.Tech' })).toEqual(sem(5, 'UG'));
    expect(
      studentCohortFromProfile({ semester: 'Semester 5', course: 'Computer Science', department: 'Computer Science & Engineering' })
    ).toEqual(sem(5));
  });
});

describe('Schedule with events for other groups', () => {
  const calendar: AcademicCalendar = {
    id: 'c',
    name: 'Test',
    entries: [
      { id: 'v1', date: '2026-12-17', title: 'Commencement of vacation for First Years', type: 'vacation' },
      { id: 'e1', date: '2026-12-18', title: 'End Semester Exam for UG-S1 and PG S1', type: 'exam' },
      { id: 'h1', date: '2026-12-25', title: 'Christmas (Holiday)', type: 'holiday' },
    ],
  };
  // 2026-12-17 is a Thursday, 2026-12-18 a Friday.
  const run = (date: string, s?: StudentCohort) =>
    getScheduleForDate(date, DEMO_TIMETABLE, calendar, [], '08:00', s);

  it('a 5th-semester student keeps classes on the first-years vacation day', () => {
    const day = run('2026-12-17', sem(5));
    expect(day.isVacation).toBe(false);
    expect(day.classes.length).toBeGreaterThan(0);
  });

  it('a first-year student gets the vacation', () => {
    const day = run('2026-12-17', sem(1));
    expect(day.isVacation).toBe(true);
    expect(day.classes).toHaveLength(0);
  });

  it('an exam for other groups is not shown to the student', () => {
    expect(run('2026-12-18', sem(5)).examTitle).toBeUndefined();
    expect(run('2026-12-18', sem(1)).examTitle).toBe('End Semester Exam for UG-S1 and PG S1');
  });

  it('with no semester set, keeps classes on a group-only vacation; holidays for everyone still apply', () => {
    expect(run('2026-12-25', sem(5)).isHoliday).toBe(true);
    expect(run('2026-12-25').isHoliday).toBe(true);
    const day = run('2026-12-17', sem(null));
    expect(day.isVacation).toBe(false);
    expect(day.classes.length).toBeGreaterThan(0);
  });
});
