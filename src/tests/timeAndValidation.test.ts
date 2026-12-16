import { describe, it, expect } from 'vitest';
import {
  isValidTimeString,
  isValidIsoDateString,
  parseTimeToMinutes,
  resolveEffectiveNow,
} from '../core/timeUtils';
import {
  validateClassForm,
  validateOverrideTimes,
  validateSwapSelection,
  validateVacationRange,
  validateSimulationInput,
} from '../core/formValidation';
import {
  validateTimetable,
  validateCalendar,
  validateOverrides,
} from '../core/validator';

describe('Strict HH:mm time validation', () => {
  it('accepts every valid 24-hour time from 00:00 to 23:59', () => {
    for (const t of ['00:00', '07:05', '08:10', '11:59', '12:00', '13:30', '20:00', '23:59']) {
      expect(isValidTimeString(t), t).toBe(true);
    }
  });

  it('rejects malformed times instead of coercing them', () => {
    for (const t of [
      '9am', '9:0', '9:00', '810', '24:00', '25:30', '12:60', '12:61',
      '08:1O', '08:10:00', '08:10pm', 'abc', '', '-1:30', '08.10',
    ]) {
      expect(isValidTimeString(t), `"${t}"`).toBe(false);
    }
  });

  it('parses valid times to minutes since midnight', () => {
    expect(parseTimeToMinutes('00:00')).toBe(0);
    expect(parseTimeToMinutes('08:10')).toBe(490);
    expect(parseTimeToMinutes('23:59')).toBe(1439);
  });

  it('returns NaN (never midnight) for garbage times', () => {
    for (const t of ['9am', 'abc', '', '12:60', '25:00']) {
      expect(Number.isNaN(parseTimeToMinutes(t)), `"${t}"`).toBe(true);
    }
  });

  it('validates real ISO calendar dates and rejects impossible ones', () => {
    expect(isValidIsoDateString('2026-09-17')).toBe(true);
    expect(isValidIsoDateString('2024-02-29')).toBe(true); // leap year
    expect(isValidIsoDateString('2026-02-30')).toBe(false);
    expect(isValidIsoDateString('2026-13-01')).toBe(false);
    expect(isValidIsoDateString('2026-9-4')).toBe(false);
    expect(isValidIsoDateString('17-09-2026')).toBe(false);
    expect(isValidIsoDateString('')).toBe(false);
  });
});

describe('Mobile form validation gates', () => {
  it('class form rejects invalid start/end times with inline errors', () => {
    const errors = validateClassForm({
      courseName: 'OS', courseCode: 'CS501', room: 'C402',
      startTime: '9am', endTime: '09:00',
    });
    expect(errors.startTime).toBeDefined();
  });

  it('class form rejects end time equal to or before start time', () => {
    expect(
      validateClassForm({ courseName: 'OS', courseCode: 'CS501', room: 'C402', startTime: '09:00', endTime: '09:00' }).endTime
    ).toBeDefined();
    expect(
      validateClassForm({ courseName: 'OS', courseCode: 'CS501', room: 'C402', startTime: '10:00', endTime: '09:00' }).endTime
    ).toBeDefined();
  });

  it('class form accepts a valid ordered pair and reports no errors', () => {
    const errors = validateClassForm({
      courseName: 'OS', courseCode: 'CS501', room: 'C402',
      startTime: '08:10', endTime: '09:00',
    });
    expect(Object.keys(errors)).toHaveLength(0);
  });

  it('override times (time_change / extra) reject malformed and unordered pairs', () => {
    expect(Object.keys(validateOverrideTimes('25:00', '26:00'))).toHaveLength(2);
    expect(validateOverrideTimes('14:00', '13:00').endTime).toBeDefined();
    expect(Object.keys(validateOverrideTimes('14:00', '15:40'))).toHaveLength(0);
  });

  it('swap selection requires two distinct classes', () => {
    expect(validateSwapSelection('', '').targetClassId).toBeDefined();
    expect(validateSwapSelection('a', '').swapWithClassId).toBeDefined();
    expect(validateSwapSelection('a', 'a').swapWithClassId).toBeDefined();
    expect(Object.keys(validateSwapSelection('a', 'b'))).toHaveLength(0);
  });

  it('vacation range accepts optional end date only when on/after the start', () => {
    expect(Object.keys(validateVacationRange('2026-12-24', ''))).toHaveLength(0);
    expect(Object.keys(validateVacationRange('2026-12-24', '2027-01-01'))).toHaveLength(0);
    expect(validateVacationRange('2026-12-24', '2026-12-23').endDate).toBeDefined();
    expect(validateVacationRange('24-12-2026', '').date).toBeDefined();
  });

  it('simulator inputs reject invalid date and time', () => {
    expect(validateSimulationInput('2026-09-17', '08:15').simDate).toBeUndefined();
    expect(validateSimulationInput('garbage', '08:15').simDate).toBeDefined();
    expect(validateSimulationInput('2026-09-17', '8:15').simTime).toBeDefined();
    expect(Object.keys(validateSimulationInput('2026-09-17', '08:15'))).toHaveLength(0);
  });
});

