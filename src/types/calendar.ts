import { DayOfWeek } from './timetable';

export type CalendarEntryType = 
  | 'holiday' 
  | 'special_timetable' 
  | 'working_day' 
  | 'vacation' 
  | 'exam' 
  | 'other';

export interface CalendarEntry {
  id: string;
  date: string; // ISO format 'YYYY-MM-DD'
  startDate?: string;
  endDate?: string;
  title: string;
  type: CalendarEntryType;
  description?: string;
  timetableSourceDay?: DayOfWeek; // For special timetable days e.g. "Monday"
  notes?: string;
}

/** Inclusive first and last day of classes (YYYY-MM-DD). */
export interface TeachingPeriod {
  start: string;
  end: string;
}

export interface AcademicCalendar {
  id: string;
  name: string;
  entries: CalendarEntry[];
  /** Optional. Outside it the weekly timetable is not shown. Absent in data
   *  saved before this field existed, which keeps the old behaviour. */
  teachingPeriod?: TeachingPeriod;
}
