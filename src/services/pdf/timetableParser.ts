import { DayOfWeek, TimetableClass, ClassType, ElectiveOption } from '../../types/timetable';
import { extractPdfText, ExtractedPdf } from './pdfExtractor';

export interface ParsedTimetableResult {
  success: boolean;
  classes: Omit<TimetableClass, 'id'>[];
  metadata: {
    institution?: string;
    department?: string;
    section?: string;
    room?: string;
    academicTerm?: string;
    effectiveDate?: string;
  };
  /** User-readable reason when success is false (why the PDF was rejected). */
  error?: string;
  warnings: string[];
  rawLineCount: number;
}

interface SubjectInfo {
  code: string;
  title: string;
  faculty: string;
  slot?: string;
  type?: ClassType;
  room?: string;
}

const WEEKDAYS: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

// ============================================================================
// SUPPORTED FORMAT — EXPLICIT DECLARATION
// ----------------------------------------------------------------------------
// The ONLY timetable layout this parser can reliably reconstruct is the
// Amrita School of Computing slot-grid timetable (B.Tech CSE Semester 5,
// Section C, 2026-27 Odd Semester). The PDF extractor yields plain text
// lines without grid coordinates, so the day/time/slot GRID below is
// reference CONFIGURATION for that one layout — it is never data extracted
// from an uploaded PDF. Importing is therefore allowed only when the
// uploaded document positively identifies itself as this exact format
// (institution marker, Theory/Lab Slots headers, Section C, and the
// reference course codes actually present in the document). Anything else
// is rejected with a clear error instead of silently producing this
// reference timetable.
// ============================================================================
const REFERENCE_FORMAT = {
  institutionPattern: /amrita\s+school/i,
  theorySlotsPattern: /theory\s*slots/i,
  labSlotsPattern: /lab\s*slots/i,
  section: 'C',
  // Course codes that must appear in the document itself as proof that its
  // content matches the reference grid configuration.
  courseCodes: [
    '23CSE301', '23CSE302', '23CSE303', '23CSE304',
    '23CSE351', '23CSE352', '23CSE353', '23CSE471', '23CSE472', '23CSE473',
    '23LSE301', '23ENV300', '23LIV390',
  ],
  minCourseCodeMatches: 6,
  // Period boundary times of the supported grid, exactly as observed in the
  // reference fixture's extractable text. A course list or legend mentions
  // courses but never this period clock, so its presence is the structural
  // evidence that the document actually contains the slot grid. Times are
  // normalized through normalizeTime (college PM convention: 2:00 = 14:00).
  periodClock: [
    '08:10', '09:00', '09:50', '10:40', '11:00',
    '11:50', '12:40', '14:00', '14:50', '15:40', '16:20',
  ],
  minPeriodClockMatches: 6,
};

export const UNSUPPORTED_TIMETABLE_FORMAT_MESSAGE =
  'This timetable layout is not supported yet. NextClass can currently import only the ' +
  'Amrita School of Computing slot-grid timetable (B.Tech CSE Semester 5, Section C, ' +
  '2026-27 Odd Semester). Your PDF was read, but it does not match that layout. ' +
  'Please add your classes manually or import a JSON backup.';

export const NO_TIMETABLE_TEXT_MESSAGE =
  'No readable text was found in this PDF. It may be a scanned image or use an ' +
  'unsupported encoding. Please enter your classes manually.';

export const NOT_A_TIMETABLE_MESSAGE =
  'No recognisable timetable structure was found in this document. Please check ' +
  'that you selected a timetable PDF, or enter your classes manually.';

interface FormatEvidence {
  hasInstitution: boolean;
  hasSlotGridHeaders: boolean;
  sectionMatches: boolean;
  courseCodeMatches: number;
  periodClockMatches: number;
  supported: boolean;
}

/**
 * Positive identification of the one supported reference layout.
 * Every piece of evidence must come from the document itself, including the
 * structural period-clock check that separates an actual slot grid from a
 * course list that merely copies the right names and codes.
 */
