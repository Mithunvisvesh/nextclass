import { WeeklyTimetable, TimetableClass, DayOfWeek, ClassType, ElectiveOption } from '../types/timetable';
import { AcademicCalendar, CalendarEntry, CalendarEntryType } from '../types/calendar';
import { DateOverride, OverrideType } from '../types/override';
import { isValidIsoDateString, isValidTimeString, parseTimeToMinutes } from './timeUtils';
import { closeOpenVacations } from './term';

const VALID_DAYS: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const VALID_TYPES: ClassType[] = ['lecture', 'lab', 'tutorial', 'activity', 'counselling', 'other'];
const VALID_CAL_TYPES: CalendarEntryType[] = ['holiday', 'special_timetable', 'working_day', 'vacation', 'exam', 'other'];
const VALID_OVR_TYPES: OverrideType[] = ['cancel', 'swap', 'extra', 'room_change', 'time_change', 'source_day', 'edit'];

export interface ValidationResult<T> {
  isValid: boolean;
  data?: T;
  errors: string[];
}

/** Keep well-formed elective options; drop anything else. */
function sanitizeElectiveOptions(raw: any): { electiveOptions?: ElectiveOption[] } {
  if (!Array.isArray(raw)) return {};
  const options: ElectiveOption[] = [];
  for (const o of raw) {
    if (!o || typeof o !== 'object') continue;
    if (typeof o.courseCode !== 'string' || !o.courseCode) continue;
    if (typeof o.courseName !== 'string' || !o.courseName) continue;
    const roomByDay: Partial<Record<DayOfWeek, string>> = {};
    if (o.roomByDay && typeof o.roomByDay === 'object') {
      for (const day of VALID_DAYS) {
        if (typeof o.roomByDay[day] === 'string' && o.roomByDay[day]) roomByDay[day as DayOfWeek] = o.roomByDay[day];
      }
    }
    options.push({
      courseCode: o.courseCode,
      courseName: o.courseName,
      faculty: typeof o.faculty === 'string' ? o.faculty : '',
      room: typeof o.room === 'string' && o.room ? o.room : 'TBD',
      ...(Object.keys(roomByDay).length ? { roomByDay } : {}),
    });
  }
  return options.length ? { electiveOptions: options } : {};
}

export function validateTimetable(data: any): ValidationResult<WeeklyTimetable> {
  const errors: string[] = [];

  if (!data || typeof data !== 'object') {
    return { isValid: false, errors: ['Timetable must be an object'] };
  }

  if (!Array.isArray(data.classes)) {
    return { isValid: false, errors: ['Timetable must contain a "classes" array'] };
  }

  const validClasses: TimetableClass[] = [];
  data.classes.forEach((item: any, idx: number) => {
    if (!item.id || typeof item.id !== 'string') {
      errors.push(`Class #${idx}: Missing or invalid ID`);
      return;
    }
    if (!item.courseName || typeof item.courseName !== 'string') {
      errors.push(`Class #${idx}: Missing courseName`);
      return;
    }
    if (!VALID_DAYS.includes(item.dayOfWeek)) {
      errors.push(`Class #${idx} (${item.courseName}): Invalid dayOfWeek "${item.dayOfWeek}"`);
      return;
    }
    if (!item.startTime || typeof item.startTime !== 'string') {
      errors.push(`Class #${idx} (${item.courseName}): Missing startTime`);
      return;
    }
    if (!item.endTime || typeof item.endTime !== 'string') {
      errors.push(`Class #${idx} (${item.courseName}): Missing endTime`);
      return;
    }
    if (!isValidTimeString(item.startTime)) {
      errors.push(`Class #${idx} (${item.courseName}): Invalid startTime "${item.startTime}" (expected 24-hour HH:mm)`);
      return;
    }
    if (!isValidTimeString(item.endTime)) {
      errors.push(`Class #${idx} (${item.courseName}): Invalid endTime "${item.endTime}" (expected 24-hour HH:mm)`);
      return;
    }
    if (parseTimeToMinutes(item.endTime) <= parseTimeToMinutes(item.startTime)) {
      errors.push(`Class #${idx} (${item.courseName}): endTime must be later than startTime`);
      return;
    }

    validClasses.push({
      id: String(item.id),
      courseCode: String(item.courseCode || ''),
      courseName: String(item.courseName),
      faculty: String(item.faculty || ''),
      dayOfWeek: item.dayOfWeek as DayOfWeek,
      startTime: String(item.startTime),
      endTime: String(item.endTime),
      room: String(item.room || 'TBD'),
      type: (VALID_TYPES.includes(item.type) ? item.type : 'lecture') as ClassType,
      slot: item.slot ? String(item.slot) : undefined,
      notes: item.notes ? String(item.notes) : undefined,
      // Optional display fields: must survive validation, which also runs on
      // every app launch (loadUserData) and on backup import.
      ...(typeof item.color === 'string' && item.color ? { color: item.color } : {}),
      ...(typeof item.instructor === 'string' && item.instructor ? { instructor: item.instructor } : {}),
      ...sanitizeElectiveOptions(item.electiveOptions)
    });
  });

  return {
    isValid: errors.length === 0,
    data: {
      id: String(data.id || 'imported-timetable'),
      name: String(data.name || 'Imported Timetable'),
      academicTerm: String(data.academicTerm || 'Current Term'),
      classes: validClasses
    },
    errors
  };
}

