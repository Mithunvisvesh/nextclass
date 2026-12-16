import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { parseAcademicCalendar, NO_CALENDAR_ROWS_MESSAGE, suggestTeachingPeriod } from '../services/pdf/calendarParser';

/**
 * GOLDEN TEST — docs/reference/Academic_Calendar_2026_27_Odd.pdf.
 *
 * Every date below was checked by eye against the rendered PDF pages
 * (July–December 2026). Only entries that change what the app does or flags
 * are pinned here (holiday, special timetable, working day, exam, vacation);
 * informational "other" rows (committee meetings, marks entry, ...) are checked
 * for shape (C11-C13: no counter columns, wrapped and merged cells kept whole).
 *
 * The previous text-order parser passed every count-based test while putting
 * events on the wrong dates (30 Sep and 30 Nov as holidays, 1 Oct special day
 * missing, 12 Nov moved to 29 Nov, Christmas missing, ...).
 */
const calendarPdfPath = path.resolve(process.cwd(), 'docs/reference/Academic_Calendar_2026_27_Odd.pdf');

const HOLIDAYS = [
  '2026-07-05', '2026-07-11', '2026-07-12', '2026-07-19', '2026-07-25', '2026-07-26', '2026-07-29',
  '2026-08-02', '2026-08-08', '2026-08-09', '2026-08-15', '2026-08-16', '2026-08-21', '2026-08-22',
  '2026-08-23', '2026-08-30',
  '2026-09-04', '2026-09-06', '2026-09-12', '2026-09-13', '2026-09-14', '2026-09-20', '2026-09-26',
  '2026-09-27',
  '2026-10-02', '2026-10-04', '2026-10-10', '2026-10-11', '2026-10-18', '2026-10-20', '2026-10-21',
  '2026-10-24', '2026-10-25', '2026-10-26',
  '2026-11-01', '2026-11-08', '2026-11-09', '2026-11-10', '2026-11-14', '2026-11-15', '2026-11-22',
  '2026-11-28', '2026-11-29',
  '2026-12-06', '2026-12-12', '2026-12-13', '2026-12-20', '2026-12-25', '2026-12-26', '2026-12-27',
];

const SPECIAL_DAYS = [
  '2026-10-01 Monday',
  '2026-10-31 Friday',
  '2026-11-07 Monday',
  '2026-11-12 Tuesday',
];

const WORKING_DAYS = ['2026-07-08', '2026-11-13', '2026-11-20'];

const EXAMS = ['2026-09-02', '2026-09-21', '2026-10-05', '2026-10-12', '2026-11-18', '2026-11-24'];

const VACATIONS = ['2026-12-10', '2026-12-17'];