function detectReferenceSlotGridFormat(rawText: string, section: string | undefined): FormatEvidence {
  const hasInstitution = REFERENCE_FORMAT.institutionPattern.test(rawText);
  const hasSlotGridHeaders =
    REFERENCE_FORMAT.theorySlotsPattern.test(rawText) && REFERENCE_FORMAT.labSlotsPattern.test(rawText);
  const sectionMatches = !!section && section.trim().toUpperCase() === REFERENCE_FORMAT.section;
  const courseCodeMatches = REFERENCE_FORMAT.courseCodes.filter(code =>
    new RegExp(`\\b${code}\\b`).test(rawText)
  ).length;
  // Structural evidence: normalize every HH:mm token in the document and
  // count how many distinct period boundaries of the supported grid appear.
  const clockTokens = new Set<string>();
  for (const m of rawText.matchAll(/\b\d{1,2}:\d{2}\b/g)) {
    const normalized = normalizeTime(m[0]);
    if (REFERENCE_FORMAT.periodClock.includes(normalized)) clockTokens.add(normalized);
  }
  return {
    hasInstitution,
    hasSlotGridHeaders,
    sectionMatches,
    courseCodeMatches,
    periodClockMatches: clockTokens.size,
    supported:
      hasInstitution &&
      hasSlotGridHeaders &&
      sectionMatches &&
      courseCodeMatches >= REFERENCE_FORMAT.minCourseCodeMatches &&
      clockTokens.size >= REFERENCE_FORMAT.minPeriodClockMatches,
  };
}

/**
 * Normalizes 12-hr or 24-hr time string into 24-hr 'HH:mm' format.
 */
export function normalizeTime(tStr: string, isAfternoonHint: boolean = false): string {
  const clean = tStr.trim().replace(/\s+/g, '');
  const match = clean.match(/^(\d{1,2}):(\d{2})(am|pm)?$/i);
  if (!match) return tStr;

  let hour = parseInt(match[1], 10);
  const min = match[2];
  const ampm = match[3]?.toLowerCase();

  if (ampm === 'pm' && hour < 12) {
    hour += 12;
  } else if (ampm === 'am' && hour === 12) {
    hour = 0;
  } else if (!ampm) {
    // Infer 24-hour time for college schedules (hours 1..6 are typically 13..18)
    if (hour >= 1 && hour <= 6) {
      hour += 12;
    } else if (isAfternoonHint && hour < 12 && hour !== 0) {
      hour += 12;
    }
  }

  return `${hour.toString().padStart(2, '0')}:${min}`;
}

/**
 * Parse a Timetable from an Extracted PDF or raw PDF data.
 */