describe('Stored / imported data validation (validator.ts)', () => {
  const baseTimetable = {
    id: 't1', name: 'T', academicTerm: 'S5',
    classes: [
      { id: 'ok-1', courseCode: 'CS501', courseName: 'Good', dayOfWeek: 'Monday', startTime: '08:10', endTime: '09:00', room: 'C402' },
    ],
  };

  it('drops a class with a malformed time but salvages the valid subset', () => {
    const withBad = {
      ...baseTimetable,
      classes: [
        ...baseTimetable.classes,
        { id: 'bad-1', courseCode: 'CS502', courseName: 'Bad', dayOfWeek: 'Tuesday', startTime: '9am', endTime: '10:00', room: 'C402' },
      ],
    };
    const v = validateTimetable(withBad);
    expect(v.isValid).toBe(false);
    expect(v.errors[0]).toContain('Invalid startTime');
    // Salvage contract relied on by mobileStorage.loadUserData:
    // valid records survive even when the overall payload is invalid.
    expect(v.data?.classes.map(c => c.id)).toEqual(['ok-1']);
  });

  it('rejects a class whose end time is not after its start time', () => {
    const v = validateTimetable({
      ...baseTimetable,
      classes: [
        { id: 'bad-order', courseCode: 'CS502', courseName: 'Bad', dayOfWeek: 'Monday', startTime: '10:00', endTime: '10:00', room: 'C402' },
      ],
    });
    expect(v.isValid).toBe(false);
    expect(v.errors[0]).toContain('endTime must be later');
  });

  it('rejects overrides with malformed overrideData times or an unsafe swap', () => {
    const badTime = validateOverrides([
      { id: 'o1', date: '2026-09-21', type: 'time_change', targetClassId: 'mon-2', overrideData: { startTime: '9am', endTime: '10:00' } },
    ]);
    expect(badTime.isValid).toBe(false);

    const badOrder = validateOverrides([
      { id: 'o2', date: '2026-09-21', type: 'extra', overrideData: { courseName: 'X', startTime: '16:00', endTime: '15:00' } },
    ]);
    expect(badOrder.isValid).toBe(false);

    const badSwap = validateOverrides([
      { id: 'o3', date: '2026-09-21', type: 'swap', targetClassId: 'mon-2' },
    ]);
    expect(badSwap.isValid).toBe(false);
    expect(badSwap.errors[0]).toContain('swap requires both');

    const badSameSwap = validateOverrides([
      { id: 'o4', date: '2026-09-21', type: 'swap', targetClassId: 'mon-2', swapWithClassId: 'mon-2' },
    ]);
    expect(badSameSwap.isValid).toBe(false);
  });

  it('accepts vacation range fields and rejects inconsistent ranges', () => {
    const ok = validateCalendar({
      id: 'c1', name: 'C',
      entries: [{ id: 'v1', date: '2026-12-24', startDate: '2026-12-24', endDate: '2027-01-01', title: 'Winter Break', type: 'vacation' }],
    });
    expect(ok.isValid).toBe(true);
    expect(ok.data?.entries[0].startDate).toBe('2026-12-24');
    expect(ok.data?.entries[0].endDate).toBe('2027-01-01');

    const backwards = validateCalendar({
      id: 'c1', name: 'C',
      entries: [{ id: 'v2', date: '2026-12-24', startDate: '2027-01-01', endDate: '2026-12-24', title: 'Backwards', type: 'vacation' }],
    });
    expect(backwards.isValid).toBe(false);
    expect(backwards.errors[0]).toContain('endDate cannot be before');

    const badFormat = validateCalendar({
      id: 'c1', name: 'C',
      entries: [{ id: 'v3', date: '2026-12-24', endDate: '01-01-2027', title: 'Bad format', type: 'vacation' }],
    });
    expect(badFormat.isValid).toBe(false);
  });
});

