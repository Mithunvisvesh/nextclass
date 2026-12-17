/**
 * Which students a calendar entry is meant for.
 *
 * Academic calendars often list events for one group only: "Last Instruction
 * Day for UG-S3, S5, S7 and PG S3", "Commencement of vacation for First
 * Years", "... for Higher Semesters". The group is read from the entry's
 * title, so nothing extra is stored and an edited title is re-read.
 *
 * An entry that names no group applies to everyone. An entry that names
 * groups applies only when the student's semester is known and in one of
 * them. With no semester set it does not change the schedule: the screens say
 * so and ask for the semester (a first-years' vacation must not cancel a
 * third-year's classes just because the profile is blank).
 */

export type Level = 'UG' | 'PG';

/** One group named by an entry: a semester, optionally limited to UG or PG. */
export interface CohortGroup {
  semester: number;
  level: Level | null;
}

/** The student, from their profile. Unknown parts are null. */
export interface StudentCohort {
  semester: number | null;
  level: Level | null;
}

const MAX_SEMESTER = 12;

const YEAR_WORDS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
  '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5,
  i: 1, ii: 2, iii: 3, iv: 4, v: 5,
};

const ORDINAL_WORDS: Record<string, number> = {
  ...YEAR_WORDS,
  sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  '6th': 6, '7th': 7, '8th': 8, '9th': 9, '10th': 10,
  vi: 6, vii: 7, viii: 8,
};

const yearToSemesters = (year: number) => [2 * year - 1, 2 * year];

/**
 * The groups an entry's title names, or null when it names none (the entry is
 * for everyone).
 */
export function parseCohortGroups(title: string): CohortGroup[] | null {
  const text = title.replace(/\s+/g, ' ');
  const groups: CohortGroup[] = [];
  const add = (semester: number, level: Level | null) => {
    if (semester >= 1 && semester <= MAX_SEMESTER) groups.push({ semester, level });
  };

  // "UG-S3, S5, S7 and PG S3", "(PG S1)", "UG-S1and PG-S1". Read in order, so
  // each S<n> takes the UG/PG written before it. Only when UG or PG appears,
  // so a room or block called "S1" is not taken for a semester.
  if (/\b(?:UG|PG)\b/i.test(text)) {
    let level: Level | null = null;
    const re = /\b(UG|PG)\b|\bS\s?-?(\d{1,2})(?!\d)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m[1]) level = m[1].toUpperCase() as Level;
      else add(Number(m[2]), level);
    }
  }

  // "Semester 5", "Sem 3 and 5", "S5 students" is covered above only with UG/PG.
  for (const m of text.matchAll(/\bsem(?:ester)?s?\s*(\d{1,2}(?:\s*(?:,|and|&)\s*\d{1,2})*)\b/gi)) {
    for (const n of m[1].match(/\d{1,2}/g) || []) add(Number(n), null);
  }

  // "5th semester", "third semester", "V Semester"
  for (const m of text.matchAll(/\b(\w+)\s+sem(?:ester)?s?\b/gi)) {
    const n = ORDINAL_WORDS[m[1].toLowerCase()];
    // Bare roman "I"/"V" before "semester" only when written in capitals.
    if (n && (!/^[ivx]+$/i.test(m[1]) || m[1] === m[1].toUpperCase())) add(n, null);
  }

  // "First Year(s)", "2nd year", "III Year B.Tech"
  for (const m of text.matchAll(/\b(\w+)[\s-]+years?\b/gi)) {
    const n = YEAR_WORDS[m[1].toLowerCase()];
    if (n && (!/^[ivx]+$/i.test(m[1]) || m[1] === m[1].toUpperCase())) {
      for (const s of yearToSemesters(n)) add(s, null);
    }
  }

  // "Higher Semesters": everyone past the first year.
  if (/\bhigher\s+sem(?:ester)?s?\b/i.test(text)) {
    for (let s = 3; s <= MAX_SEMESTER; s++) add(s, null);
  }

  return groups.length > 0 ? groups : null;
}

