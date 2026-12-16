import { WeeklyTimetable, TimetableClass, DayOfWeek } from '../types/timetable';
import { AcademicCalendar, CalendarEntry } from '../types/calendar';
import { DateOverride } from '../types/override';
import { DailySchedule, ProcessedClass, FreePeriod, ClassStatus } from '../types/schedule';
import { 
  getDayOfWeek, 
  parseTimeToMinutes, 
  getCurrentTimeIso 
} from './timeUtils';
import { StudentCohort, entryAppliesToStudent } from './cohort';
import { effectiveTeachingPeriod } from './term';

/**
 * True when a calendar entry is in effect on `date`.
 * Vacation, holiday, exam and other entries may be inclusive date ranges:
 * startDate (falling back to the legacy single `date` field) through endDate.
 * Special timetable and working day entries are always single-day.
 * Malformed ranges (endDate before startDate) degrade to the single start date.
 */
const SINGLE_DAY_TYPES = new Set<CalendarEntry['type']>(['special_timetable', 'working_day']);

/** Whether entries of this type may span a date range (start–end). */
export function calendarTypeSupportsRange(type: CalendarEntry['type']): boolean {
  return !SINGLE_DAY_TYPES.has(type);
}

export function calendarEntryAppliesToDate(entry: CalendarEntry, date: string): boolean {
  if (SINGLE_DAY_TYPES.has(entry.type)) return entry.date === date;
  const start = entry.startDate || entry.date;
  const end = entry.endDate && entry.endDate >= start ? entry.endDate : start;
  return date >= start && date <= end;
}

/**
 * PURE SCHEDULE ENGINE
 * Core Invariant: The recurring weekly timetable is NEVER mutated.
 * Formula:
 *   Recurring Timetable
 *   + Academic Calendar
 *   + Official Special Timetable
 *   + User Date-Specific Overrides
 *   = Actual Schedule for a Date
 */