describe('Validator preserves data and rejects impossible dates', () => {
  const baseClass = {
    id: 'c1',
    courseCode: '23CSE301',
    courseName: 'Machine Learning',
    faculty: 'Dr. Debanjali',
    dayOfWeek: 'Monday',
    startTime: '08:10',
    endTime: '09:00',
    room: 'C404',
    type: 'lecture',
  };

  it('V1: keeps color and instructor through validation (they were silently dropped on every app launch)', () => {
    const v = validateTimetable({ classes: [{ ...baseClass, color: '#2563EB', instructor: 'Mr. Bharath' }] });
    expect(v.isValid).toBe(true);
    expect(v.data!.classes[0].color).toBe('#2563EB');
    expect(v.data!.classes[0].instructor).toBe('Mr. Bharath');
  });

  it('V2: a class without color/instructor gets no placeholder values', () => {
    const v = validateTimetable({ classes: [baseClass] });
    expect(v.data!.classes[0].color).toBeUndefined();
    expect(v.data!.classes[0].instructor).toBeUndefined();
  });

  it('V3: calendar entry dates must be real calendar dates', () => {
    for (const date of ['2026-02-30', '2026-13-01', '2026-04-31']) {
      const v = validateCalendar({ entries: [{ id: 'x', date, title: 'Holiday', type: 'holiday' }] });
      expect(v.isValid, date).toBe(false);
    }
    expect(validateCalendar({ entries: [{ id: 'x', date: '2028-02-29', title: 'Leap', type: 'holiday' }] }).isValid).toBe(true);
  });

  it('V4: override dates must be real calendar dates', () => {
    const v = validateOverrides([{ id: 'o', date: '2026-02-30', type: 'cancel', targetClassId: 'c1' }]);
    expect(v.isValid).toBe(false);
  });
});

describe('Effective "now" (real clock vs simulation)', () => {
  it('N1: real clock — date and time both come from the same instant, so they roll over together at midnight', () => {
    const before = resolveEffectiveNow({ isSimulationActive: false }, new Date(2026, 9, 1, 23, 59));
    const after = resolveEffectiveNow({ isSimulationActive: false }, new Date(2026, 9, 2, 0, 0));
    expect(before).toEqual({ date: '2026-10-01', time: '23:59' });
    expect(after).toEqual({ date: '2026-10-02', time: '00:00' });
  });

  it('N2: active simulation overrides the clock; inactive simulation values are ignored', () => {
    const now = new Date(2026, 9, 2, 10, 0);
    expect(resolveEffectiveNow({ isSimulationActive: true, simulatedDate: '2026-09-15', simulatedTime: '08:30' }, now))
      .toEqual({ date: '2026-09-15', time: '08:30' });
    expect(resolveEffectiveNow({ isSimulationActive: false, simulatedDate: '2026-09-15', simulatedTime: '08:30' }, now))
      .toEqual({ date: '2026-10-02', time: '10:00' });
  });
});

describe('Validator: teaching period', () => {
  const entries = [{ id: 'x', date: '2026-10-02', title: 'Holiday', type: 'holiday' }];

  it('TP1: keeps a valid teaching period (so it survives app launch and backup restore)', () => {
    const v = validateCalendar({ entries, teachingPeriod: { start: '2026-07-08', end: '2026-11-13' } });
    expect(v.isValid).toBe(true);
    expect(v.data!.teachingPeriod).toEqual({ start: '2026-07-08', end: '2026-11-13' });
  });

  it('TP2: calendars without one stay without one', () => {
    const v = validateCalendar({ entries });
    expect(v.isValid).toBe(true);
    expect(v.data!.teachingPeriod).toBeUndefined();
  });

  it('TP3: rejects impossible or reversed teaching periods and drops them from the salvaged data', () => {
    for (const tp of [
      { start: '2026-02-30', end: '2026-11-13' },
      { start: '2026-11-13', end: '2026-07-08' },
      { start: '2026-07-08' },
      'July to November',
    ]) {
      const v = validateCalendar({ entries, teachingPeriod: tp });
      expect(v.isValid, JSON.stringify(tp)).toBe(false);
      expect(v.data!.teachingPeriod, JSON.stringify(tp)).toBeUndefined();
      expect(v.data!.entries).toHaveLength(1); // the rest of the calendar is kept
    }
  });
});