/** "Semester 5" / "5" / "V" -> 5; level from words like B.Tech or M.Tech. */
export function studentCohortFromProfile(profile?: {
  semester?: string;
  course?: string;
  department?: string;
} | null): StudentCohort {
  const semText = (profile?.semester || '').trim();
  let semester: number | null = null;
  const digits = semText.match(/\d{1,2}/);
  if (digits) semester = Number(digits[0]);
  else {
    const word = semText.replace(/^sem(?:ester)?\s*/i, '').toLowerCase();
    semester = ORDINAL_WORDS[word] ?? null;
  }
  if (semester !== null && (semester < 1 || semester > MAX_SEMESTER)) semester = null;

  const about = `${profile?.course || ''} ${profile?.department || ''}`;
  let level: Level | null = null;
  if (/\b(?:PG|M\.?\s?Tech|M\.?\s?E|MCA|MBA|M\.?\s?Sc|M\.?\s?A|M\.?\s?Com|Ph\.?\s?D)\b/i.test(about)) level = 'PG';
  else if (/\b(?:UG|B\.?\s?Tech|B\.?\s?E|BCA|BBA|B\.?\s?Sc|B\.?\s?A|B\.?\s?Com)\b/i.test(about)) level = 'UG';

  return { semester, level };
}

/**
 * How an entry relates to the student:
 *  - 'everyone': names no group
 *  - 'yours':    names the student's group
 *  - 'others':   names only other groups
 *  - 'unknown':  names groups, but the student's semester is not set
 */
export type CohortMatch = 'everyone' | 'yours' | 'others' | 'unknown';

export function cohortMatch(entry: { title: string }, student?: StudentCohort | null): CohortMatch {
  const groups = parseCohortGroups(entry.title);
  if (!groups) return 'everyone';
  if (!student || student.semester === null) return 'unknown';
  const mine = groups.some(
    g =>
      g.semester === student.semester &&
      (g.level === null || student.level === null || g.level === student.level)
  );
  return mine ? 'yours' : 'others';
}

/** Whether a calendar entry changes this student's schedule. */
export function entryAppliesToStudent(
  entry: { title: string },
  student?: StudentCohort | null
): boolean {
  const m = cohortMatch(entry, student);
  return m === 'everyone' || m === 'yours';
}

/** Whether any entry names a group, i.e. the student's semester matters. */
export function calendarNamesGroups(entries: Array<{ title: string }>): boolean {
  return entries.some(e => parseCohortGroups(e.title) !== null);
}

/**
 * The semesters a calendar is written for, read from the groups it names one
 * by one ("UG-S3, S5, S7 and PG S3", "(PG S1)"): e.g. [1, 3, 5, 7] for an odd
 * semester calendar. Broad groups that span both halves of the year ("First
 * Years" = 1-2, "Higher Semesters" = 3+) don't count. Null when the calendar
 * names no such groups or names both odd and even semesters.
 */
export function calendarSemesters(entries: Array<{ title: string }>): number[] | null {
  const found = new Set<number>();
  for (const e of entries) {
    const groups = parseCohortGroups(e.title);
    if (!groups) continue;
    const parities = new Set(groups.map(g => g.semester % 2));
    if (parities.size !== 1) continue;
    groups.forEach(g => found.add(g.semester));
  }
  if (found.size === 0) return null;
  const list = [...found].sort((a, b) => a - b);
  return new Set(list.map(n => n % 2)).size === 1 ? list : null;
}

/**
 * The calendar's semesters when the student's semester is not one of its
 * kind (Semester 6 with an odd-semester calendar): its term dates are not the
 * student's. Null when they fit or either side is unknown.
 */
export function semesterNotInCalendar(
  entries: Array<{ title: string }>,
  student?: StudentCohort | null
): number[] | null {
  if (!student || student.semester === null) return null;
  const sems = calendarSemesters(entries);
  if (!sems) return null;
  return sems[0] % 2 === student.semester % 2 ? null : sems;
}
