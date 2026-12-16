import { DayOfWeek, TimetableClass } from '../types/timetable';
import { CalendarEntry } from '../types/calendar';
import { parseTimeToMinutes } from './timeUtils';

export type AppendableClass = Omit<TimetableClass, 'id'>;

/**
 * Content signature for exact-duplicate detection: weekday + time range +
 * course code. These are the stable schedule-identity fields; room, faculty,
 * and name may differ between exports of the same schedule and must not turn
 * one schedule slot into two. Returns null when any field is missing or the
 * times are not strict HH:mm — a record without a complete signature can
 * never be PROVEN identical, so callers must keep it rather than discard it
 * on a weak match.
 */
export function classContentSignature(c: {
  dayOfWeek?: DayOfWeek;
  startTime?: string;
  endTime?: string;
  courseCode?: string;
}): string | null {
  const code = typeof c.courseCode === 'string' ? c.courseCode.trim().toUpperCase() : '';
  const day = typeof c.dayOfWeek === 'string' ? c.dayOfWeek.trim() : '';
  if (!code || !day) return null;

  const start = parseTimeToMinutes(c.startTime ?? '');
  const end = parseTimeToMinutes(c.endTime ?? '');
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;

  return `${day}|${start}-${end}|${code}`;
}

export interface ImportConflictReport {
  /** Indices into `incoming` that repeat an existing class or an earlier
   *  entry of the same batch (exact schedule identity). Must not be appended. */
  duplicateIncomingIndices: number[];
  /** Incoming-vs-existing pairs on the same weekday with intersecting time
   *  ranges that are NOT exact duplicates. Informational only — legitimate
   *  elective alternatives look exactly like this, so nothing is dropped. */
  overlappingPairs: Array<{ incomingIndex: number; existingIndex: number }>;
}

/**
 * Analyze an incoming import batch against stored classes. Pure; performs no
 * filtering itself.
 */
export function analyzeImportConflicts(
  existing: TimetableClass[],
  incoming: AppendableClass[]
): ImportConflictReport {
  const existingSignatures = new Map<string, number>();
  existing.forEach((c, i) => {
    const sig = classContentSignature(c);
    if (sig !== null && !existingSignatures.has(sig)) {
      existingSignatures.set(sig, i);
    }
  });

  const duplicateIncomingIndices: number[] = [];
  const overlappingPairs: ImportConflictReport['overlappingPairs'] = [];
  const batchSignatures = new Set<string>();

  incoming.forEach((c, incomingIndex) => {
    const sig = classContentSignature(c);
    if (sig === null) {
      // Incomplete record: cannot establish identity, cannot overlap-check
      // reliably either. Keep it; report nothing.
      return;
    }

    if (existingSignatures.has(sig) || batchSignatures.has(sig)) {
      duplicateIncomingIndices.push(incomingIndex);
      return;
    }
    batchSignatures.add(sig);

    // Overlap check for kept classes only — an exact duplicate is already
    // categorized and must not also surface as an overlap.
    const start = parseTimeToMinutes(c.startTime);
    const end = parseTimeToMinutes(c.endTime);
    existing.forEach((e, existingIndex) => {
      if (e.dayOfWeek !== c.dayOfWeek) return;
      const eStart = parseTimeToMinutes(e.startTime);
      const eEnd = parseTimeToMinutes(e.endTime);
      if (!Number.isFinite(eStart) || !Number.isFinite(eEnd)) return;
      if (start < eEnd && eStart < end) {
        overlappingPairs.push({ incomingIndex, existingIndex });
      }
    });
  });

  return { duplicateIncomingIndices, overlappingPairs };
}

/**
 * Decide which incoming classes a save may write. Append mode drops exact
 * duplicates (against stored data AND within the batch itself) so re-importing
 * the same PDF can never double a schedule; overlapping-but-different classes
 * and incomplete records always pass through. Replace mode returns the batch
 * untouched — a full overwrite is an explicit user decision.
 */
export function resolveImportBatch(
  existing: TimetableClass[],
  incoming: AppendableClass[],
  mode: 'replace' | 'append'
): AppendableClass[] {
  if (mode === 'replace') {
    return incoming;
  }
  const drop = new Set(analyzeImportConflicts(existing, incoming).duplicateIncomingIndices);
  return incoming.filter((_, i) => !drop.has(i));
}

/**
 * Count saved date-specific changes that reference any of `classes` by ID
 * (target or swap partner). A Replace import assigns fresh IDs to every
 * class, so these changes would silently stop applying; the review screen
 * uses this count to warn before the user chooses Replace.
 */
export function countChangesTiedToClasses(
  overrides: Array<{ targetClassId?: string; swapWithClassId?: string }>,
  classes: Array<{ id: string }>
): number {
  const ids = new Set(classes.map(c => c.id));
  return overrides.filter(
    o =>
      (o.targetClassId !== undefined && ids.has(o.targetClassId)) ||
      (o.swapWithClassId !== undefined && ids.has(o.swapWithClassId))
  ).length;
}

type CalendarEntryLike = Omit<CalendarEntry, 'id'>;

/**
 * Identity of a calendar entry for duplicate detection: type + effective
 * start + end + source day + title (case- and whitespace-insensitive).
 * Two entries that differ in any of these are kept, so a genuinely different
 * event on the same date is never dropped.
 */
export function calendarEntrySignature(e: CalendarEntryLike): string {
  const start = e.startDate || e.date;
  const end = e.endDate || start;
  const title = (e.title || '').trim().replace(/\s+/g, ' ').toLowerCase();
  return `${e.type}|${start}|${end}|${e.timetableSourceDay || ''}|${title}`;
}

/**
 * Calendar counterpart of resolveImportBatch: in append mode, drop incoming
 * entries identical to a stored entry or to an earlier entry of the same
 * batch, so re-importing a calendar can never double it. Replace mode
 * returns the batch untouched.
 */
export function resolveCalendarImportBatch(
  existing: CalendarEntryLike[],
  incoming: CalendarEntryLike[],
  mode: 'replace' | 'append'
): CalendarEntryLike[] {
  if (mode === 'replace') return incoming;
  const seen = new Set(existing.map(calendarEntrySignature));
  return incoming.filter(e => {
    const sig = calendarEntrySignature(e);
    if (seen.has(sig)) return false;
    seen.add(sig);
    return true;
  });
}