export function validateCalendar(data: any): ValidationResult<AcademicCalendar> {
  const errors: string[] = [];

  if (!data || typeof data !== 'object') {
    return { isValid: false, errors: ['Calendar must be an object'] };
  }

  if (!Array.isArray(data.entries)) {
    return { isValid: false, errors: ['Calendar must contain an "entries" array'] };
  }

  const validEntries: CalendarEntry[] = [];
  data.entries.forEach((item: any, idx: number) => {
    if (!item.id || typeof item.id !== 'string') {
      errors.push(`Calendar Entry #${idx}: Missing or invalid ID`);
      return;
    }
    if (!isValidIsoDateString(item.date)) {
      errors.push(`Calendar Entry #${idx}: Invalid date format (expected YYYY-MM-DD)`);
      return;
    }
    if (!item.title || typeof item.title !== 'string') {
      errors.push(`Calendar Entry #${idx}: Missing title`);
      return;
    }

    // Optional inclusive vacation range fields
    if (item.startDate !== undefined) {
      if (typeof item.startDate !== 'string' || !isValidIsoDateString(item.startDate)) {
        errors.push(`Calendar Entry #${idx}: Invalid startDate format (expected YYYY-MM-DD)`);
        return;
      }
    }
    if (item.endDate !== undefined) {
      if (typeof item.endDate !== 'string' || !isValidIsoDateString(item.endDate)) {
        errors.push(`Calendar Entry #${idx}: Invalid endDate format (expected YYYY-MM-DD)`);
        return;
      }
      const start = item.startDate || item.date;
      if (item.endDate < start) {
        errors.push(`Calendar Entry #${idx}: endDate cannot be before the start date`);
        return;
      }
    }

    validEntries.push({
      id: String(item.id),
      date: String(item.date),
      startDate: item.startDate ? String(item.startDate) : undefined,
      endDate: item.endDate ? String(item.endDate) : undefined,
      title: String(item.title),
      type: (VALID_CAL_TYPES.includes(item.type) ? item.type : 'other') as CalendarEntryType,
      description: item.description ? String(item.description) : undefined,
      timetableSourceDay: VALID_DAYS.includes(item.timetableSourceDay) ? item.timetableSourceDay : undefined,
      notes: item.notes ? String(item.notes) : undefined
    });
  });

  // Optional teaching period (first and last day of classes, inclusive).
  let teachingPeriod: AcademicCalendar['teachingPeriod'];
  if (data.teachingPeriod !== undefined) {
    const tp = data.teachingPeriod;
    if (
      tp && typeof tp === 'object' &&
      isValidIsoDateString(tp.start) && isValidIsoDateString(tp.end) &&
      tp.start <= tp.end
    ) {
      teachingPeriod = { start: tp.start, end: tp.end };
    } else {
      errors.push('Teaching period must have a valid start and end date (YYYY-MM-DD), with start on or before end');
    }
  }

  return {
    isValid: errors.length === 0,
    data: {
      id: String(data.id || 'imported-calendar'),
      name: String(data.name || 'Imported Calendar'),
      // Calendars saved before vacations were read as ranges kept
      // "Commencement of vacation" as a single day.
      entries: closeOpenVacations(validEntries, null),
      ...(teachingPeriod ? { teachingPeriod } : {})
    },
    errors
  };
}

export function validateOverrides(data: any): ValidationResult<DateOverride[]> {
  const errors: string[] = [];

  if (!Array.isArray(data)) {
    return { isValid: false, errors: ['Overrides must be an array'] };
  }

  const validOverrides: DateOverride[] = [];
  data.forEach((item: any, idx: number) => {
    if (!item.id || typeof item.id !== 'string') {
      errors.push(`Override #${idx}: Missing or invalid ID`);
      return;
    }
    if (!isValidIsoDateString(item.date)) {
      errors.push(`Override #${idx}: Invalid date format (expected YYYY-MM-DD)`);
      return;
    }
    if (!VALID_OVR_TYPES.includes(item.type)) {
      errors.push(`Override #${idx}: Invalid override type "${item.type}"`);
      return;
    }
    if (item.type === 'swap') {
      if (!item.targetClassId || !item.swapWithClassId) {
        errors.push(`Override #${idx}: swap requires both targetClassId and swapWithClassId`);
        return;
      }
      if (item.targetClassId === item.swapWithClassId) {
        errors.push(`Override #${idx}: swap target and swapWith must be different classes`);
        return;
      }
    }
    const od = item.overrideData;
    if (od && typeof od === 'object') {
      const hasStart = typeof od.startTime === 'string' && od.startTime !== '';
      const hasEnd = typeof od.endTime === 'string' && od.endTime !== '';
      if (hasStart && !isValidTimeString(od.startTime as string)) {
        errors.push(`Override #${idx}: Invalid overrideData.startTime (expected 24-hour HH:mm)`);
        return;
      }
      if (hasEnd && !isValidTimeString(od.endTime as string)) {
        errors.push(`Override #${idx}: Invalid overrideData.endTime (expected 24-hour HH:mm)`);
        return;
      }
      if (
        hasStart && hasEnd &&
        parseTimeToMinutes(od.endTime as string) <= parseTimeToMinutes(od.startTime as string)
      ) {
        errors.push(`Override #${idx}: overrideData.endTime must be later than startTime`);
        return;
      }
    }

    validOverrides.push({
      id: String(item.id),
      date: String(item.date),
      type: item.type as OverrideType,
      targetClassId: item.targetClassId ? String(item.targetClassId) : undefined,
      swapWithClassId: item.swapWithClassId ? String(item.swapWithClassId) : undefined,
      overrideData: item.overrideData && typeof item.overrideData === 'object' ? item.overrideData : undefined,
      timetableSourceDay: VALID_DAYS.includes(item.timetableSourceDay) ? item.timetableSourceDay : undefined,
      notes: item.notes ? String(item.notes) : undefined,
      createdAt: item.createdAt ? String(item.createdAt) : new Date().toISOString()
    });
  });

  return {
    isValid: errors.length === 0,
    data: validOverrides,
    errors
  };
}
