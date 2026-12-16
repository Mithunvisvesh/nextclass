import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { DayOfWeek, TimetableClass } from '../types/timetable';
import { parseTimetable } from '../services/pdf/timetableParser';
import {
  analyzeImportConflicts,
  classContentSignature,
  resolveImportBatch,
  countChangesTiedToClasses,
  resolveCalendarImportBatch,
  AppendableClass,
} from '../core/importConflicts';

const timetablePdfPath = path.resolve(process.cwd(), 'docs/reference/Timetable_Sem5_CSE_C.pdf');

type ClassSeed = {
  courseCode: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
} & Partial<AppendableClass>;

const mkClass = (seed: ClassSeed): AppendableClass => ({
  courseName: `${seed.courseCode} Name`,
  faculty: 'Dr. Faculty',
  room: 'C404',
  type: 'lecture',
  ...seed,
});

const withId = (c: AppendableClass, i: number, prefix: string): TimetableClass => ({
  ...c,
  id: `${prefix}-${i}`,
});

describe('Import Duplicate Prevention (append mode)', () => {
  it('R1: appending the real reference payload twice leaves one copy of each class', () => {
    const parsed = parseTimetable(fs.readFileSync(timetablePdfPath));
    expect(parsed.success).toBe(true);
    expect(parsed.classes.length).toBeGreaterThanOrEqual(30);

    // First import into an empty timetable: nothing may be dropped.
    const firstBatch = resolveImportBatch([], parsed.classes, 'append');
    expect(firstBatch.length).toBe(parsed.classes.length);

    // What storage would hold after the first import (ids assigned at save time).
    const stored: TimetableClass[] = firstBatch.map((c, i) => withId(c, i, 'imp1'));

    // Second import of the SAME payload: every class is an exact duplicate.
    const secondBatch = resolveImportBatch(stored, parsed.classes, 'append');
    expect(secondBatch).toHaveLength(0);

    const finalClasses = [...stored, ...secondBatch.map((c, i) => withId(c, i, 'imp2'))];
    expect(finalClasses.length).toBe(firstBatch.length);
    // No schedule slot (weekday + time + course code) exists twice.
    const signatures = finalClasses.map(c => classContentSignature(c));
    expect(new Set(signatures).size).toBe(finalClasses.length);
  });

  it('R2: drops duplicates inside a single incoming batch, keeping the first occurrence', () => {
    const a = mkClass({ courseCode: '23CSE301', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00' });
    const b = mkClass({ courseCode: '23CSE302', dayOfWeek: 'Monday', startTime: '09:00', endTime: '09:50' });
    const batch = [a, { ...a }, { ...a, room: 'C999' }, b];

    const report = analyzeImportConflicts([], batch);
    expect(report.duplicateIncomingIndices).toEqual([1, 2]);

    const result = resolveImportBatch([], batch, 'append');
    expect(result.length).toBe(2);
    expect(result[0].courseCode).toBe('23CSE301');
    expect(result[0].room).toBe('C404'); // first occurrence, not a later copy
    expect(result[1].courseCode).toBe('23CSE302');
  });

  it('R3: drops incoming classes that duplicate existing stored classes', () => {
    const existing = [mkClass({ courseCode: '23CSE301', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00' })]
      .map((c, i) => withId(c, i, 'stored'));
    const dup = mkClass({ courseCode: '23CSE301', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00' });
    const fresh = mkClass({ courseCode: '23CSE303', dayOfWeek: 'Tuesday', startTime: '14:00', endTime: '14:50' });

    const result = resolveImportBatch(existing, [dup, fresh], 'append');
    expect(result.length).toBe(1);
    expect(result[0].courseCode).toBe('23CSE303');

    const report = analyzeImportConflicts(existing, [dup, fresh]);
    expect(report.duplicateIncomingIndices).toEqual([0]);
  });

  it('R4: same course on different weekdays remains', () => {
    const mon = mkClass({ courseCode: '23CSE301', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00' });
    const tue = mkClass({ courseCode: '23CSE301', dayOfWeek: 'Tuesday', startTime: '08:10', endTime: '09:00' });
    const result = resolveImportBatch([], [mon, tue], 'append');
    expect(result.length).toBe(2);
  });

  it('R5: same course at different times on the same day remains (and is not an overlap)', () => {
    const p1 = mkClass({ courseCode: '23CSE302', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00' });
    const p2 = mkClass({ courseCode: '23CSE302', dayOfWeek: 'Monday', startTime: '09:00', endTime: '09:50' });
    const result = resolveImportBatch([], [p1, p2], 'append');
    expect(result.length).toBe(2);

    const existing = [mkClass({ courseCode: '23CSE302', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00' })]
      .map((c, i) => withId(c, i, 'stored'));
    const later = mkClass({ courseCode: '23CSE302', dayOfWeek: 'Monday', startTime: '11:00', endTime: '11:50' });
    const report = analyzeImportConflicts(existing, [later]);
    expect(report.overlappingPairs).toHaveLength(0);
  });

  it('R6: different elective alternatives in the same slot are kept and reported as overlap only', () => {
    // Two PE-1 candidates: same weekday + period, different course codes.
    const nndl = mkClass({ courseCode: '23CSE352', courseName: 'Neural Networks & Deep Learning', dayOfWeek: 'Monday', startTime: '09:50', endTime: '10:40', slot: 'PE I' });
    const nlp = mkClass({ courseCode: '23CSE472', courseName: 'Natural Language Processing', dayOfWeek: 'Monday', startTime: '09:50', endTime: '10:40', slot: 'PE I' });

    const result = resolveImportBatch([], [nndl, nlp], 'append');
    expect(result.length).toBe(2);

    const existing = [nndl].map((c, i) => withId(c, i, 'stored'));
    const report = analyzeImportConflicts(existing, [nlp]);
    expect(report.duplicateIncomingIndices).toEqual([]);
    expect(report.overlappingPairs).toHaveLength(1);
    expect(report.overlappingPairs[0].existingIndex).toBe(0);
    expect(report.overlappingPairs[0].incomingIndex).toBe(0);
  });

  it('R7: incomplete records are never discarded on weak evidence', () => {
    const existing = [mkClass({ courseCode: '23CSE301', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00' })]
      .map((c, i) => withId(c, i, 'stored'));

    // Missing course code: weekday+time alone is NOT enough to call it a duplicate.
    const noCode = mkClass({ courseCode: '', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00' });
    // Unparseable time: cannot establish schedule identity.
    const badTime = mkClass({ courseCode: '23CSE301', dayOfWeek: 'Monday', startTime: '9am', endTime: '09:00' });
    // Missing weekday.
    const noDay = mkClass({ courseCode: '23CSE301', dayOfWeek: undefined as unknown as DayOfWeek, startTime: '08:10', endTime: '09:00' });

    const result = resolveImportBatch(existing, [noCode, badTime, noDay], 'append');
    expect(result.length).toBe(3);

    // Two identical incomplete records inside one batch: both kept.
    const bothBlank = resolveImportBatch([], [noCode, { ...noCode }], 'append');
    expect(bothBlank.length).toBe(2);

    expect(classContentSignature(noCode)).toBeNull();
    expect(classContentSignature(badTime)).toBeNull();
  });

  it('R8: replace mode returns the batch untouched', () => {
    const a = mkClass({ courseCode: '23CSE301', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00' });
    const existing = [a, a].map((c, i) => withId(c, i, 'stored'));
    const incoming = [a, { ...a }, mkClass({ courseCode: '23CSE303', dayOfWeek: 'Friday', startTime: '15:40', endTime: '16:30' })];

    const result = resolveImportBatch(existing, incoming, 'replace');
    expect(result.length).toBe(incoming.length);
    expect(result[0]).toEqual(incoming[0]);
    expect(result[1]).toEqual(incoming[1]);
  });

  it('R9: signature matching is case-insensitive on course code and validates strict times', () => {
    const a = mkClass({ courseCode: '23CSE301', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00' });
    const lowercased = mkClass({ courseCode: ' 23cse301 ', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00' });
    const result = resolveImportBatch([], [a, lowercased], 'append');
    expect(result.length).toBe(1);

    // Non-zero-padded times are malformed data, not a normalizable match: keep both.
    const nonPadded = mkClass({ courseCode: '23CSE301', dayOfWeek: 'Monday', startTime: '8:10', endTime: '9:00' });
    expect(classContentSignature(nonPadded)).toBeNull();
    expect(resolveImportBatch([], [a, nonPadded], 'append').length).toBe(2);
  });
});

describe('Replace import: changes tied to existing classes', () => {
  it('R10: counts changes whose target or swap partner is an existing class', () => {
    const classes = [{ id: 'a' }, { id: 'b' }];
    const overrides = [
      { targetClassId: 'a' },                       // cancel / room / time on a
      { targetClassId: 'x', swapWithClassId: 'b' }, // swap partner b
      { targetClassId: 'gone' },                    // already orphaned
      {},                                           // source_day: no class ref
    ];
    expect(countChangesTiedToClasses(overrides, classes)).toBe(2);
    expect(countChangesTiedToClasses(overrides, [])).toBe(0);
  });
});

describe('Calendar import duplicate prevention (append mode)', () => {
  const holiday = { date: '2026-10-02', title: 'Gandhi Jayanti (Holiday)', type: 'holiday' as const };
  const special = { date: '2026-10-01', title: 'Monday Timetable for all', type: 'special_timetable' as const, timetableSourceDay: 'Monday' as const };

  it('C1: appending the same entries twice keeps one copy', () => {
    const stored = [holiday, special].map((e, i) => ({ ...e, id: `cal-${i}` }));
    expect(resolveCalendarImportBatch(stored, [holiday, special], 'append')).toHaveLength(0);
  });

  it('C2: drops duplicates within one batch; title match ignores case and spacing', () => {
    const shouty = { ...holiday, title: '  GANDHI   jayanti (holiday) ' };
    expect(resolveCalendarImportBatch([], [holiday, shouty], 'append')).toHaveLength(1);
  });

  it('C3: same date but different type, title, source day or range is kept', () => {
    const stored = [special].map((e, i) => ({ ...e, id: `cal-${i}` }));
    const otherDay = { ...special, timetableSourceDay: 'Friday' as const };
    const otherTitle = { ...special, title: 'Exam briefing', type: 'other' as const };
    expect(resolveCalendarImportBatch(stored, [otherDay, otherTitle], 'append')).toHaveLength(2);

    const vac = { date: '2026-12-10', startDate: '2026-12-10', endDate: '2027-01-03', title: 'Vacation', type: 'vacation' as const };
    const shorter = { ...vac, endDate: '2026-12-31' };
    expect(resolveCalendarImportBatch([], [vac, shorter], 'append')).toHaveLength(2);
  });

  it('C4: replace mode returns the batch untouched', () => {
    const stored = [holiday].map((e, i) => ({ ...e, id: `cal-${i}` }));
    expect(resolveCalendarImportBatch(stored, [holiday, { ...holiday }], 'replace')).toHaveLength(2);
  });
});
