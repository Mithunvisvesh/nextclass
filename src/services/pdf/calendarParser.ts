import { CalendarEntry, CalendarEntryType } from '../../types/calendar';
import { DayOfWeek } from '../../types/timetable';
import { extractPdfText, ExtractedPdf, PositionedText } from './pdfExtractor';
import { isValidIsoDateString } from '../../core/timeUtils';
import { teachingPeriodCandidates, closeOpenVacations } from '../../core/term';

export interface ParsedCalendarResult {
  success: boolean;
  entries: Omit<CalendarEntry, 'id'>[];
  metadata: {
    academicYear?: string;
    term?: string;
    institution?: string;
  };
  /** User-readable reason when success is false. */
  error?: string;
  warnings: string[];
  rawLineCount: number;
}

const MONTH_NAMES: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

const WEEKDAYS: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/**
 * Normalizes e.g. "01-Jul" or "14-Sep" with current academic year into "YYYY-MM-DD"
 */
export function parseDateToIso(dateStr: string, currentYear: number = 2026): string | null {
  const clean = dateStr.trim();
  // Match "01-Jul" or "1-Jul"
  const mmmMatch = clean.match(/^(\d{1,2})-([A-Za-z]{3})$/i);
  if (mmmMatch) {
    const day = mmmMatch[1].padStart(2, '0');
    const monthKey = mmmMatch[2].toLowerCase();
    const month = MONTH_NAMES[monthKey];
    if (month) {
      // If month is Jan-May and academic year started in July (Odd), year might be currentYear + 1
      const year = parseInt(month, 10) < 6 ? currentYear + 1 : currentYear;
      return `${year}-${month}-${day}`;
    }
  }

  // Match ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }

  // Match DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  return null;
}

/**
 * Determine entry type from text title and indicators.
 */
export function categorizeEvent(
  title: string,
  isHMarker: boolean = false
): { type: CalendarEntryType; sourceDay?: DayOfWeek } {
  const lower = title.toLowerCase();

  // 1. Special Timetable (CRITICAL: Must NOT be treated as ordinary holiday)
  // e.g. "Friday Timetable for all", "Monday Timetable for all", "Follows Tuesday Schedule"
  for (const day of WEEKDAYS) {
    const pattern = new RegExp(
      `(?:${day}\\s+Timetable|Follows\\s+${day}\\s+(?:Timetable|Schedule))`,
      'i'
    );
    if (pattern.test(title)) {
      return {
        type: 'special_timetable',
        sourceDay: day,
      };
    }
  }

  // Generic special timetable check
  if (/special\s+timetable|altered\s+timetable/i.test(lower)) {
    return { type: 'special_timetable' };
  }

  // 2. Exam
  // Only rows that actually announce an exam. Mentions of "mid semester
  // marks", "arrear report" or an "evaluation scheme" are not exam days.
  if (/\bexam(s|ination|inations)?\b/i.test(lower)) {
    return { type: 'exam' };
  }

  // 3. Vacation
  if (/vacation\b|semester\s*break|holiday\s*break/i.test(lower)) {
    return { type: 'vacation' };
  }

  // 4. Holiday
  if (isHMarker || /holiday\b|jayanti\b|vratam\b|chaturthi\b|deepavali\b|christmas\b/i.test(lower)) {
    return { type: 'holiday' };
  }

  // 5. Working Day / Instructional Day
  if (/instruction\s*day|working\s*day|commencement\s*of\s*classes/i.test(lower)) {
    return { type: 'working_day' };
  }

  return { type: 'other' };
}

/**
 * Extract an inclusive vacation date range from event text, but only when the
 * text itself provides BOTH endpoints (e.g. "Vacation 24-Dec to 02-Jan",
 * "24-Dec-2026 – 02-Jan-2027"). End dates are never invented: text without a
 * second explicit date returns null and stays a single-date entry.
 */