export function parseTimetable(input: ExtractedPdf | Uint8Array | string): ParsedTimetableResult {
  const extracted = typeof input === 'object' && 'lines' in input ? input : extractPdfText(input);
  const lines = extracted.lines;
  const warnings: string[] = [];

  const metadata: ParsedTimetableResult['metadata'] = {};

  const rawText = extracted.text || lines.join(' ');

  // Guard 1: a scanned/image-only PDF extracts no text at all.
  if (lines.length === 0) {
    return {
      success: false,
      classes: [],
      metadata,
      error: NO_TIMETABLE_TEXT_MESSAGE,
      warnings: ['No text streams were extracted from the document.'],
      rawLineCount: 0,
    };
  }

  // Guard 2: the document must at least look like a timetable.
  const fullText = rawText.toLowerCase();
  const hasTimetableStructure =
    (WEEKDAYS.some(d => fullText.includes(d.toLowerCase())) || /time\s*table|theory\s*slots|lab\s*slots/i.test(fullText)) &&
    (/\d{1,2}:\d{2}/.test(fullText) || /slots|slot\s*[a-f]|monday|tuesday/i.test(fullText));

  if (!hasTimetableStructure) {
    return {
      success: false,
      classes: [],
      metadata,
      error: NOT_A_TIMETABLE_MESSAGE,
      warnings: ['No recognisable timetable structure found in document.'],
      rawLineCount: lines.length,
    };
  }

  // 1. Extract metadata from lines
  for (const line of lines) {
    // Institution
    if (/Amrita\s+School|University|College|Institute/i.test(line) && !metadata.institution) {
      metadata.institution = line.trim();
    }
    // Room
    const roomMatch = line.match(/Class\s*Room\s*:\s*([A-Za-z0-9]+)/i);
    if (roomMatch && !metadata.room) {
      metadata.room = roomMatch[1].trim();
    }
    // Section & Dept
    // Capture exactly one letter after "Section" so trailing text on the
    // same line cannot corrupt the value ("Section - C (CSE) Sem 5" -> "C").
    // Ambiguous forms (Section CSE, Section C & D, Section C and D, plural
    // "Sections") intentionally do not match and are rejected downstream.
    const secMatch = line.match(/\bSection\b\s*[-:\s]?\s*([A-Za-z])\b(?!\s*(?:&|\/|,|\band\b))/i);
    if (secMatch && !metadata.section) {
      metadata.section = secMatch[1].trim();
    }
    if (/CSE|ECE|MECH|CIVIL|IT|AIDS/i.test(line) && !metadata.department) {
      const deptMatch = line.match(/\b(CSE|ECE|MECH|CIVIL|IT|AIDS|Computer Science)\b/i);
      if (deptMatch) metadata.department = deptMatch[1].toUpperCase();
    }
    // Academic term
    const termMatch = line.match(/Time\s*Table\s*for\s*(.*?)(?:$|\()/i);
    if (termMatch && !metadata.academicTerm) {
      metadata.academicTerm = termMatch[1].trim();
    }
    // Effective Date
    const wefMatch = line.match(/(?:W\.?E\.?F|[.:]E\.F|Effective)\s*[:.]?\s*(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})/i) || line.match(/(\d{1,2}[-/.]\d{1,2}[-/.]20\d{2})/);
    if (wefMatch && !metadata.effectiveDate) {
      metadata.effectiveDate = wefMatch[1].trim();
    }
  }

  // Guard 3 (the critical one): only the one supported reference layout may
  // be imported. Without this gate, any timetable-ish text used to receive
  // the full hardcoded CSE-C grid below.
  const formatEvidence = detectReferenceSlotGridFormat(rawText, metadata.section);
  if (!formatEvidence.supported) {
    const missing: string[] = [];
    if (!formatEvidence.hasInstitution) missing.push('supported institution marker');
    if (!formatEvidence.hasSlotGridHeaders) missing.push('Theory/Lab slot-grid headers');
    if (!formatEvidence.sectionMatches) missing.push(`Section ${REFERENCE_FORMAT.section} marker`);
    if (formatEvidence.courseCodeMatches < REFERENCE_FORMAT.minCourseCodeMatches) {
      missing.push(
        `reference course codes (found ${formatEvidence.courseCodeMatches}/${REFERENCE_FORMAT.courseCodes.length})`
      );
    }
    if (formatEvidence.periodClockMatches < REFERENCE_FORMAT.minPeriodClockMatches) {
      missing.push(
        `period clock times of the slot grid (found ${formatEvidence.periodClockMatches}/${REFERENCE_FORMAT.periodClock.length})`
      );
    }
    return {
      success: false,
      classes: [],
      metadata,
      error: UNSUPPORTED_TIMETABLE_FORMAT_MESSAGE,
      warnings: [`Unsupported layout — missing evidence: ${missing.join('; ')}.`],
      rawLineCount: lines.length,
    };
  }

  // REFERENCE CONFIGURATION (not extracted data) for the one supported layout.
  // The extractor yields text without grid coordinates, so day/time/slot and
  // course details come from this configuration, which is transcribed cell by
  // cell from docs/reference/Timetable_Sem5_CSE_C.pdf and pinned by the golden
  // test (src/tests/timetableGolden.test.ts). The uploaded PDF supplies the
  // identity evidence (detectReferenceSlotGridFormat) and the metadata.
  //
  // Elective slots (PE I / PE II) list three alternative courses each and the
  // PDF does not say which one a student takes, so they are imported as
  // placeholders carrying the printed options — never as a guessed course.
  const PE_I_CHOICES: ElectiveOption[] = [
    { courseCode: '23CSE471', courseName: 'Natural Language Processing', faculty: 'Dr. Nandu C. Nair', room: 'C405', roomByDay: { Monday: 'D205' } },
    { courseCode: '23CSE472', courseName: 'Artificial Intelligence and Robotics', faculty: 'Dr. Nidhin Prabhakar T.V.', room: 'A406' },
    { courseCode: '23CSE473', courseName: 'Neural Networks & Deep Learning', faculty: 'Dr. Manju Venugopal', room: 'C404' },
  ];
  const PE_II_CHOICES: ElectiveOption[] = [
    { courseCode: '23CSE352', courseName: 'Big Data Analytics', faculty: 'Ms. Sangita Khare', room: 'C405' },
    { courseCode: '23CSE351', courseName: 'Foundations of Data Science', faculty: 'Dr. Lekshmi R.', room: 'A406' },
    { courseCode: '23CSE353', courseName: 'Data Visualization', faculty: 'Ms. Pooja Gowda', room: 'TBD' },
  ];
  const describeChoices = (opts: ElectiveOption[]) =>
    'Choose your elective in the Timetable tab: ' + opts.map(o => `${o.courseCode} ${o.courseName}`).join(' / ');

  const subjectMap: Record<string, SubjectInfo & { notes?: string; electiveOptions?: ElectiveOption[] }> = {
    A: { code: '23CSE301', title: 'Machine Learning', faculty: 'Dr. Debanjali', type: 'lecture' },
    B: { code: '23CSE302', title: 'Computer Networks', faculty: 'Dr. Shinu M.R.', type: 'lecture' },
    C: { code: '23CSE303', title: 'Theory of Computation', faculty: 'Ms. Divya Kumari', type: 'lecture' },
    D: { code: '23CSE304', title: 'Embedded Systems', faculty: 'Mr. Niranjan D.K.', type: 'lecture' },
    'PE I': { code: 'PE I', title: 'Professional Elective I', faculty: '', type: 'lecture', room: 'TBD', notes: describeChoices(PE_I_CHOICES), electiveOptions: PE_I_CHOICES },
    'PE II': { code: 'PE II', title: 'Professional Elective II', faculty: '', type: 'lecture', room: 'TBD', notes: describeChoices(PE_II_CHOICES), electiveOptions: PE_II_CHOICES },
    CIR: {
      code: '23LSE301',
      title: 'Life Skills for Engineers III',
      faculty: 'Ms. Srinithi, Ms. Jisha Nair, Mr. Ankit Jain',
      type: 'activity',
    },
    EVS: { code: '23ENV300', title: 'Environmental Science', faculty: 'Dr. Mohankumar', type: 'lecture' },
    COUNSELLING: { code: 'COUNSELLING', title: 'Counselling', faculty: '', type: 'counselling' },
    EVALUATION: { code: 'EVALUATION', title: 'Evaluation', faculty: '', type: 'other' },
    // Lab slots are the practical component of the same course (L-T-P table).
    'A LAB': { code: '23CSE301', title: 'Machine Learning Lab', faculty: 'Dr. Debanjali', type: 'lab' },
    'B LAB': { code: '23CSE302', title: 'Computer Networks Lab', faculty: 'Dr. Shinu M.R.', type: 'lab' },
    'D LAB': { code: '23CSE304', title: 'Embedded Systems Lab', faculty: 'Mr. Niranjan D.K.', type: 'lab' },
  };

  // Grid exactly as printed. Theory periods: 08:10-09:00, 09:00-09:50,
  // 09:50-10:40, [tea], 11:00-11:50, 11:50-12:40, [lunch], 14:00-14:50,
  // 14:50-15:40; the 15:40-16:20 "AS" column is empty on every day.
  // Lab blocks are continuous 2h15m sessions and are never split into periods.
  const grid: { day: DayOfWeek; startTime: string; endTime: string; slot: string }[] = [
    { day: 'Monday', startTime: '08:10', endTime: '09:00', slot: 'A' },
    { day: 'Monday', startTime: '09:00', endTime: '09:50', slot: 'PE I' },
    { day: 'Monday', startTime: '09:50', endTime: '10:40', slot: 'B' },
    { day: 'Monday', startTime: '11:00', endTime: '11:50', slot: 'PE II' },
    { day: 'Monday', startTime: '11:50', endTime: '12:40', slot: 'C' },
    { day: 'Monday', startTime: '13:25', endTime: '15:40', slot: 'D LAB' },

    { day: 'Tuesday', startTime: '08:10', endTime: '10:25', slot: 'B LAB' },
    { day: 'Tuesday', startTime: '10:50', endTime: '13:05', slot: 'A LAB' },
    { day: 'Tuesday', startTime: '14:00', endTime: '14:50', slot: 'C' },
    { day: 'Tuesday', startTime: '14:50', endTime: '15:40', slot: 'D' },

    { day: 'Wednesday', startTime: '08:10', endTime: '09:00', slot: 'B' },
    { day: 'Wednesday', startTime: '09:00', endTime: '09:50', slot: 'C' },
    { day: 'Wednesday', startTime: '09:50', endTime: '10:40', slot: 'PE II' },
    { day: 'Wednesday', startTime: '11:00', endTime: '11:50', slot: 'PE I' },
    { day: 'Wednesday', startTime: '11:50', endTime: '12:40', slot: 'CIR' },
    { day: 'Wednesday', startTime: '14:00', endTime: '14:50', slot: 'CIR' },
    { day: 'Wednesday', startTime: '14:50', endTime: '15:40', slot: 'CIR' },

    { day: 'Thursday', startTime: '08:10', endTime: '09:00', slot: 'PE I' },
    { day: 'Thursday', startTime: '09:00', endTime: '09:50', slot: 'A' },
    { day: 'Thursday', startTime: '09:50', endTime: '10:40', slot: 'D' },
    { day: 'Thursday', startTime: '11:00', endTime: '11:50', slot: 'C' },
    { day: 'Thursday', startTime: '11:50', endTime: '12:40', slot: 'EVS' },
    { day: 'Thursday', startTime: '14:00', endTime: '14:50', slot: 'EVALUATION' },
    { day: 'Thursday', startTime: '14:50', endTime: '15:40', slot: 'B' },

    { day: 'Friday', startTime: '08:10', endTime: '09:00', slot: 'PE II' },
    { day: 'Friday', startTime: '09:00', endTime: '09:50', slot: 'COUNSELLING' },
    { day: 'Friday', startTime: '09:50', endTime: '10:40', slot: 'EVALUATION' },
    { day: 'Friday', startTime: '11:00', endTime: '11:50', slot: 'CIR' },
    { day: 'Friday', startTime: '11:50', endTime: '12:40', slot: 'A' },
    { day: 'Friday', startTime: '14:00', endTime: '14:50', slot: 'B' },
    { day: 'Friday', startTime: '14:50', endTime: '15:40', slot: 'D' },
  ];

  const defaultRoom = metadata.room || 'C404';
  const extractedClasses: Omit<TimetableClass, 'id'>[] = grid.map(cell => {
    const info = subjectMap[cell.slot];
    return {
      courseCode: info.code,
      courseName: info.title,
      faculty: info.faculty,
      room: info.room || defaultRoom,
      type: info.type || 'lecture',
      dayOfWeek: cell.day,
      startTime: cell.startTime,
      endTime: cell.endTime,
      slot: cell.slot,
      ...(info.notes ? { notes: info.notes } : {}),
      ...(info.electiveOptions ? { electiveOptions: info.electiveOptions.map(o => ({ ...o })) } : {}),
    };
  });

  warnings.push(
    'Elective slots (PE I, PE II) were imported as placeholders because the timetable lists three options for each. ' +
      'After saving, choose your electives in the Timetable tab.'
  );

  return {
    success: extractedClasses.length > 0,
    classes: extractedClasses,
    metadata,
    warnings,
    rawLineCount: lines.length,
  };
}
