import { CalendarEntry, TeachingPeriod } from '../types/calendar';
import { StudentCohort, cohortMatch } from './cohort';

/**
 * First and last day of classes, read from calendar rows such as
 * "Commencement of classes for UG-S3, S5, S7 and PG S3" and
 * "Last Instruction Day for UG-S3,S5, S7 and PG S3".
 */
const START_RE = /commencement\s+of\s+classes|classes\s+(?:commence|begin|start)|first\s+(?:instruction|instructional)\s+day|program(?:me)?\s+commencement|commencement\s+of\s+(?:the\s+)?program(?:me)?/i;
const END_RE = /last\s+(?:instruction|instructional|teaching|working)\s+day|last\s+day\s+of\s+classes/i;

type Dated = Pick<CalendarEntry, 'date' | 'title'>;

export function teachingPeriodCandidates(entries: Dated[]): {
  startCandidates: Array<{ date: string; title: string }>;
  endCandidates: Array<{ date: string; title: string }>;
} {
  const pick = (re: RegExp) =>
    entries.filter(e => re.test(e.title)).map(e => ({ date: e.date, title: e.title }));
  return { startCandidates: pick(START_RE), endCandidates: pick(END_RE) };
}

/**
 * The student's teaching period from the calendar itself, using the rows for
 * everyone or for the student's own group. When those rows disagree (e.g.
 * UG-S1 and PG-S1 start on different days and UG/PG is unknown), the earliest
 * start and the latest end are used, so real classes are never hidden.
 * Undefined when the calendar gives no start or no end for the student.
 */
export function teachingPeriodFromCalendar(
  entries: Dated[],
  student?: StudentCohort | null
): TeachingPeriod | undefined {
  const mine = entries.filter(e => {
    const m = cohortMatch(e, student);
    return m === 'everyone' || m === 'yours';
  });
  const { startCandidates, endCandidates } = teachingPeriodCandidates(mine);
  if (startCandidates.length === 0 || endCandidates.length === 0) return undefined;
  const start = startCandidates.map(c => c.date).sort()[0];
  const end = endCandidates.map(c => c.date).sort().reverse()[0];
  if (start > end) return undefined;
  return { start, end };
}

/**
 * The teaching period in use: the one the student set, otherwise the one the
 * calendar gives for their group.
 */
export function effectiveTeachingPeriod(
  calendar: { entries?: Dated[]; teachingPeriod?: TeachingPeriod } | undefined,
  student?: StudentCohort | null
): { period: TeachingPeriod; source: 'set' | 'calendar' } | undefined {
  if (calendar?.teachingPeriod) return { period: calendar.teachingPeriod, source: 'set' };
  const derived = teachingPeriodFromCalendar(calendar?.entries || [], student);
  return derived ? { period: derived, source: 'calendar' } : undefined;
}

const OPEN_VACATION_RE = /commencement\s+of\s+(?:the\s+)?(?:winter\s+|summer\s+|semester\s+)?vacation|vacation\s+(?:begins|starts|commences)/i;

const dayBefore = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - 1));
  return t.toISOString().slice(0, 10);
};
const monthEnd = (iso: string) => {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

/**
 * "Commencement of vacation for ..." marks where a vacation starts, not a
 * one-day break: it lasts until the next term. The end is the day before the
 * next term's start when the calendar states it, otherwise the end of the
 * last month the calendar covers. Also applied to calendars saved before
 * this rule (on load), where the next term's start is no longer known.
 */
export function closeOpenVacations<T extends Pick<CalendarEntry, 'date' | 'title' | 'type' | 'startDate' | 'endDate'>>(
  entries: T[],
  nextTermStart: string | null
): T[] {
  const lastDate = entries.reduce((max, e) => ((e.endDate || e.date) > max ? e.endDate || e.date : max), '');
  return entries.map(e => {
    if (e.type !== 'vacation' || e.endDate || !OPEN_VACATION_RE.test(e.title)) return e;
    const end = nextTermStart && nextTermStart > e.date ? dayBefore(nextTermStart) : monthEnd(lastDate || e.date);
    return end > e.date ? { ...e, startDate: e.date, endDate: end } : e;
  });
}