describe('Golden: reference academic calendar PDF', () => {
  const res = parseAcademicCalendar(fs.readFileSync(calendarPdfPath));
  const datesOf = (type: string) =>
    res.entries.filter(e => e.type === type).map(e => e.date).sort();
  const byDate = (date: string) => res.entries.filter(e => e.date === date);

  it('C1: holidays are exactly the 50 printed holidays', () => {
    expect(res.success).toBe(true);
    expect(datesOf('holiday')).toEqual(HOLIDAYS);
  });

  it('C2: special timetable days are on the printed dates with the printed source weekday', () => {
    const actual = res.entries
      .filter(e => e.type === 'special_timetable')
      .map(e => `${e.date} ${e.timetableSourceDay}`)
      .sort();
    expect(actual).toEqual(SPECIAL_DAYS);
  });

  it('C3: working days, exams and vacations are on the printed dates', () => {
    expect(datesOf('working_day')).toEqual(WORKING_DAYS);
    expect(datesOf('exam')).toEqual(EXAMS);
    expect(datesOf('vacation')).toEqual(VACATIONS);
  });

  it('C4: named holidays carry their printed names', () => {
    const title = (d: string) => byDate(d).map(e => e.title).join(' | ');
    expect(title('2026-07-29')).toContain('Guru Poornima');
    expect(title('2026-08-15')).toContain('Independence day');
    expect(title('2026-09-14')).toContain('Ganesh Chaturthi');
    expect(title('2026-10-02')).toContain('Gandhi Jayanti');
    expect(title('2026-11-09')).toContain('Deepavali Amavasya');
    expect(title('2026-11-10')).toContain('Balipadyami');
    expect(title('2026-12-25')).toContain('Christmas');
  });

  it('C5: two cells printed side by side on one date stay separate, in order', () => {
    const t = byDate('2026-07-10').map(e => e.title).join(' | ');
    expect(t).toContain('Class Creation in Shikshak for UG-S3, S5, S7 and PG S3');
    expect(t).toContain('Submission of Arrear report by the advisors to the Department Heads');
  });

  it('C6: "1st Sat"-style column labels never leak into titles', () => {
    expect(byDate('2026-10-31').find(e => e.type === 'special_timetable')?.title).toBe('Friday Timetable for all');
    for (const e of res.entries) {
      expect(e.title, e.date).not.toMatch(/\s\d$/);
      expect(e.title, e.date).not.toMatch(/\b\d\s*(st|nd|rd|th)\s+Sat\b/);
    }
  });

  it('C7: "Commencement of vacation" runs until the day before the next term, from the printed note', () => {
    // Dec page: "Note: Commencement of AY 2026-27 Even : 4th Jan 2027".
    // The first build kept these as one-day rows, so a 5th-semester student
    // saw classes from 11 Dec on (found on a real phone).
    const vac = res.entries
      .filter(e => e.type === 'vacation')
      .map(e => `${e.startDate}..${e.endDate}`);
    expect(vac).toEqual(['2026-12-10..2027-01-03', '2026-12-17..2027-01-03']);
  });

  it('C8: every entry is a real date inside the printed semester', () => {
    for (const e of res.entries) {
      expect(e.date >= '2026-07-01' && e.date <= '2026-12-31', e.date).toBe(true);
    }
  });

  it('C11: instruction-day counters, "H" markers and column headings never become events', () => {
    // July, August and November used to produce ~70 entries like "36 31", "H"
    // and "&PG-S3" from the counter columns left of the event column.
    for (const e of res.entries) {
      expect(e.title, e.date).toMatch(/[A-Za-z]{3,}/);
      expect(e.title, e.date).not.toMatch(/\b\d{1,3} \d{1,3}\b/);
      expect(e.title, e.date).not.toMatch(/&PG-S3|S3,S5,S7$/);
    }
    expect(byDate('2026-08-28')).toEqual([]);
    expect(byDate('2026-11-02')).toEqual([]);
  });

  it('C12: an event wrapped over several lines stays one event, on its own date', () => {
    const titles = (d: string) => byDate(d).map(e => e.title);
    expect(titles('2026-07-22')).toEqual([
      'Deadline for change of Electives and completion of Re-registration, Runtime-redo and Contact course for all',
    ]);
    expect(titles('2026-08-26')).toEqual([
      'Identifying Slow Learners and Discussion on Remedial Measures on Performance Improvement in Class/Course Committee Meetings First Year UG and PG',
    ]);
    expect(titles('2026-11-11')).toEqual([
      'Pre-registration and Finalisation of attendance shortage, faculty feedback and course end survey for UG-S3,S5, S7 and PG S3',
    ]);
    expect(byDate('2026-11-18').find(e => e.type === 'exam')?.title).toBe(
      'Commencement of End Semester Exam for UG-S3,S5, S7 and PG S3'
    );
  });

  it('C13: a cell merged across several date rows is one informational event over those dates', () => {
    const meeting = byDate('2026-08-11');
    expect(meeting).toHaveLength(1);
    expect(meeting[0]).toMatchObject({
      type: 'other',
      startDate: '2026-08-11',
      endDate: '2026-08-13',
      title:
        'Identifying Slow Learners and Discussion on Remedial Measures on Performance Improvement in Class/Course Committee Meetings of UG- S3, S5, S7 and PG S3',
    });
    expect(byDate('2026-08-12')).toEqual([]);
    expect(byDate('2026-08-13')).toEqual([]);
  });

  it('C14: only informational events and printed vacation ranges span several dates', () => {
    for (const e of res.entries) {
      if (e.type === 'other' || e.type === 'vacation') continue;
      expect(e.endDate, `${e.date} ${e.title}`).toBeUndefined();
    }
  });
});

describe('Calendar import rejects documents without date rows', () => {
  it('C9: the timetable PDF imported as a calendar is rejected with a clear reason, not guessed at', () => {
    const timetablePdf = path.resolve(process.cwd(), 'docs/reference/Timetable_Sem5_CSE_C.pdf');
    const res = parseAcademicCalendar(fs.readFileSync(timetablePdf));
    expect(res.success).toBe(false);
    expect(res.entries).toHaveLength(0);
    expect(res.error).toBe(NO_CALENDAR_ROWS_MESSAGE);
  });
});

describe('Teaching period suggestions from the reference calendar', () => {
  it('C10: offers each group\'s printed first day and both cohort-specific last instruction days', () => {
    const res = parseAcademicCalendar(fs.readFileSync(calendarPdfPath));
    const s = suggestTeachingPeriod(res.entries);
    // Higher semesters' classes, then the 2026 admission's programme start
    // for PG-S1 and UG-S1.
    expect(s.startCandidates.map(c => c.date)).toEqual(['2026-07-08', '2026-07-13', '2026-07-15']);
    expect(s.endCandidates.map(c => c.date)).toEqual(['2026-11-13', '2026-11-20']);
    expect(s.endCandidates[0].title).toContain('UG-S3');
    expect(s.endCandidates[1].title).toContain('UG-S1');
  });
});
