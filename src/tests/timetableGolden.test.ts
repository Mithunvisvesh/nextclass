import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { parseTimetable } from '../services/pdf/timetableParser';

/**
 * GOLDEN TEST — full expected output for docs/reference/Timetable_Sem5_CSE_C.pdf.
 *
 * Ground truth was transcribed cell by cell from the rendered PDF grid:
 *   Periods: 8:10-9:00 | 9:00-9:50 | 9:50-10:40 | TEA | 11:00-11:50 | 11:50-12:40 | LUNCH | 2:00-2:50 | 2:50-3:40 | 3:40-4:20 (AS, empty)
 *   Lab slots: 8:10-10:25 | 10:50-1:05 | 1:25-3:40
 *   Monday:    A, PE I, B | PE II, C | D LAB (1:25-3:40)
 *   Tuesday:   B LAB (8:10-10:25) | A LAB (10:50-1:05) | C, D
 *   Wednesday: B, C, PE II | PE I, CIR | CIR, CIR
 *   Thursday:  PE I, A, D | C, EVS | Evaluation, B
 *   Friday:    PE II, COUNSELLING, EVALUATION | CIR, A | B, D
 *
 * Every class the parser emits must appear here and vice versa: count checks
 * alone let a shifted grid pass for months.
 */
const timetablePdfPath = path.resolve(process.cwd(), 'docs/reference/Timetable_Sem5_CSE_C.pdf');

const EXPECTED: string[] = [
  'Monday 08:10-09:00 A 23CSE301 lecture',
  'Monday 09:00-09:50 PE I PE I lecture',
  'Monday 09:50-10:40 B 23CSE302 lecture',
  'Monday 11:00-11:50 PE II PE II lecture',
  'Monday 11:50-12:40 C 23CSE303 lecture',
  'Monday 13:25-15:40 D LAB 23CSE304 lab',

  'Tuesday 08:10-10:25 B LAB 23CSE302 lab',
  'Tuesday 10:50-13:05 A LAB 23CSE301 lab',
  'Tuesday 14:00-14:50 C 23CSE303 lecture',
  'Tuesday 14:50-15:40 D 23CSE304 lecture',

  'Wednesday 08:10-09:00 B 23CSE302 lecture',
  'Wednesday 09:00-09:50 C 23CSE303 lecture',
  'Wednesday 09:50-10:40 PE II PE II lecture',
  'Wednesday 11:00-11:50 PE I PE I lecture',
  'Wednesday 11:50-12:40 CIR 23LSE301 activity',
  'Wednesday 14:00-14:50 CIR 23LSE301 activity',
  'Wednesday 14:50-15:40 CIR 23LSE301 activity',

  'Thursday 08:10-09:00 PE I PE I lecture',
  'Thursday 09:00-09:50 A 23CSE301 lecture',
  'Thursday 09:50-10:40 D 23CSE304 lecture',
  'Thursday 11:00-11:50 C 23CSE303 lecture',
  'Thursday 11:50-12:40 EVS 23ENV300 lecture',
  'Thursday 14:00-14:50 EVALUATION EVALUATION other',
  'Thursday 14:50-15:40 B 23CSE302 lecture',

  'Friday 08:10-09:00 PE II PE II lecture',
  'Friday 09:00-09:50 COUNSELLING COUNSELLING counselling',
  'Friday 09:50-10:40 EVALUATION EVALUATION other',
  'Friday 11:00-11:50 CIR 23LSE301 activity',
  'Friday 11:50-12:40 A 23CSE301 lecture',
  'Friday 14:00-14:50 B 23CSE302 lecture',
  'Friday 14:50-15:40 D 23CSE304 lecture',
];

describe('Golden: reference timetable PDF imports exactly as printed', () => {
  const res = parseTimetable(fs.readFileSync(timetablePdfPath));
  const actual = res.classes
    .map(c => `${c.dayOfWeek} ${c.startTime}-${c.endTime} ${c.slot} ${c.courseCode} ${c.type}`)
    .sort();

  it('G1: produces exactly the 31 printed classes, no more, no fewer', () => {
    expect(res.success).toBe(true);
    expect(actual).toEqual([...EXPECTED].sort());
  });

  it('G2: no class runs past the printed end of day (16:20)', () => {
    for (const c of res.classes) {
      expect(c.endTime <= '16:20', `${c.dayOfWeek} ${c.startTime}-${c.endTime}`).toBe(true);
    }
  });

  it('G3: course names match the subject table', () => {
    const name = (code: string) =>
      res.classes.find(c => c.courseCode === code && c.type !== 'lab')?.courseName;
    expect(name('23CSE301')).toBe('Machine Learning');
    expect(name('23CSE302')).toBe('Computer Networks');
    expect(name('23CSE303')).toBe('Theory of Computation');
    expect(name('23CSE304')).toBe('Embedded Systems');
    expect(name('23LSE301')).toBe('Life Skills for Engineers III');
    expect(name('23ENV300')).toBe('Environmental Science');

    const labNames = res.classes.filter(c => c.type === 'lab').map(c => c.courseName).sort();
    expect(labNames).toEqual(['Computer Networks Lab', 'Embedded Systems Lab', 'Machine Learning Lab']);
  });

  it('G4: elective slots are placeholders listing the printed options, with a warning — never a guessed course', () => {
    const pe1 = res.classes.filter(c => c.slot === 'PE I');
    const pe2 = res.classes.filter(c => c.slot === 'PE II');
    expect(pe1).toHaveLength(3);
    expect(pe2).toHaveLength(3);
    for (const c of pe1) {
      expect(c.courseName).toBe('Professional Elective I');
      expect(c.notes).toContain('23CSE471 Natural Language Processing');
      expect(c.notes).toContain('23CSE472 Artificial Intelligence and Robotics');
      expect(c.notes).toContain('23CSE473 Neural Networks & Deep Learning');
    }
    for (const c of pe2) {
      expect(c.courseName).toBe('Professional Elective II');
      expect(c.notes).toContain('23CSE352 Big Data Analytics');
      expect(c.notes).toContain('23CSE351 Foundations of Data Science');
      expect(c.notes).toContain('23CSE353 Data Visualization');
    }
    expect(res.warnings.some(w => /elective/i.test(w))).toBe(true);
  });
});
