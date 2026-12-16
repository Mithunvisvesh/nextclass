import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { parseTimetable } from '../services/pdf/timetableParser';
import { findElectiveSlots, applyElectiveChoice } from '../core/electives';
import { validateTimetable } from '../core/validator';
import { TimetableClass } from '../types/timetable';

const pdf = fs.readFileSync(path.resolve(process.cwd(), 'docs/reference/Timetable_Sem5_CSE_C.pdf'));
const importedClasses = (): TimetableClass[] =>
  parseTimetable(pdf).classes.map((c, i) => ({ ...c, id: `c${i}` }));

describe('Electives: imported options', () => {
  it('E1: each elective slot carries the three printed options as structured data', () => {
    const classes = importedClasses();
    const pe1 = classes.filter(c => c.slot === 'PE I');
    const pe2 = classes.filter(c => c.slot === 'PE II');
    expect(pe1.length).toBe(3);
    expect(pe2.length).toBe(3);
    for (const c of pe1) {
      expect(c.electiveOptions?.map(o => o.courseCode)).toEqual(['23CSE471', '23CSE472', '23CSE473']);
    }
    for (const c of pe2) {
      expect(c.electiveOptions?.map(o => o.courseCode)).toEqual(['23CSE352', '23CSE351', '23CSE353']);
    }
    const nlp = pe1[0].electiveOptions!.find(o => o.courseCode === '23CSE471')!;
    expect(nlp).toMatchObject({
      courseName: 'Natural Language Processing',
      faculty: 'Dr. Nandu C. Nair',
      room: 'C405',
      roomByDay: { Monday: 'D205' },
    });
  });

  it('E2: findElectiveSlots lists both slots, unchosen, with their classes', () => {
    const slots = findElectiveSlots(importedClasses());
    expect(slots.map(s => s.slot)).toEqual(['PE I', 'PE II']);
    for (const s of slots) {
      expect(s.chosenCode).toBeUndefined();
      expect(s.classIds).toHaveLength(3);
      expect(s.options).toHaveLength(3);
    }
  });
});

describe('Electives: choosing', () => {
  it('E3: choosing NLP fills every PE I class, using the Monday room on Monday', () => {
    const before = importedClasses();
    const after = applyElectiveChoice(before, 'PE I', '23CSE471');
    const pe1 = after.filter(c => c.slot === 'PE I');
    for (const c of pe1) {
      expect(c.courseCode).toBe('23CSE471');
      expect(c.courseName).toBe('Natural Language Processing');
      expect(c.faculty).toBe('Dr. Nandu C. Nair');
      expect(c.room).toBe(c.dayOfWeek === 'Monday' ? 'D205' : 'C405');
      expect(c.notes).toBeUndefined();
    }
    // ids, days and times are unchanged; other classes untouched
    const strip = (c: TimetableClass) => `${c.id} ${c.dayOfWeek} ${c.startTime}-${c.endTime} ${c.slot}`;
    expect(after.map(strip)).toEqual(before.map(strip));
    expect(after.filter(c => c.slot !== 'PE I')).toEqual(before.filter(c => c.slot !== 'PE I'));
    expect(findElectiveSlots(after).find(s => s.slot === 'PE I')!.chosenCode).toBe('23CSE471');
  });

  it('E4: the choice can be changed later', () => {
    const once = applyElectiveChoice(importedClasses(), 'PE II', '23CSE352');
    const twice = applyElectiveChoice(once, 'PE II', '23CSE353');
    for (const c of twice.filter(c => c.slot === 'PE II')) {
      expect(c.courseCode).toBe('23CSE353');
      expect(c.courseName).toBe('Data Visualization');
      expect(c.faculty).toBe('Ms. Pooja Gowda');
      expect(c.room).toBe('TBD'); // the PDF prints no room for this option
    }
  });

  it('E5: an unknown slot or course code changes nothing', () => {
    const before = importedClasses();
    expect(applyElectiveChoice(before, 'PE I', '99XXX999')).toEqual(before);
    expect(applyElectiveChoice(before, 'PE IX', '23CSE471')).toEqual(before);
  });
});

describe('Electives: storage', () => {
  it('E6: elective options survive validation (app launch / backup) and bad ones are dropped', () => {
    const classes = applyElectiveChoice(importedClasses(), 'PE I', '23CSE472');
    const v = validateTimetable({ classes });
    expect(v.isValid).toBe(true);
    expect(v.data!.classes).toEqual(classes);

    const bad = { ...classes[1], electiveOptions: [{ courseCode: 5 }, 'x', { courseCode: 'A1', courseName: 'Ok' }] };
    const v2 = validateTimetable({ classes: [bad] });
    expect(v2.data!.classes[0].electiveOptions).toEqual([{ courseCode: 'A1', courseName: 'Ok', faculty: '', room: 'TBD' }]);
  });
});
