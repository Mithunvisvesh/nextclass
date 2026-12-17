import { DropdownOption } from './components/common/DropdownSelect';

/**
 * Choices for the profile form (onboarding and Settings). They are lists to
 * pick from, not defaults: every field starts empty until the student picks.
 */

export const DEPARTMENT_OPTIONS: DropdownOption[] = [
  { label: 'Computer Science & Engineering', value: 'Computer Science & Engineering', description: 'CSE' },
  { label: 'Electronics & Communication', value: 'Electronics & Communication', description: 'ECE' },
  { label: 'Mechanical Engineering', value: 'Mechanical Engineering', description: 'ME' },
  { label: 'Civil Engineering', value: 'Civil Engineering', description: 'CE' },
  { label: 'Information Technology', value: 'Information Technology', description: 'IT' },
  { label: 'Artificial Intelligence & Data Science', value: 'Artificial Intelligence & Data Science', description: 'AI & DS' },
  { label: 'Electrical & Electronics', value: 'Electrical & Electronics', description: 'EEE' },
  { label: 'General / Other Sciences', value: 'General / Other Sciences' },
];

export const SEMESTER_OPTIONS: DropdownOption[] = Array.from({ length: 10 }, (_, i) => ({
  label: `Semester ${i + 1}`,
  value: `Semester ${i + 1}`,
}));

export const SECTION_OPTIONS: DropdownOption[] = 'ABCDEFGH'.split('').map(l => ({
  label: `Section ${l}`,
  value: `Section ${l}`,
}));

/**
 * Academic years around `today`, e.g. in Dec 2026: 2025–26, 2026–27 (odd and
 * even semester), 2027–28. A year is taken to start in June.
 */
export function academicYearOptions(today: Date = new Date()): DropdownOption[] {
  const start = today.getMonth() >= 5 ? today.getFullYear() : today.getFullYear() - 1;
  const name = (y: number) => `${y}–${String((y + 1) % 100).padStart(2, '0')}`;
  return [
    { label: name(start - 1), value: name(start - 1) },
    { label: `${name(start)} (Odd Semester)`, value: name(start) },
    { label: `${name(start)} (Even Semester)`, value: `${name(start)} Even` },
    { label: name(start + 1), value: name(start + 1) },
  ];
}

/** Keeps a saved value selectable even when it is not in the list (e.g. an
 *  older academic year), so opening the form never blanks it. */
export function withSavedValue(options: DropdownOption[], value: string): DropdownOption[] {
  if (!value || options.some(o => o.value === value)) return options;
  return [{ label: value, value }, ...options];
}

/** "5" -> "Semester 5"; "Semester 5" and "" stay as they are. */
export function withPrefix(prefix: string, value?: string): string {
  const v = (value || '').trim();
  if (!v) return '';
  return v.toLowerCase().startsWith(prefix.toLowerCase()) ? v : `${prefix} ${v}`;
}

/**
 * A note when the semester and the academic year's half disagree
 * ("Semester 6" with "2026–27 (Odd Semester)"). Only for the year values
 * offered above: "YYYY–YY" is the odd half, "YYYY–YY Even" the even half.
 */
export function semesterTermMismatch(semester: string, academicYear: string): string | null {
  const n = Number((semester.match(/\d{1,2}/) || [])[0]);
  const m = academicYear.match(/^(\d{4}–\d{2})( Even)?$/);
  if (!n || !m) return null;
  const evenYear = !!m[2];
  if ((n % 2 === 0) === evenYear) return null;
  return `Semester ${n} falls in the ${n % 2 === 0 ? 'even' : 'odd'} half of the year, but ${m[1]} (${
    evenYear ? 'Even' : 'Odd'
  } Semester) is picked. Check both.`;
}