export function getScheduleForDate(
  date: string,
  timetable: WeeklyTimetable,
  calendar: AcademicCalendar,
  overrides: DateOverride[] = [],
  currentTime?: string,
  /** The student's semester / UG-PG. Calendar entries for other groups
   *  (e.g. "vacation for First Years") are then ignored. */
  student?: StudentCohort | null
): DailySchedule {
  const actualDayOfWeek = getDayOfWeek(date);
  const effectiveTime = currentTime || getCurrentTimeIso();
  const parsedCurrent = parseTimeToMinutes(effectiveTime);
  // Defensive: an unparseable "now" degrades to start of day instead of
  // silently marking every class completed via NaN comparisons.
  const currentMinutes = Number.isFinite(parsedCurrent) ? parsedCurrent : 0;

  // 1. Inspect Academic Calendar for this date
  const calendarEntries =
    calendar?.entries?.filter(
      e => calendarEntryAppliesToDate(e, date) && entryAppliesToStudent(e, student)
    ) || [];
  
  const holidayEntry = calendarEntries.find(e => e.type === 'holiday');
  const vacationEntry = calendarEntries.find(e => e.type === 'vacation');
  const specialTimetableEntry = calendarEntries.find(
    e => e.type === 'special_timetable' && e.timetableSourceDay
  );

  const examEntry = calendarEntries.find(e => e.type === 'exam');

  // Teaching period: outside it the weekly timetable (and any calendar or
  // user source-day directive, which only re-maps that timetable) is not
  // used. Extra classes the student added are still shown.
  // The period the student set, otherwise their group's first and last day
  // of classes from the calendar (found on a real phone: with none set,
  // classes showed through exams and the vacation).
  const term = effectiveTeachingPeriod(calendar, student)?.period;
  let isOutsideTeachingPeriod = false;
  let teachingPeriodNote: string | undefined;
  if (term && term.start && term.end && term.start <= term.end) {
    if (date < term.start) {
      isOutsideTeachingPeriod = true;
      teachingPeriodNote = `Classes start on ${term.start}`;
    } else if (date > term.end) {
      isOutsideTeachingPeriod = true;
      teachingPeriodNote = `Classes ended on ${term.end}`;
    }
  }

  const isHoliday = !!holidayEntry;
  const holidayTitle = holidayEntry?.title;
  const isVacation = !!vacationEntry;
  // "Commencement of vacation for X" names the first day; on any day of the
  // break it reads as "Vacation for X".
  const vacationTitle = vacationEntry?.title
    .replace(/^\s*commencement\s+of\s+(?:the\s+)?/i, '')
    .replace(/^./, c => c.toUpperCase());
  const vacationEndDate =
    vacationEntry?.endDate && vacationEntry.endDate > date ? vacationEntry.endDate : undefined;

  // 2. Determine Effective Source Day
  // Priority: User date-specific source_day override > Calendar special timetable > actual natural day
  const userSourceDayOverride = overrides.find(
    o => o.date === date && o.type === 'source_day' && o.timetableSourceDay
  );

  let effectiveSourceDay: DayOfWeek = actualDayOfWeek;
  let isSpecialTimetable = false;
  let specialTimetableNote: string | undefined = undefined;

  if (isOutsideTeachingPeriod) {
    // No timetable is in use, so no source-day re-mapping is reported either.
  } else if (userSourceDayOverride && userSourceDayOverride.timetableSourceDay) {
    effectiveSourceDay = userSourceDayOverride.timetableSourceDay;
    isSpecialTimetable = true;
    specialTimetableNote = `User Override: Follows ${effectiveSourceDay} Timetable`;
  } else if (specialTimetableEntry && specialTimetableEntry.timetableSourceDay) {
    effectiveSourceDay = specialTimetableEntry.timetableSourceDay;
    isSpecialTimetable = true;
    specialTimetableNote = specialTimetableEntry.title;
  }

  // 3. Load baseline classes for the effective source day
  // CLONE them so baseline is never mutated
  let classesForDay: ProcessedClass[] = [];

  if (!isHoliday && !isVacation && !isOutsideTeachingPeriod) {
    const baseline = timetable?.classes || [];
    classesForDay = baseline
      .filter(c => c.dayOfWeek === effectiveSourceDay)
      .map(c => ({
        ...c,
        status: 'upcoming' as ClassStatus
      }));
  }

  // 4. Find user overrides for this specific date
  const dateOverrides = overrides.filter(o => o.date === date);

  // Apply overrides in order
  for (const override of dateOverrides) {
    switch (override.type) {
      case 'cancel': {
        if (override.targetClassId) {
          classesForDay = classesForDay.filter(c => c.id !== override.targetClassId);
        }
        break;
      }

      case 'swap': {
        if (override.targetClassId && override.swapWithClassId) {
          const indexA = classesForDay.findIndex(c => c.id === override.targetClassId);
          const indexB = classesForDay.findIndex(c => c.id === override.swapWithClassId);

          if (indexA !== -1 && indexB !== -1) {
            const classA = classesForDay[indexA];
            const classB = classesForDay[indexB];

            const timeAStart = classA.startTime;
            const timeAEnd = classA.endTime;
            const slotA = classA.slot;

            const timeBStart = classB.startTime;
            const timeBEnd = classB.endTime;
            const slotB = classB.slot;

            classesForDay[indexA] = {
              ...classA,
              startTime: timeBStart,
              endTime: timeBEnd,
              slot: slotB,
              isOverride: true,
              overrideType: 'swap',
              originalValues: {
                ...classA.originalValues,
                startTime: timeAStart,
                endTime: timeAEnd
              },
              overrideNote: override.notes || `Swapped with ${classB.courseName}`
            };

            classesForDay[indexB] = {
              ...classB,
              startTime: timeAStart,
              endTime: timeAEnd,
              slot: slotA,
              isOverride: true,
              overrideType: 'swap',
              originalValues: {
                ...classB.originalValues,
                startTime: timeBStart,
                endTime: timeBEnd
              },
              overrideNote: override.notes || `Swapped with ${classA.courseName}`
            };
          }
        }
        break;
      }

      case 'room_change': {
        if (override.targetClassId && override.overrideData?.room) {
          const idx = classesForDay.findIndex(c => c.id === override.targetClassId);
          if (idx !== -1) {
            const target = classesForDay[idx];
            classesForDay[idx] = {
              ...target,
              room: override.overrideData.room,
              isOverride: true,
              overrideType: 'room_change',
              originalValues: {
                ...target.originalValues,
                room: target.room
              },
              overrideNote: override.notes || `Room changed to ${override.overrideData.room}`
            };
          }
        }
        break;
      }

      case 'time_change': {
        if (override.targetClassId && override.overrideData) {
          const idx = classesForDay.findIndex(c => c.id === override.targetClassId);
          if (idx !== -1) {
            const target = classesForDay[idx];
            classesForDay[idx] = {
              ...target,
              startTime: override.overrideData.startTime || target.startTime,
              endTime: override.overrideData.endTime || target.endTime,
              isOverride: true,
              overrideType: 'time_change',
              originalValues: {
                ...target.originalValues,
                startTime: target.startTime,
                endTime: target.endTime
              },
              overrideNote: override.notes || 'Class time modified'
            };
          }
        }
        break;
      }

      case 'edit': {
        if (override.targetClassId && override.overrideData) {
          const idx = classesForDay.findIndex(c => c.id === override.targetClassId);
          if (idx !== -1) {
            const target = classesForDay[idx];
            classesForDay[idx] = {
              ...target,
              ...override.overrideData,
              isOverride: true,
              overrideType: 'edit',
              originalValues: {
                ...target.originalValues,
                courseName: target.courseName,
                room: target.room,
                startTime: target.startTime,
                endTime: target.endTime
              },
              overrideNote: override.notes || 'Class details modified'
            };
          }
        }
        break;
      }

      case 'extra': {
        // Decision: extra (one-off) classes are student/college additions on
        // working days. Holidays and vacations suppress the whole schedule,
        // so extras are suppressed there too; the override stays stored and
        // simply has no effect on that date.
        if (isHoliday || isVacation) break;
        if (override.overrideData) {
          const extra = override.overrideData;
          const newClass: ProcessedClass = {
            id: extra.id || `extra-${override.id}`,
            courseCode: extra.courseCode || 'EXTRA',
            courseName: extra.courseName || 'Special Session',
            faculty: extra.faculty || 'Guest / Faculty',
            dayOfWeek: actualDayOfWeek,
            startTime: extra.startTime || '16:30',
            endTime: extra.endTime || '17:30',
            room: extra.room || 'TBD',
            type: extra.type || 'lecture',
            slot: extra.slot,
            notes: extra.notes,
            isOverride: true,
            overrideType: 'extra',
            overrideNote: override.notes || 'Extra class scheduled for today',
            status: 'upcoming'
          };
          classesForDay.push(newClass);
        }
        break;
      }

      default:
        break;
    }
  }

  // 5. Sort chronologically by start time
  // Classes with unparseable stored times keep their relative position
  // (comparator returns 0) instead of being mis-sorted via NaN arithmetic.
  classesForDay.sort((a, b) => {
    const am = parseTimeToMinutes(a.startTime);
    const bm = parseTimeToMinutes(b.startTime);
    if (!Number.isFinite(am) || !Number.isFinite(bm)) return 0;
    return am - bm;
  });

  // 6. Calculate status (completed, happening, upcoming) and progress.
  // Malformed stored times are treated as unknown: the class stays listed as
  // 'upcoming' and is never reported as happening via NaN comparisons, nor
  // interpreted as midnight.
  for (const c of classesForDay) {
    const startM = parseTimeToMinutes(c.startTime);
    const endM = parseTimeToMinutes(c.endTime);
    if (!Number.isFinite(startM) || !Number.isFinite(endM)) {
      c.status = 'upcoming';
      continue;
    }

    if (currentMinutes < startM) {
      c.status = 'upcoming';
    } else if (currentMinutes >= startM && currentMinutes < endM) {
      c.status = 'happening';
      const duration = endM - startM;
      if (duration > 0) {
        c.progressPercent = Math.min(100, Math.max(0, Math.round(((currentMinutes - startM) / duration) * 100)));
      }
    } else {
      c.status = 'completed';
    }
  }

  // 7. Find current and next classes
  const currentClass = classesForDay.find(c => c.status === 'happening') || null;
  const nextClass = classesForDay.find(c => c.status === 'upcoming') || null;

  const currentClasses = classesForDay.filter(c => c.status === 'happening');

  // 8. Compute Free Periods
  // A gap only counts when NO class is running: track the latest end time so
  // far, so a long lab overlapping a shorter lecture is not cut into a
  // phantom break. Classes with unparseable times are skipped.
  const freePeriods: FreePeriod[] = [];
  let runningEnd = NaN;
  let runningEndLabel = '';
  for (const c of classesForDay) {
    const start = parseTimeToMinutes(c.startTime);
    const end = parseTimeToMinutes(c.endTime);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    if (!Number.isFinite(runningEnd)) {
      runningEnd = end;
      runningEndLabel = c.endTime;
      continue;
    }
    const currentEnd = runningEnd;
    const gap = start - currentEnd;

    // Report gaps of 15 minutes or more
    if (gap >= 15) {
      let label = 'Free Period';
      if (gap >= 40 && currentEnd >= parseTimeToMinutes('12:00') && currentEnd <= parseTimeToMinutes('13:30')) {
        label = 'Lunch Break';
      } else if (gap >= 20) {
        label = 'Tea / Recess Break';
      }

      freePeriods.push({
        startTime: runningEndLabel,
        endTime: c.startTime,
        durationMinutes: gap,
        label: `${label} (${gap} mins)`
      });
    }
    if (end > runningEnd) {
      runningEnd = end;
      runningEndLabel = c.endTime;
    }
  }

  return {
    date,
    actualDayOfWeek,
    effectiveSourceDay,
    isSpecialTimetable,
    specialTimetableNote,
    isHoliday,
    holidayTitle,
    isVacation,
    vacationTitle,
    vacationEndDate,
    isOutsideTeachingPeriod,
    teachingPeriodNote,
    examTitle: examEntry?.title,
    classes: classesForDay,
    freePeriods,
    currentClass,
    currentClasses,
    nextClass,
    hasClasses: classesForDay.length > 0,
    appliedOverrides: dateOverrides
  };
}