export function extractVacationRange(
  text: string,
  currentYear: number
): { startDate: string; endDate: string } | null {
  const rangeMatch = text.match(
    /(\d{1,2})-([A-Za-z]{3})(?:-(\d{2,4}))?\s*(?:\s+(?:to|until|through|upto)\s+|\s*[-–—]\s+)(\d{1,2})-([A-Za-z]{3})(?:-(\d{2,4}))?/i
  );
  if (!rangeMatch) return null;

  const monthOf = (mon: string): number => parseInt(MONTH_NAMES[mon.toLowerCase()] || '0', 10);
  const yearOf = (raw: string | undefined, fallback: number): number => {
    if (!raw) return fallback;
    const y = parseInt(raw, 10);
    return y < 100 ? 2000 + y : y;
  };

  const startMonth = monthOf(rangeMatch[2]);
  const endMonth = monthOf(rangeMatch[5]);
  if (!startMonth || !endMonth) return null;

  // Academic years start mid-calendar-year: Jan–May belongs to the next year.
  const startYear = yearOf(rangeMatch[3], startMonth < 6 ? currentYear + 1 : currentYear);
  // Without an explicit end year, a wrap to an earlier month (Dec → Jan)
  // means the break crosses new-year and the end belongs to startYear + 1.
  const endYear = yearOf(rangeMatch[6], endMonth < startMonth ? startYear + 1 : startYear);

  const pad = (n: number) => n.toString().padStart(2, '0');
  const startDate = `${startYear}-${pad(startMonth)}-${pad(parseInt(rangeMatch[1], 10))}`;
  const endDate = `${endYear}-${pad(endMonth)}-${pad(parseInt(rangeMatch[4], 10))}`;
  // Both endpoints must be real calendar dates ("32-Dec", "31-Apr", "00-Jan"
  // build impossible ISO strings) — reject rather than emit dates that
  // storage validation would later drop.
  if (!isValidIsoDateString(startDate) || !isValidIsoDateString(endDate)) return null;
  if (endDate < startDate) return null;
  return { startDate, endDate };
}

// ============================================================================
// ROW-BASED PARSING (positioned text)
// ----------------------------------------------------------------------------
// A calendar PDF is a table: one row per date, events in a wide right-hand
// column. Reading text in content-stream order loses which row an event sits
// on (events in merged or wide cells are often drawn long after their date
// label), which put events on the wrong dates. With positions available, the
// wrapped lines of each cell are grouped into one block, and each block is
// assigned to the date rows it spans, within the same page.
// ============================================================================

export const NO_CALENDAR_ROWS_MESSAGE =
  'No date rows (like "05-Jul") were found in this PDF, so its events cannot be placed on dates reliably. ' +
  'Please add calendar events manually.';

