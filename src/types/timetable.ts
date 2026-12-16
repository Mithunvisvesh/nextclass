export type DayOfWeek = 
  | 'Monday' 
  | 'Tuesday' 
  | 'Wednesday' 
  | 'Thursday' 
  | 'Friday' 
  | 'Saturday' 
  | 'Sunday';

export type ClassType = 
  | 'lecture' 
  | 'lab' 
  | 'tutorial' 
  | 'activity' 
  | 'counselling' 
  | 'other';

export interface TimetableClass {
  id: string;
  courseCode: string;
  courseName: string;
  faculty: string;
  instructor?: string;
  color?: string;
  dayOfWeek: DayOfWeek;
  startTime: string; // 'HH:mm' 24-hr format
  endTime: string;   // 'HH:mm' 24-hr format
  room: string;
  type: ClassType;
  slot?: string;
  notes?: string;
  /** For an elective slot (e.g. "PE I"): the courses a student can choose
   *  from. Kept after a choice is made so it can be changed later. */
  electiveOptions?: ElectiveOption[];
}

export interface ElectiveOption {
  courseCode: string;
  courseName: string;
  faculty: string;
  /** Room on most days ('TBD' when the timetable prints none). */
  room: string;
  /** Rooms that differ on particular days. */
  roomByDay?: Partial<Record<DayOfWeek, string>>;
}

export interface WeeklyTimetable {
  id: string;
  name: string;
  academicTerm: string;
  classes: TimetableClass[];
}
