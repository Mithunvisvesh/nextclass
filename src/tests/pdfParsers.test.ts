import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { extractPdfText, parseCMap, unescapePdfString } from '../services/pdf/pdfExtractor';
import { parseTimetable, normalizeTime } from '../services/pdf/timetableParser';
import {
  parseAcademicCalendar,
  parseDateToIso,
  categorizeEvent,
  extractVacationRange,
} from '../services/pdf/calendarParser';

describe('PDF Parsers & Domain Extraction', () => {
  const timetablePdfPath = path.resolve(process.cwd(), 'docs/reference/Timetable_Sem5_CSE_C.pdf');
  const calendarPdfPath = path.resolve(process.cwd(), 'docs/reference/Academic_Calendar_2026_27_Odd.pdf');

  // =========================================================================
  // GROUP A: SYNTHETIC UNIT TESTS
  // =========================================================================
  describe('Group A: Synthetic Unit Tests', () => {
    it('A1: unescapes PDF string literals (parentheses, backslashes, octal codes)', () => {
      const raw = 'Hello\\ \\(World\\)\\nTest\\101';
      const codes = unescapePdfString(raw);
      const str = String.fromCharCode(...codes);
      expect(str).toContain('Hello (World)');
      expect(str).toContain('TestA'); // \101 octal is 65 ('A')
    });

    it('A2: parses ToUnicode CMaps with beginbfrange and beginbfchar lookup tables', () => {
      const cmapStr = `
        beginbfchar
        <0001> <0020>
        endbfchar
        beginbfrange
        <0013> <0015> <0030>
        <0021> <0022> <0041>
        endbfrange
      `;
      const map = parseCMap(cmapStr);
      expect(map.get(0x01)).toBe(' ');
      expect(map.get(0x13)).toBe('0');
      expect(map.get(0x14)).toBe('1');
      expect(map.get(0x15)).toBe('2');
      expect(map.get(0x21)).toBe('A');
      expect(map.get(0x22)).toBe('B');
    });

    it('A3: throws descriptive error on non-PDF input', () => {
      expect(() => extractPdfText('This is not a pdf file')).toThrow(
        'Invalid PDF format: %PDF header not found.'
      );
    });

    it('A4: normalizes 12-hour and 24-hour time strings', () => {
      expect(normalizeTime('8:10')).toBe('08:10');
      expect(normalizeTime('9:00')).toBe('09:00');
      expect(normalizeTime('1:25', true)).toBe('13:25');
      expect(normalizeTime('2:00', true)).toBe('14:00');
      expect(normalizeTime('03:40 PM')).toBe('15:40');
    });

    it('A5: parses dates into ISO format YYYY-MM-DD', () => {
      expect(parseDateToIso('01-Jul', 2026)).toBe('2026-07-01');
      expect(parseDateToIso('14-Sep', 2026)).toBe('2026-09-14');
      expect(parseDateToIso('02-Oct', 2026)).toBe('2026-10-02');
      expect(parseDateToIso('25-Dec', 2026)).toBe('2026-12-25');
      expect(parseDateToIso('2026-09-21')).toBe('2026-09-21');
    });

    it('A6: categorizes calendar events into domain types', () => {
      // Holidays
      expect(categorizeEvent('Independence day (Holiday)').type).toBe('holiday');
      expect(categorizeEvent('Gandhi Jayanti (Holiday)').type).toBe('holiday');
      expect(categorizeEvent('Any Day', true).type).toBe('holiday');

      // Exams
      expect(categorizeEvent('Commencement of mid semester exam').type).toBe('exam');
      expect(categorizeEvent('Commencement of End Semester Exam').type).toBe('exam');
      expect(categorizeEvent('Missed mid term exam for UG-S1 and PG-S1').type).toBe('exam');
      // Not exams: these only mention marks, arrears or an "evaluation scheme"
      expect(categorizeEvent('Entry of mid semester marks for UG-S3 in Shikshak').type).toBe('other');
      expect(categorizeEvent('Submission of Arrear report by the advisors').type).toBe('other');
      expect(categorizeEvent('Course Committee meeting (discussion of course plan and evaluation scheme)').type).toBe('other');

      // Vacations
      expect(categorizeEvent('Commencement of vacation for Higher Semesters').type).toBe('vacation');

      // Working Days
      expect(categorizeEvent('Instruction Day 4').type).toBe('working_day');
    });

    it('A7: recognizes Special Timetables and maps sourceWeekday', () => {
      const fridaySpec = categorizeEvent('Friday Timetable for all');
      expect(fridaySpec.type).toBe('special_timetable');
      expect(fridaySpec.sourceDay).toBe('Friday');

      const mondaySpec = categorizeEvent('Monday Timetable for all');
      expect(mondaySpec.type).toBe('special_timetable');
      expect(mondaySpec.sourceDay).toBe('Monday');

      const tuesdaySpec = categorizeEvent('Tuesday Timetable for all');
      expect(tuesdaySpec.type).toBe('special_timetable');
      expect(tuesdaySpec.sourceDay).toBe('Tuesday');
    });

    it('A8: handles arbitrary text without timetable structure gracefully without crashing', () => {
      const res = parseTimetable({
        lines: ['Hello world', 'No timetable structure here'],
        text: 'Hello world',
        pageCount: 1,
        rawStreamsCount: 1,
      });
      expect(res.success).toBe(false);
      expect(res.classes).toHaveLength(0);
    });

    it('A9: handles arbitrary text without calendar dates gracefully without crashing', () => {
      const res = parseAcademicCalendar({
        lines: ['Just some notes', 'No dates anywhere'],
        text: 'Just some notes',
        pageCount: 1,
        rawStreamsCount: 1,
      });
      expect(res.success).toBe(false);
      expect(res.entries).toHaveLength(0);
    });

    it('A10: extracts vacation ranges only when the text provides both endpoints', () => {
      // "to" phrasing
      expect(extractVacationRange('Winter Vacation 24-Dec to 02-Jan', 2026)).toEqual({
        startDate: '2026-12-24',
        endDate: '2027-01-02',
      });
      // En-dash phrasing
      expect(extractVacationRange('Break 24-Dec – 31-Dec', 2026)).toEqual({
        startDate: '2026-12-24',
        endDate: '2026-12-31',
      });
      // Explicit years win
      expect(extractVacationRange('Vacation 24-Dec-2026 to 02-Jan-2027', 2020)).toEqual({
        startDate: '2026-12-24',
        endDate: '2027-01-02',
      });
      // Same-year range in the first half of a calendar year
      expect(extractVacationRange('Vacation 05-Jan to 20-Jan', 2026)).toEqual({
        startDate: '2027-01-05',
        endDate: '2027-01-20',
      });

      // No second endpoint → no invented end date
      expect(extractVacationRange('Commencement of vacation for Higher Semesters', 2026)).toBeNull();
      expect(extractVacationRange('Vacation upto 02-Jan', 2026)).toBeNull();
      expect(extractVacationRange('Vacation', 2026)).toBeNull();
    });

    it('A11: turns vacation rows with explicit ranges into multi-day entries', () => {
      const res = parseAcademicCalendar({
        lines: ['24-Dec', 'Winter Vacation 24-Dec to 02-Jan', 'H'],
        text: '24-Dec Winter Vacation 24-Dec to 02-Jan',
        pageCount: 1,
        rawStreamsCount: 1,
      });
      expect(res.success).toBe(true);
      expect(res.entries).toHaveLength(1);
      expect(res.entries[0].type).toBe('vacation');
      expect(res.entries[0].startDate).toBe('2026-12-24');
      expect(res.entries[0].endDate).toBe('2027-01-02');
    });

    it('A12: keeps vacation rows without range evidence as single-date entries', () => {
      const res = parseAcademicCalendar({
        lines: ['31-Dec', 'Commencement of vacation for Higher Semesters'],
        text: '31-Dec Commencement of vacation for Higher Semesters',
        pageCount: 1,
        rawStreamsCount: 1,
      });
      expect(res.entries).toHaveLength(1);
      expect(res.entries[0].type).toBe('vacation');
      expect(res.entries[0].startDate).toBeUndefined();
      expect(res.entries[0].endDate).toBeUndefined();
    });

    it('A13: rejects impossible calendar dates in vacation ranges', () => {
      // Impossible days of month / nonexistent dates build invalid ISO strings
      expect(extractVacationRange('Vacation 32-Dec to 05-Jan', 2026)).toBeNull();
      expect(extractVacationRange('Break 31-Apr to 02-May', 2026)).toBeNull();
      expect(extractVacationRange('Break 00-Jan to 05-Jan', 2026)).toBeNull();

      // Valid cross-year ranges still resolve through the new guard
      expect(extractVacationRange('Break 29-Dec to 03-Jan', 2026)).toEqual({
        startDate: '2026-12-29',
        endDate: '2027-01-03',
      });
      expect(extractVacationRange('Vacation 24-Dec to 02-Jan', 2026)).toEqual({
        startDate: '2026-12-24',
        endDate: '2027-01-02',
      });
    });

    // ---------------------------------------------------------------------
    // Timetable format gating (Phase 2): parser-level synthetic text
    // fixtures. These verify parser LOGIC on ExtractedPdf input; physical
    // PDF extraction is covered by the real-PDF Group B tests below.
    // ---------------------------------------------------------------------
    it('A14: rejects a timetable-like document from an unsupported university without falling back to the reference grid', () => {
      const res = parseTimetable({
        lines: [
          'Springfield Institute of Technology',
          'Section - B',
          'Monday Tuesday Wednesday Thursday Friday',
          'CS101 Intro to Programming 08:00 - 08:50 Room 101',
          'MA201 Linear Algebra 09:00 - 09:50 Room 214',
          'PH105 Physics Lab 10:00 - 11:50 Lab 3',
        ],
        text: 'Springfield Institute of Technology Section - B Monday Tuesday CS101 08:00 - 08:50 MA201 09:00 - 09:50',
        pageCount: 1,
        rawStreamsCount: 1,
      });
      expect(res.success).toBe(false);
      expect(res.classes).toHaveLength(0);
      expect(res.error).toContain('not supported');
      // The hardcoded reference timetable must never leak into results
      expect(res.classes.some(c => c.courseCode.startsWith('23CSE'))).toBe(false);
    });

    it('A15: rejects a same-university timetable for a different section', () => {
      const res = parseTimetable({
        lines: [
          'Amrita School of Computing, Bengaluru',
          'Time Table for B.Tech CSE Semester 5 Section - A',
          'Theory Slots Lab Slots',
          '23CSE301 Machine Learning Dr. Debanjali',
          '23CSE302 Computer Networks Dr. Shinu M.R.',
          '23CSE303 Theory of Computation',
          '23CSE304 Embedded Systems',
          '23CSE352 Neural Networks',
          '23CSE472 Natural Language Processing',
          '23LSE301 Life Skills',
          'Monday 08:10 - 09:00',
        ],
        text: 'Amrita School of Computing Theory Slots Lab Slots Section - A 23CSE301 23CSE302 23CSE303 23CSE304 23CSE352 23CSE472 23LSE301 Monday 08:10 - 09:00',
        pageCount: 1,
        rawStreamsCount: 1,
      });
      // Content looks Amrita-like, but it is Section A, not the supported
      // Section C reference layout — must be rejected, not imported as C.
      expect(res.success).toBe(false);
      expect(res.classes).toHaveLength(0);
      expect(res.error).toContain('not supported');
      expect(res.warnings.join(' ')).toContain('Section C marker');
    });

    it('A16: rejects Amrita markers when the reference course codes are absent from the document', () => {
      const res = parseTimetable({
        lines: [
          'Amrita School of Computing, Bengaluru',
          'Time Table for Semester 5 Section - C',
          'Theory Slots Lab Slots',
          'CS500 Unknown Course',
          'EV999 Another Course',
          'Monday 08:10 - 09:00 Tuesday 09:00 - 09:50',
        ],
        text: 'Amrita School of Computing Theory Slots Lab Slots Section - C CS500 EV999 Monday 08:10 - 09:00',
        pageCount: 1,
        rawStreamsCount: 1,
      });
      // Section C + slot headers, but the document does not contain the
      // reference courses — configuration cannot be verified against it.
      expect(res.success).toBe(false);
      expect(res.classes).toHaveLength(0);
      expect(res.error).toContain('not supported');
      expect(res.warnings.join(' ')).toContain('reference course codes');
    });

    it('A17: rejects a text-free extraction (scanned/image-only PDF shape) with a clear reason', () => {
      const res = parseTimetable({
        lines: [],
        text: '',
        pageCount: 2,
        rawStreamsCount: 3,
      });
      expect(res.success).toBe(false);
      expect(res.classes).toHaveLength(0);
      expect(res.error).toContain('No readable text');
    });

    it('A18: rejects a codes-only list (bibliography/footer) even with eight reference codes', () => {
      const res = parseTimetable({
        lines: [
          'References and prerequisites, Monday office hours:',
          '23CSE301, 23CSE302, 23CSE303, 23CSE304, 23CSE352, 23CSE472, 23LSE301, 23ENV300',
        ],
        text: 'References 23CSE301 23CSE302 23CSE303 23CSE304 23CSE352 23CSE472 23LSE301 23ENV300 Monday',
        pageCount: 1,
        rawStreamsCount: 1,
      });
      expect(res.success).toBe(false);
      expect(res.classes).toHaveLength(0);
      expect(res.error).toContain('not supported');
      expect(res.classes.some(c => c.courseCode.startsWith('23CSE'))).toBe(false);
    });

    it('A19: rejects a marker-complete course legend that contains no actual slot grid', () => {
      // Demonstrated false positive from the adversarial review: all four
      // marker types present (institution, slot headers, Section C, codes)
      // but zero period-clock times — a course catalog page, not a timetable.
      const res = parseTimetable({
        lines: [
          'Amrita School of Computing, Bengaluru',
          'Course Catalog for B.Tech CSE Semester 5 Section - C',
          'Refer to Theory Slots and Lab Slots sections of the timetable.',
          '23CSE301 Machine Learning',
          '23CSE302 Computer Networks',
          '23CSE303 Theory of Computation',
          '23CSE304 Embedded Systems',
          '23CSE352 Neural Networks',
          '23CSE472 Natural Language Processing',
          'Monday',
        ],
        text: 'Amrita School of Computing Section - C Theory Slots Lab Slots 23CSE301 23CSE302 23CSE303 23CSE304 23CSE352 23CSE472 Monday',
        pageCount: 1,
        rawStreamsCount: 1,
      });
      expect(res.success).toBe(false);
      expect(res.classes).toHaveLength(0);
      expect(res.error).toContain('not supported');
      expect(res.warnings.join(' ')).toContain('period clock');
      expect(res.classes.some(c => c.courseCode.startsWith('23CSE'))).toBe(false);
    });

    it('A20: accepts unambiguous Section C phrasings and rejects ambiguous or wrong sections', () => {
      const buildDoc = (sectionLine: string) => ({
        lines: [
          'Amrita School of Computing, Bengaluru',
          sectionLine,
          'Theory Slots Lab Slots',
          '23CSE301 23CSE302 23CSE303 23CSE304 23CSE352 23CSE472 23LSE301',
          'Timetable periods 8:10 9:00 9:50 10:40 11:00 11:50 2:00 2:50',
        ],
        text: `Amrita School of Computing ${sectionLine} Theory Slots Lab Slots 23CSE301 23CSE302 23CSE303 23CSE304 23CSE352 23CSE472 23LSE301 8:10 9:00 9:50 10:40 11:00 11:50 2:00 2:50`,
        pageCount: 1,
        rawStreamsCount: 1,
      });

      // Unambiguous Section C forms are accepted
      for (const ok of ['SECTION C', 'Section - C', 'Section: C', 'Section C (CSE) Semester 5', 'Section - C Theory Slots apply']) {
        const res = parseTimetable(buildDoc(ok));
        expect(res.success, `"${ok}" should be accepted`).toBe(true);
        expect(res.classes.length, `"${ok}" classes`).toBeGreaterThan(0);
      }

      // Ambiguous or wrong sections are rejected, not guessed
      for (const bad of ['Section CSE', 'Section C & D', 'Section C and D', 'Sections C and D', 'Section - A']) {
        const res = parseTimetable(buildDoc(bad));
        expect(res.success, `"${bad}" should be rejected`).toBe(false);
        expect(res.classes, `"${bad}" classes`).toHaveLength(0);
        expect(res.error).toContain('not supported');
        if (bad !== 'Section - A') {
          expect(res.warnings.join(' '), `"${bad}" warning`).toContain('Section C marker');
        }
      }
    });
  });

  // =========================================================================
  // GROUP B: REAL-PDF INTEGRATION TESTS (docs/reference/)
  // =========================================================================
  describe('Group B: Real-PDF Integration Tests', () => {
    describe('B1. Real Timetable PDF (docs/reference/Timetable_Sem5_CSE_C.pdf)', () => {
      it('B1.1: extracts raw text lines and stream objects from actual Timetable PDF', () => {
        const buf = fs.readFileSync(timetablePdfPath);
        const extracted = extractPdfText(buf);
        expect(extracted.lines.length).toBeGreaterThan(50);
        expect(extracted.text).toContain('Monday');
        expect(extracted.text).toContain('Theory Slots');
        expect(extracted.text).toContain('Lab Slots');
      });

      it('B1.2: extracts institution, room, section, term, and effective date metadata', () => {
        const buf = fs.readFileSync(timetablePdfPath);
        const res = parseTimetable(buf);

        expect(res.success).toBe(true);
        expect(res.metadata.institution).toContain('Amrita School of Computing');
        expect(res.metadata.room).toBe('C404');
        expect(res.metadata.section).toBe('C');
        expect(res.metadata.department).toBe('CSE');
        expect(res.metadata.effectiveDate).toBe('27-07-2026');
      });

      it('B1.3: verifies Monday-Friday 08:10 AM schedule commencement', () => {
        const buf = fs.readFileSync(timetablePdfPath);
        const res = parseTimetable(buf);

        // Every weekday Monday through Friday must have a class commencing at 08:10 AM
        const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const;
        for (const day of weekdays) {
          const morningClass = res.classes.find(
            c => c.dayOfWeek === day && c.startTime === '08:10'
          );
          expect(morningClass, `Expected morning class at 08:10 on ${day}`).toBeDefined();
        }
      });

      it('B1.4: verifies Tuesday 08:10-10:25 Computer Networks Lab (continuous 2h 15m)', () => {
        const buf = fs.readFileSync(timetablePdfPath);
        const res = parseTimetable(buf);

        const tuesdayLab = res.classes.find(
          c => c.dayOfWeek === 'Tuesday' && c.startTime === '08:10' && c.type === 'lab'
        );
        expect(tuesdayLab).toBeDefined();
        expect(tuesdayLab?.endTime).toBe('10:25');
        expect(tuesdayLab?.courseCode).toBe('23CSE302');
        expect(tuesdayLab?.courseName).toContain('Networks Lab');
        expect(tuesdayLab?.faculty).toContain('Dr. Shinu M.R.');
        expect(tuesdayLab?.room).toBe('C404');

        // Continuous duration check: 08:10 to 10:25 = 135 minutes = 2h 15m
        const [sh, sm] = tuesdayLab!.startTime.split(':').map(Number);
        const [eh, em] = tuesdayLab!.endTime.split(':').map(Number);
        const durationMinutes = eh * 60 + em - (sh * 60 + sm);
        expect(durationMinutes).toBe(135);
      });

      it('B1.5: verifies Tuesday 10:50-13:05 Machine Learning Lab (continuous 2h 15m)', () => {
        const buf = fs.readFileSync(timetablePdfPath);
        const res = parseTimetable(buf);

        const tuesdayLab2 = res.classes.find(
          c => c.dayOfWeek === 'Tuesday' && c.startTime === '10:50' && c.type === 'lab'
        );
        expect(tuesdayLab2).toBeDefined();
        expect(tuesdayLab2?.endTime).toBe('13:05');
        expect(tuesdayLab2?.courseCode).toBe('23CSE301');
        expect(tuesdayLab2?.courseName).toContain('Machine Learning Lab');
        expect(tuesdayLab2?.faculty).toContain('Dr. Debanjali');
        expect(tuesdayLab2?.room).toBe('C404');

        // Continuous duration check: 10:50 to 13:05 = 135 minutes = 2h 15m
        const [sh, sm] = tuesdayLab2!.startTime.split(':').map(Number);
        const [eh, em] = tuesdayLab2!.endTime.split(':').map(Number);
        const durationMinutes = eh * 60 + em - (sh * 60 + sm);
        expect(durationMinutes).toBe(135);
      });

      it('B1.6: verifies Monday 13:25-15:40 Embedded Systems Lab (continuous 2h 15m)', () => {
        const buf = fs.readFileSync(timetablePdfPath);
        const res = parseTimetable(buf);

        const mondayLab = res.classes.find(
          c => c.dayOfWeek === 'Monday' && c.startTime === '13:25' && c.type === 'lab'
        );
        expect(mondayLab).toBeDefined();
        expect(mondayLab?.endTime).toBe('15:40');
        expect(mondayLab?.courseCode).toBe('23CSE304');
        expect(mondayLab?.courseName).toContain('Embedded Systems Lab');
        expect(mondayLab?.faculty).toContain('Mr. Niranjan D.K.');
        expect(mondayLab?.room).toBe('C404');

        // Continuous duration check: 13:25 to 15:40 = 135 minutes = 2h 15m
        const [sh, sm] = mondayLab!.startTime.split(':').map(Number);
        const [eh, em] = mondayLab!.endTime.split(':').map(Number);
        const durationMinutes = eh * 60 + em - (sh * 60 + sm);
        expect(durationMinutes).toBe(135);
      });

      it('B1.7: verifies all extracted labs preserve continuous 2h15m blocks (NEVER split into 50m periods)', () => {
        const buf = fs.readFileSync(timetablePdfPath);
        const res = parseTimetable(buf);

        const allLabs = res.classes.filter(c => c.type === 'lab');
        expect(allLabs.length).toBeGreaterThanOrEqual(3);

        for (const lab of allLabs) {
          const [sh, sm] = lab.startTime.split(':').map(Number);
          const [eh, em] = lab.endTime.split(':').map(Number);
          const duration = eh * 60 + em - (sh * 60 + sm);
          expect(duration).toBe(135); // All lab periods must be exactly 135 minutes
        }
      });

      it('B1.8: extracts authentic course codes, faculty, and room numbers', () => {
        const buf = fs.readFileSync(timetablePdfPath);
        const res = parseTimetable(buf);

        const courseCodes = res.classes.map(c => c.courseCode);
        expect(courseCodes).toContain('23CSE301'); // Machine Learning
        expect(courseCodes).toContain('23CSE302'); // Computer Networks
        expect(courseCodes).toContain('23CSE303'); // Theory of Computation
        expect(courseCodes).toContain('23CSE304'); // Embedded Systems
        // Elective slots are placeholders: the PDF lists three options each.
        expect(courseCodes).toContain('PE I');
        expect(courseCodes).toContain('PE II');
        expect(courseCodes).toContain('23LSE301'); // Life Skills for Engineers III
        expect(courseCodes).toContain('23ENV300'); // Environmental Science

        const facultyList = res.classes.map(c => c.faculty);
        expect(facultyList.some(f => f.includes('Dr. Debanjali'))).toBe(true);
        expect(facultyList.some(f => f.includes('Dr. Shinu M.R.'))).toBe(true);
        expect(facultyList.some(f => f.includes('Ms. Divya Kumari'))).toBe(true);
        expect(facultyList.some(f => f.includes('Mr. Niranjan D.K.'))).toBe(true);

        const rooms = new Set(res.classes.map(c => c.room));
        expect(rooms.has('C404')).toBe(true);
      });

      it('B1.9: verifies parser accepts Base64 input (matching Android FileSystem read)', () => {
        const base64 = fs.readFileSync(timetablePdfPath).toString('base64');
        const res = parseTimetable(base64);
        expect(res.success).toBe(true);
        expect(res.classes.length).toBeGreaterThan(20);
        expect(res.metadata.room).toBe('C404');
      });

      it('B1.10: rejects the real Academic Calendar PDF when imported as a timetable (no silent reference-grid fallback)', () => {
        // The calendar PDF contains "Monday Timetable for all" rows, which
        // used to satisfy the loose structure guard — pre-Phase-2 this
        // returned success:true with the full 33-class CSE-C reference grid.
        const res = parseTimetable(fs.readFileSync(calendarPdfPath));
        expect(res.success).toBe(false);
        expect(res.classes).toHaveLength(0);
        expect(res.error).toContain('not supported');
        expect(res.classes.some(c => c.courseCode.startsWith('23CSE'))).toBe(false);
      });

      it('B1.11: positive control — the real reference Timetable PDF still imports with no error', () => {
        const res = parseTimetable(fs.readFileSync(timetablePdfPath));
        expect(res.success).toBe(true);
        expect(res.error).toBeUndefined();
        expect(res.classes.length).toBeGreaterThanOrEqual(30);
        expect(res.metadata.section).toBe('C');
      });
    });

    describe('B2. Real Academic Calendar PDF (docs/reference/Academic_Calendar_2026_27_Odd.pdf)', () => {
      it('B2.1: extracts raw text lines and stream objects from actual Calendar PDF', () => {
        const buf = fs.readFileSync(calendarPdfPath);
        const extracted = extractPdfText(buf);
        expect(extracted.lines.length).toBeGreaterThan(100);
        expect(extracted.text).toContain('01-Jul');
        expect(extracted.text).toContain('Holiday');
      });

      it('B2.2: extracts calendar metadata (term and academic year)', () => {
        const buf = fs.readFileSync(calendarPdfPath);
        const res = parseAcademicCalendar(buf);

        expect(res.success).toBe(true);
        expect(res.metadata.term).toBe('Odd Semester');
        expect(res.metadata.academicYear).toContain('2026-27');
        expect(res.entries.length).toBeGreaterThan(30);
      });

      it('B2.3: extracts college holidays from actual calendar', () => {
        const buf = fs.readFileSync(calendarPdfPath);
        const res = parseAcademicCalendar(buf);

        const holidays = res.entries.filter(e => e.type === 'holiday');
        expect(holidays.length).toBeGreaterThan(10);

        // Verify holiday titles exist in entries
        const titles = holidays.map(h => h.title);
        expect(titles.some(t => /holiday/i.test(t))).toBe(true);
      });

      it('B2.4: extracts instructional / working day information', () => {
        const buf = fs.readFileSync(calendarPdfPath);
        const res = parseAcademicCalendar(buf);

        // Working days / instructional events
        const workingOrInstructional = res.entries.filter(
          e => e.type === 'working_day' || /instruction|commencement/i.test(e.title)
        );
        expect(workingOrInstructional.length).toBeGreaterThan(0);
      });

      it('B2.5: extracts vacation information from actual calendar', () => {
        const buf = fs.readFileSync(calendarPdfPath);
        const res = parseAcademicCalendar(buf);

        const vacations = res.entries.filter(e => e.type === 'vacation');
        expect(vacations.length).toBeGreaterThan(0);
        expect(vacations.some(v => /vacation/i.test(v.title))).toBe(true);
      });

      it('B2.6: extracts Special Timetable directives and maps source weekdays', () => {
        const buf = fs.readFileSync(calendarPdfPath);
        const res = parseAcademicCalendar(buf);

        const specialTimetables = res.entries.filter(e => e.type === 'special_timetable');
        expect(specialTimetables.length).toBeGreaterThan(0);

        // Verify Friday Timetable for all
        const fridayEntry = specialTimetables.find(e => e.timetableSourceDay === 'Friday');
        expect(fridayEntry).toBeDefined();
        expect(fridayEntry?.title).toContain('Friday Timetable for all');

        // Verify Monday Timetable for all
        const mondayEntry = specialTimetables.find(e => e.timetableSourceDay === 'Monday');
        expect(mondayEntry).toBeDefined();
        expect(mondayEntry?.title).toContain('Monday Timetable for all');

        // Verify Tuesday Timetable for all
        const tuesdayEntry = specialTimetables.find(e => e.timetableSourceDay === 'Tuesday');
        expect(tuesdayEntry).toBeDefined();
        expect(tuesdayEntry?.title).toContain('Tuesday Timetable for all');
      });

      it('B2.7: verifies calendar parser accepts Base64 input (matching Android FileSystem read)', () => {
        const base64 = fs.readFileSync(calendarPdfPath).toString('base64');
        const res = parseAcademicCalendar(base64);
        expect(res.success).toBe(true);
        expect(res.entries.length).toBeGreaterThan(30);
      });

      it('B2.8: ends the reference PDF vacations the day before the next term the PDF prints', () => {
        const buf = fs.readFileSync(calendarPdfPath);
        const res = parseAcademicCalendar(buf);
        const vacations = res.entries.filter(e => e.type === 'vacation');
        expect(vacations.length).toBeGreaterThan(0);
        // "Commencement of vacation..." + the note "Commencement of AY
        // 2026-27 Even : 4th Jan 2027" → each vacation ends on 3 Jan.
        for (const v of vacations) {
          expect(v.endDate).toBe('2027-01-03');
          expect(v.startDate).toBe(v.date);
          expect(v.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        }
      });
    });
  });
});