const DATE_LABEL = /^(\d{1,2})-([A-Za-z]{3})$/;
const MONTH_HEADER = /^([A-Za-z]+)\s*-\s*(20\d{2})$/;
// Tokens of the "1st Sat" / "2nd Sat" column labels printed inside event cells.
const ORDINAL_TOKEN = /^(\d|st|nd|rd|th|Sat)$/i;
// Side-by-side cells in one row are at least this far apart horizontally.
const CELL_GAP = 150;
// Short tokens of the fixed left-hand columns: weekday, instruction-day
// counters and the "H" holiday marker.
const COLUMN_TOKEN = /^(\d{1,3}|H|Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/;
// PDF text carries no width; estimate it from the text length (points per character).
const CHAR_WIDTH = 4.6;
const estimateWidth = (text: string) => text.length * CHAR_WIDTH;

interface Line {
  x: number;
  xEnd: number;
  y: number;
  text: string;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

/**
 * Parse calendar entries from positioned text. Returns null when no page
 * contains date-row labels (the caller then rejects the document).
 */
export function parseCalendarByRows(
  items: PositionedText[],
  fallbackYear: number
): Omit<CalendarEntry, 'id'>[] | null {
  const entries: Omit<CalendarEntry, 'id'>[] = [];
  const seen = new Set<string>();
  let foundRows = false;

  const streams = new Map<number, PositionedText[]>();
  for (const it of items) {
    if (!streams.has(it.stream)) streams.set(it.stream, []);
    streams.get(it.stream)!.push(it);
  }

  for (const pageItems of streams.values()) {
    // 1. Date rows: date labels in the left-most date column.
    const labels = pageItems.filter(i => {
      const m = i.text.match(DATE_LABEL);
      return !!m && !!MONTH_NAMES[m[2].toLowerCase()];
    });
    if (labels.length === 0) continue;
    const dateColX = Math.min(...labels.map(l => l.x));
    const rows = labels.filter(l => l.x <= dateColX + 20).sort((a, b) => b.y - a.y);
    if (rows.length === 0) continue;
    foundRows = true;

    const gaps = rows.slice(1).map((r, i) => rows[i].y - r.y).filter(g => g > 0);
    const rowGap = median(gaps) || 28;
    const maxDist = 0.75 * rowGap;

    const header = pageItems.find(i => MONTH_HEADER.test(i.text.trim()));
    const pageYear = header ? parseInt(header.text.match(/20\d{2}/)![0], 10) : undefined;

    const nearestRow = (y: number): PositionedText | null => {
      let best: PositionedText | null = null;
      for (const r of rows) {
        if (!best || Math.abs(r.y - y) < Math.abs(best.y - y)) best = r;
      }
      return best && Math.abs(best.y - y) <= maxDist ? best : null;
    };
    const isoOf = (row: PositionedText): string | null => {
      const [, dayStr, mon] = row.text.match(DATE_LABEL)!;
      const month = MONTH_NAMES[mon.toLowerCase()];
      const year = pageYear ?? (parseInt(month, 10) < 6 ? fallbackYear + 1 : fallbackYear);
      const iso = `${year}-${month}-${dayStr.padStart(2, '0')}`;
      return isValidIsoDateString(iso) ? iso : null;
    };

    // 2. The event column starts right of the fixed short-token columns
    //    (weekday, instruction-day counters, "H" holiday marker). Those are
    //    found as x-positions holding such a token on many rows; the "1st Sat"
    //    labels on the far right appear on only a few rows and do not count.
    //    Column headings ("S3,S5,S7", "&PG-S3") and page titles printed near the
    //    first row used to be read as the event column's edge, which turned the
    //    counters into events ("36 31").
    const onRow = pageItems.filter(i => !rows.includes(i) && nearestRow(i.y));
    const shortTokens = onRow.filter(i => COLUMN_TOKEN.test(i.text)).sort((a, b) => a.x - b.x);
    const tokenColumns: PositionedText[][] = [];
    for (const t of shortTokens) {
      const cur = tokenColumns[tokenColumns.length - 1];
      if (cur && t.x - cur[cur.length - 1].x <= 12) cur.push(t);
      else tokenColumns.push([t]);
    }
    const fixedColumnRight = tokenColumns
      .filter(col => new Set(col.map(t => nearestRow(t.y))).size >= rows.length * 0.3)
      .reduce((right, col) => Math.max(right, col[col.length - 1].x + 15), dateColX + 20);
    const substantive = onRow.filter(
      i => i.x > fixedColumnRight && i.text.length > 3 && !DATE_LABEL.test(i.text)
    );
    if (substantive.length === 0) continue;
    const eventColX = Math.min(...substantive.map(i => i.x));

    // 3. Read the event column: drop "1st Sat"-style labels, note "H" markers
    //    left of it, and join pieces printed on one line of one cell.
    const hMarker = new Set<PositionedText>();
    const hadOrdinalLabel = new Set<PositionedText>();
    const pieces: PositionedText[] = [];
    for (const it of onRow) {
      const row = nearestRow(it.y)!;
      if (it.x < eventColX) {
        if (it.text === 'H') hMarker.add(row);
        continue; // weekday / counter columns
      }
      if (ORDINAL_TOKEN.test(it.text)) {
        if (/^(st|nd|rd|th)$/i.test(it.text)) hadOrdinalLabel.add(row);
        continue;
      }
      pieces.push(it);
    }
    pieces.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: Line[] = [];
    for (const p of pieces) {
      const cur = lines[lines.length - 1];
      if (cur && Math.abs(cur.y - p.y) <= 2 && p.x - cur.x <= CELL_GAP) {
        cur.text = `${cur.text} ${p.text}`;
        cur.xEnd = Math.max(cur.xEnd, p.x + estimateWidth(p.text));
      } else {
        lines.push({ x: p.x, xEnd: p.x + estimateWidth(p.text), y: p.y, text: p.text });
      }
    }

    // 4. Lines of one cell wrap ~half a row apart and overlap horizontally;
    //    separate events on neighbouring rows are further apart. Group the
    //    wrapped lines into one block so a long event is not split across
    //    neighbouring dates.
    const lineGapMax = 0.57 * rowGap;
    const blocks: Line[][] = [];
    for (const line of lines) {
      let best: Line[] | null = null;
      for (const b of blocks) {
        const last = b[b.length - 1];
        const dy = last.y - line.y;
        if (dy <= 2 || dy > lineGapMax) continue;
        const overlap = Math.min(last.xEnd, line.xEnd) - Math.max(last.x, line.x);
        if (overlap <= 0) continue;
        if (!best || Math.abs(b[0].x - line.x) < Math.abs(best[0].x - line.x)) best = b;
      }
      if (best) best.push(line);
      else blocks.push([line]);
    }

    // 5. Each block belongs to the rows it spans. A cell merged across several
    //    rows (vertically centred between them) is an informational event over
    //    those dates; anything that changes the schedule stays on one date.
    const rowBlocks = new Map<PositionedText, { title: string; x: number; lastRow: PositionedText }[]>();
    for (const b of blocks) {
      const firstRow = nearestRow(b[0].y);
      const lastRow = nearestRow(b[b.length - 1].y);
      if (!firstRow || !lastRow) continue;
      let title = b.map(l => l.text).join(' ').replace(/\s+/g, ' ').trim();
      // The digit of a "3rd Sat" label can be drawn in the same block as the
      // event text ("... in Shikshak 3"); drop it when the row's ordinal
      // suffix was seen.
      if (hadOrdinalLabel.has(firstRow) || hadOrdinalLabel.has(lastRow)) title = title.replace(/\s\d$/, '');
      if (!title) continue;
      if (!rowBlocks.has(firstRow)) rowBlocks.set(firstRow, []);
      rowBlocks.get(firstRow)!.push({ title, x: b[0].x, lastRow });
    }

    // 6. Build entries row by row.
    for (const row of rows) {
      const iso = isoOf(row);
      if (!iso) continue;
      const cells = (rowBlocks.get(row) || []).sort((a, b) => a.x - b.x);
      const rowEntries = cells.map(c => {
        const { type, sourceDay } = categorizeEvent(c.title);
        const endIso = c.lastRow !== row ? isoOf(c.lastRow) : null;
        return { title: c.title, type, sourceDay, endIso: type === 'other' && endIso && endIso > iso ? endIso : null };
      });

      // The "H" column marks the whole row as a holiday. If no cell already
      // says so, the first informational cell is the holiday's name;
      // otherwise add a plain holiday entry.
      if (hMarker.has(row) && !rowEntries.some(e => e.type === 'holiday')) {
        const named = rowEntries.find(e => e.type === 'other');
        if (named) {
          named.type = 'holiday';
          named.endIso = null;
        } else rowEntries.push({ title: 'Holiday', type: 'holiday', sourceDay: undefined, endIso: null });
      }

      for (const e of rowEntries) {
        const key = `${iso}|${e.type}|${e.sourceDay || ''}|${e.title.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const range = e.type === 'vacation' ? extractVacationRange(e.title, fallbackYear) : null;
        entries.push({
          date: iso,
          startDate: range?.startDate ?? (e.endIso ? iso : undefined),
          endDate: range?.endDate ?? e.endIso ?? undefined,
          title: e.title,
          type: e.type,
          timetableSourceDay: e.sourceDay,
          description: e.title,
        });
      }
    }
  }

  if (!foundRows) return null;
  entries.sort((a, b) => a.date.localeCompare(b.date));
  return entries;
}

/**
 * Parse an Academic Calendar PDF into structured CalendarEntry items.
 */
export function parseAcademicCalendar(
  input: ExtractedPdf | Uint8Array | string
): ParsedCalendarResult {
  const extracted = typeof input === 'object' && 'lines' in input ? input : extractPdfText(input);
  const lines = extracted.lines;
  const warnings: string[] = [];

  const metadata: ParsedCalendarResult['metadata'] = {};
  let currentYear = 2026;

  // 1. Detect Year & Academic Term
  for (const line of lines) {
    const yearMatch = line.match(/\b(20\d{2})[-–](20\d{2}|\d{2})\b/);
    if (yearMatch) {
      metadata.academicYear = yearMatch[0];
      currentYear = parseInt(yearMatch[1], 10);
    }
    if (/Odd\s*Semester/i.test(line)) metadata.term = 'Odd Semester';
    if (/Even\s*Semester/i.test(line)) metadata.term = 'Even Semester';
    if (/Amrita|University|College/i.test(line) && !metadata.institution) {
      metadata.institution = line.trim();
    }
  }

  // Real PDFs carry text positions: place events by table row. A PDF with
  // positions but no date rows is rejected rather than guessed at.
  if (extracted.items && extracted.items.length > 0) {
    const rowEntries = parseCalendarByRows(extracted.items, currentYear);
    if (rowEntries === null) {
      return {
        success: false,
        entries: [],
        metadata,
        error: NO_CALENDAR_ROWS_MESSAGE,
        warnings,
        rawLineCount: lines.length,
      };
    }
    return {
      success: rowEntries.length > 0,
      entries: closeOpenVacations(rowEntries, findNextTermStart(lines, currentYear)),
      metadata,
      warnings,
      rawLineCount: lines.length,
    };
  }

  // Text-only input (no positions, e.g. hand-built ExtractedPdf): legacy
  // reading-order scan. Only reliable when each date is followed directly by
  // its own event text.
  const entries: Omit<CalendarEntry, 'id'>[] = [];
  const processedDates = new Set<string>();

  // 2. Scan lines for Dates and Event Descriptions
  // Date format in calendar: "01-Jul", "02-Jul", ... "30-Nov", "28-Dec"
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const isoDate = parseDateToIso(line, currentYear);

    if (isoDate) {
      // Look at following lines for associated info (Day of week, 'H', Event Title)
      let title = '';
      let isHMarker = false;

      // Inspect next 5 lines
      for (let j = i + 1; j <= Math.min(lines.length - 1, i + 5); j++) {
        const next = lines[j].trim();
        // If we hit the next date, stop looking
        if (parseDateToIso(next, currentYear)) break;

        if (next === 'H') {
          isHMarker = true;
          continue;
        }

        // Ignore single digits (day counter numbers) and 2-3 char weekday codes
        if (/^\d{1,2}$/.test(next)) continue;
        if (/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun|st|nd|rd|th)$/i.test(next)) continue;

        // Found substantive text
        if (next.length > 2 && !title) {
          title = next;
        } else if (next.length > 2 && title && !title.includes(next)) {
          title += ' ' + next;
        }
      }

      // Default title if empty
      if (!title) {
        title = isHMarker ? 'Holiday' : 'Academic Day';
      }

      const { type, sourceDay } = categorizeEvent(title, isHMarker);

      // Vacation rows that state both endpoints become inclusive ranges.
      const vacationRange =
        type === 'vacation' ? extractVacationRange(title, currentYear) : null;

      // Avoid duplicates for same date
      const key = `${isoDate}-${type}-${sourceDay || ''}`;
      if (!processedDates.has(key)) {
        processedDates.add(key);
        entries.push({
          date: isoDate,
          startDate: vacationRange?.startDate,
          endDate: vacationRange?.endDate,
          title: title.trim(),
          type,
          timetableSourceDay: sourceDay,
          description: title.trim(),
        });
      }
    }
  }

  // 3. Fallback / Dedicated search for Special Timetables
  // e.g. "Friday Timetable for all", "Monday Timetable for all", "Tuesday Timetable for all"
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const day of WEEKDAYS) {
      const specMatch = line.match(
        new RegExp(`(${day}\\s+Timetable\\s*(?:for\\s+all)?)`, 'i')
      );
      if (specMatch) {
        // Find nearest date before or after this line (within 10 lines)
        let foundIso: string | null = null;
        for (let j = Math.max(0, i - 10); j <= Math.min(lines.length - 1, i + 10); j++) {
          const iso = parseDateToIso(lines[j], currentYear);
          if (iso) {
            foundIso = iso;
            break;
          }
        }

        if (foundIso) {
          const exists = entries.some(
            e => e.date === foundIso && e.type === 'special_timetable' && e.timetableSourceDay === day
          );
          if (!exists) {
            entries.push({
              date: foundIso,
              title: specMatch[1].trim(),
              type: 'special_timetable',
              timetableSourceDay: day,
              description: specMatch[1].trim(),
            });
          }
        }
      }
    }
  }

  // Sort entries by date ascending
  entries.sort((a, b) => a.date.localeCompare(b.date));

  return {
    success: entries.length > 0,
    entries,
    metadata,
    warnings,
    rawLineCount: lines.length,
  };
}

/**
 * Candidate first/last teaching days found in imported entries. A calendar
 * can list several (one per student cohort, e.g. "Last Instruction Day for
 * UG-S3, S5, S7" vs "... for UG-S1"), so the review screen lets the student
 * pick; nothing is chosen on their behalf when there is more than one.
 */
export function suggestTeachingPeriod(entries: Array<Pick<CalendarEntry, 'date' | 'title'>>): {
  startCandidates: Array<{ date: string; title: string }>;
  endCandidates: Array<{ date: string; title: string }>;
} {
  return teachingPeriodCandidates(entries);
}

/**
 * Start of the next term from a note such as
 * "Note: Commencement of AY 2026-27 Even : 4th Jan 2027". Null when absent.
 */
export function findNextTermStart(lines: string[], currentYear: number): string | null {
  const text = lines.join(' ').replace(/\s+/g, ' ');
  const m = text.match(
    /commencement\s+of\s+(?:the\s+)?(?:AY|academic\s+year|next\s+semester|even\s+semester|odd\s+semester)\b[^:]{0,30}:\s*(\d{1,2})\s*(?:st|nd|rd|th)?\s*([A-Za-z]{3,9})\.?,?\s*(\d{4})?/i
  );
  if (!m) return null;
  const month = MONTH_NAMES[m[2].slice(0, 3).toLowerCase()];
  if (!month) return null;
  const year = m[3] ? Number(m[3]) : Number(month) < 6 ? currentYear + 1 : currentYear;
  const iso = `${year}-${month}-${m[1].padStart(2, '0')}`;
  return isValidIsoDateString(iso) ? iso : null;
}

