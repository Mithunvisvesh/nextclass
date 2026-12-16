# NextClass roadmap

How the app works:

1. The student uploads two things once: the **academic calendar** (PDF) and their **weekly timetable** (PDF). Together they set the default for every day.
2. When a change comes in (a class cancelled or moved, a holiday declared, a day following another day's timetable, an extra class), the student records it as soon as they hear. The app applies it to that date, and the base uploads stay untouched.
3. Changes arrive as a typed message or a circular (usually a PDF).

The order of work: **make what exists solid first (Phase 1), then let students record changes from text and circulars (Phase 2), then the new features: internal marks, attendance and a home-screen widget (Phase 3).**

---

## Phase 1: Polish what exists (no new features)

Goal: every current screen and import works correctly in both themes, on a real phone, and with PDFs other than the two reference files.

| # | Item | What's wrong today | Done when |
|---|------|--------------------|-----------|
| 1.1 | Dark mode everywhere | **Done (Dec 2026).** Screens and modals now use theme colours. Added colour tones (blue, red, indigo, amber, cyan, green, purple) for badges and notices. What's left in `src/mobile` is intentional: class colour choices, shadows, and text on the blue Today card. The import review modals and onboarding were changed but not yet viewed in the app. | Import reviews and onboarding checked in both themes. |
| 1.2 | Theme button | **Done (Dec 2026).** The header button now flips between light and dark, so every tap changes the screen. "Follow system" stays in Settings › Appearance. | — |
| 1.3 | Import accuracy beyond one sample | Both parsers were tuned and tested on one calendar and one timetable (`docs/reference`). Other departments, semesters or years may lay their tables out differently. | Each parser is tested on at least 3–5 more real PDFs, each with a golden test like `calendarGolden.test.ts`. |
| 1.4 | Small screens | **Done (Dec 2026).** The Calendar day heading sits above its buttons, and the Today date no longer breaks mid-way beside the "changes active" badge. Every tab and the forms were checked at 360px: nothing overflows. | — |
| 1.5 | Real Android check | The APK hasn't been checked on a real phone: file picker, storage after the app restarts, back button, keyboard over forms, text size. | One full pass on a real phone (onboarding → both imports → record changes → restart). Issues fixed. Checklist: `docs/PHONE_TEST.md`. |
| 1.6 | Old desktop view | **Removed (Dec 2026).** The website now always shows the same app as Android (phone frame on wide screens, full screen on phones). The old view kept its own data, so a student's timetable never appeared in it. Anything saved in it is left untouched in the browser. A wide layout built from the shared screens can come later if people use the site on laptops. | — |
| 1.7 | APK size | 63.7 MB. | Size reduced (for example per-CPU builds) if that's easy without upgrading Expo SDK 52. |
| 1.8 | Docs | The README doesn't describe the current app, landing page or release process. | README updated. |
| 1.9 | Built-in sample data | **Done (Dec 2026).** The simulator presets are worked out from the student's own schedule (before the first class, during a lab, in a break, after classes), with changes and holidays applied. The profile form and onboarding start empty, academic years follow today's date, and the desktop view no longer pre-fills a college name. | — |
| 1.10 | Forms on the web | **Done (Dec 2026).** On the web, forms and dropdowns now open inside the phone frame (`FrameModal`; Android still uses the standard modal). Escape closes only the top one. | — |
| 1.11 | Events for other cohorts | **Done (Dec 2026).** The group an event is for is read from its title ("UG-S3, S5, S7 and PG S3", "First Years", "Higher Semesters", "Semester 5", "3rd year") and compared with the profile's semester (and UG/PG when the course says B.Tech, M.Tech, etc.). Other groups' events no longer change the schedule; the Calendar still lists them, dimmed and marked. Events naming no group apply to everyone. With no semester set, group events don't change the schedule and Today/Calendar ask for the semester (found on a real phone: a blank profile got the first-years' vacation). The import screen also picks the student's own first/last day of classes. Not covered: titles naming a group some other way (e.g. a batch year "2023 batch"); there is no manual "this applies to me" switch yet. | — |

Suggested order: ~~1.1 + 1.2~~ → ~~1.4 + 1.10~~ (done) → ~~1.11~~ → ~~1.9~~ → ~~1.6~~ (done) → 1.5 on a real phone → 1.3 when more PDFs are available → 1.7, 1.8.

**Needed from you:** more calendar and timetable PDFs (other departments, semesters or years) for 1.3. Also a decision on 1.6.

---

## Phase 2: Record a change from a message or circular

Today a change can only be entered field by field in the change form. Phase 2 adds **"Paste or upload a change"**.

### Flow
1. **Input:** paste text (WhatsApp message, email, notice), or upload a circular PDF. The PDF's text is read with the existing local PDF reader.
2. **Read:** the text is turned into a list of *proposed* changes. One circular can give several.
3. **Review:** the student sees each proposed change in plain words ("Wed 17 Sep: Computer Networks moved to C302, 2:00–2:50 PM") and can confirm, edit or drop it. Anything that couldn't be placed (an unknown class, a missing date) is shown with the original text, ready to fill in. **Nothing is saved without confirmation.**
4. **Save:** confirmed items become normal date changes or calendar entries, each keeping the text it came from.

### What it should recognise
- **Dates:** "5 Sept", "05-09-2026", "05/09", "tomorrow", "this Friday", "on Monday", and ranges like "from 5th to 7th".
- **Classes:** by course code (23CSE302), name (Computer Networks), common short forms (CN) or slot, matched against the student's own timetable.
- **Actions:**

| Wording (examples) | Becomes |
|---|---|
| cancelled, will not be held, no class | cancel |
| shifted/moved to room X, venue changed | room change |
| rescheduled to 2 PM, timing changed | time change |
| swapped with, interchanged | swap |
| extra/additional/remedial class | extra class |
| will follow Monday timetable, Monday order | follow another day's timetable |
| holiday declared, college closed, no classes | holiday (calendar entry) |
| exam postponed/preponed to … | exam moved (calendar entry) |

- **Who it's for:** circulars often name sections or years ("for III year CSE-A"). Items that clearly aren't for the student's section or semester are shown as "not for you" and skipped by default.

### Design points
- **Swappable reader.** The reading step sits behind one interface, `interpretChange(text, context) → ProposedChange[]`. It starts as local rules (no server, works offline). If Phase 3 adds a backend, an AI reader can replace it without touching the review screen or storage.
- **Data stays compatible.** Saved changes keep the existing `DateOverride` and calendar entry types. The source text is an added optional field (for example `source: { kind: 'text' | 'pdf', text, fileName?, recordedAt }`). The storage validator must keep the field. Old data needs no migration.
- **Clashes flagged.** If a new change hits a class that already has a change that day, the review screen shows both (same idea as `importConflicts.ts`).
- **Tested on real examples.** Every sample message and circular becomes a test fixture with the expected result.

### Milestones
- **2a: Pasted text.** Rules for dates, classes and actions; review screen; save with source; tests from sample messages.
- **2b: Circular PDFs.** PDF text into the same reader; several items per document; "not for you" filtering.
- **2c: History and undo.** Each recorded change shows its source; undo a whole circular's changes at once.
- Later, needs OCR: photos or screenshots of notices. Probably part of Phase 3, since on-device OCR is heavy.

**Needed from you:** 5–10 real messages and circulars (text or PDFs) as the students actually receive them.

---

## Phase 3: New features

Three features, from your list (16 Dec 2026). **None of them needs a backend**; everything below runs on the phone. See "When a backend would be needed" at the end.

All three build on data NextClass already has: the timetable, the calendar (holidays, special days, teaching period) and the recorded changes. That gives them an edge over the separate tools they're modelled on.

### 3A. Internal marks calculator

**What it does:** the student uploads each subject's course plan. The app reads the assessment table, the student types in marks as they come out, and the app shows internals so far, what's still to come, and what the end semester needs for each grade. This replaces the three marks spreadsheets.

**What the documents look like** (studied from eight 5th-semester course plans and the curriculum, **to learn the range of formats, not to copy their values**: nothing from them is built in):

| Plan | File | How the marks are given |
|---|---|---|
| FDS | PDF | "Course Assessment Plan" table: name, max marks, weightage, date, CO split. Mid term out of 50, counts 20. |
| ML | PDF | "Evaluation Details" with **nested sub-parts** (Lab Eval 30 = 5 parts; Term Project 30 = 6 parts) and bonus routes (certifications or hackathons can replace components). |
| NLP | PDF | The **same scheme printed three times** (pattern, "Evaluation Details", CAP table). The **project is the external 30**, not a written end-sem exam. Dates are ranges ("10–14 August 2026"). |
| TOC | PDF | 50:50 course. Weightage can be split ("7 + 8 (Viva)"); dates are vague ("September 4th week"). |
| CN | PDF | "Evaluation and Grading" lists **weightage only, no max marks**. Dates are in brackets inside the name ("Quiz 1 (06.8.26)"). |
| EVS | PDF | P/F course, **weightage as percentages** (20% internal / 80% external). |
| ES | Word | "Evaluation Dates" table. The project row has a rubric but **an empty weightage**; its 20 marks have to be worked out. The lecture plan also writes scaling as "(50->20)". |
| LSE | Word | Three verticals (soft skills, aptitude, verbal) in one consolidated table, with **scaling written in words** ("conducted for 50 marks & scaled down to 25"). |

What this means for the reader:
- No two plans share a layout, so **reading is best-effort and the review screen is essential**: the student sees every component found (name, max marks, weightage, date) and can correct, add or delete before saving.
- What's reliable is the **pattern of rows**: a component name, then numbers for max marks and weightage, plus a date. The reader looks for that pattern near headings like "Evaluation", "Assessment", "Weightage" and "Internal/External", not for any one college's table.
- Checks on the result: internal weightages should add up to the internal share (70, 50, 20%, …), and internal + external to 100. A mismatch (like the ES project row) is pointed out for the student to fill in, not guessed.
- **Duplicates:** when the same scheme appears more than once (NLP), keep the most detailed table.
- **Missing max marks** (CN): the student types them in when the paper comes back; until then, marks are entered already scaled.
- **Files:** the app's PDF reader extracts clean text from all six PDF plans (tested). **Word (.docx) plans can't be read yet.** Reading them needs a small unzip library, or the student exports to PDF first. To decide when building.
- **The curriculum** (credits, the 70:30 / 50:50 / P/F split and the default pattern per course type) is useful as a fallback. But its PDF text comes out scrambled, so with the current reader it can't be relied on. Credits and split can simply be typed in, or picked from a short list of common patterns.
- **Your spreadsheets** show how students track marks today:
  - Marks are noted **already scaled** to the weightage ("Midsem 14.4 / 20", not out of 50).
  - Some components are still empty (Project "-").
  - Internals % = sum ÷ sum of max.
  - The grade tracker tries "assumed grades" to see the SGPA and CGPA.

**Grade points:** the grading scheme is a setting with presets, not built-in logic. The Amrita preset is O 10, A+ 9.5, A 9, B+ 8, B 7, C 6, P 5, F 0 (it reproduces your sem 1–4 SGPAs exactly). SGPA = Σ(points × credits) ÷ Σ credits. Grades are relative (not fixed cut-offs), so the app **won't claim a grade from marks**. Like your tracker, the student picks an assumed grade, and the app shows the SGPA and CGPA that follow.

**Plan:**
1. **Subjects** come from the timetable (code + name). Credits and the internal/external split are typed in or picked from common patterns.
2. **Assessment scheme per subject:**
   - read from the uploaded course plan: component, max marks, weightage, date, sub-parts;
   - or start from a common pattern (e.g. 70:30 with midterm, theory and lab parts) and edit it;
   - always shown on a review screen before saving, as with the timetable import.
3. **Entering marks:** either "as written on the paper" (14.4 / 50, scaled by the app) or "already scaled" (14.4 / 20), because both happen. Leave a component empty until it's out.
4. **Results per subject:**
   - internals so far / internal max;
   - the maximum internal still possible;
   - what the end semester must reach for a target total.
5. **Semester view:** assumed grade per subject → SGPA, then CGPA using past semesters (entered once, like the semester analysis sheet).
6. **Calendar link:** assessment dates from the course plan ("Quiz 1 – 11/08/2026") can show up on the calendar and Today screen as upcoming tests.
7. **Not Amrita-only:** grade points and default patterns are a "grading scheme" with Amrita as a preset, per the project rule against hard-coding one college.

**Testing:** the eight plans become test fixtures (personal details removed). Each test checks that the reader finds the components and flags what it can't place. They are examples of formats, not data the app ships with.

### 3B. Attendance tracker

**What AttendEase does** (from its source code):
- It reads the attendance table on the logged-in portal page (students.amrita.edu): total, present, duty leave, absent, medical.
- Attendance % = (present + duty leave [+ medical, if switched on]) ÷ total.
- **Can skip:** how many more classes can be missed while staying at or above the target (75/80/85/90/95%).
- **Must attend:** if below target, the number of classes in a row needed to get back: ⌈(target × total − attended) ÷ (1 − target)⌉.
- Colours: safe at or above target + 5, warning between target and target + 5, danger below target.

**How NextClass can do it:**
- **The app already knows every class that will happen:** timetable + holidays + special days + cancellations, through the end of the teaching period. So it can show **future-aware** numbers that AttendEase can't: "23 CN classes left this semester; you can miss 5 and stay above 75%".
- **Three ways to get the numbers** (the student can mix them):
  1. **Mark as you go:** after each class, Today shows "Attended? ✓ / ✗"; unmarked classes count as attended by default. Fully offline.
  2. **Enter the portal figures:** type total / present / duty leave / medical per subject from the portal, e.g. once a week. Marking continues from there.
  3. **Read the portal page:** open the portal inside the app (the student signs in themselves on the university's own page) and read the table, the way AttendEase does. The app never sees or stores the password. This is the most convenient, but it can break when the portal changes. Build it last, and only after checking the portal's terms.
- Same formulas, targets and colours as AttendEase, plus the "classes left" projection and a warning on Today when skipping a class would drop a subject below target.

**Needed from you:**
- Does a 2- or 3-period lab count as one attendance entry or several?
- Is the target 75% for all subjects?
- How are duty leave and medical leave counted at Amrita?

### 3C. Home-screen widget (Android)

**What ASEB Timetable does** (Play Store, updated 5 Aug 2026, 1K+ downloads, 4.9 rating):
- Pick your class from a built-in list for Amrita Bengaluru's schools, then add the widget.
- The widget updates continuously.
- A day switcher.
- A "lock mode" for working Saturdays and one-day swaps.
- No account, no data collected.

**How NextClass can do it:**
- The widget shows the current class, the next class (time, room) and the rest of today.
- Because it uses NextClass's own schedule, holidays, special timetable days ("Monday timetable on Saturday") and recorded changes are applied automatically. No manual lock mode is needed.
- Day switcher (today / tomorrow) and tap to open the app.
- Two sizes: small (now + next) and medium (today's list).

**How it's built:**
- A widget is native Android, so it needs a native module. Candidate: `react-native-android-widget`, which supports Expo through a config plugin and draws the widget from React-style components.
- The app saves the next few days' schedule in a form the widget can read. The widget refreshes at each class start/end and when data changes.
- Android limits how often widgets update. Timing at class boundaries needs a quick spike to confirm it works on Expo SDK 52 without upgrading the SDK.
- Needs a new APK build (EAS). Android only: the web app has no widgets, and there's no iOS build.

**Order:** 3A (data in hand, fully local) → 3B (builds on the schedule) → 3C (native work and a new APK). Phase 1 polish comes first, as agreed.

### When a backend would be needed

None of the three features above needs one. A backend becomes necessary only for:
- **Sync and backup:** the same data on phone and web, restore after losing the phone.
- **Shared updates:** one class rep records a change or circular, and the whole section gets it.
- **Server push notifications:** "class cancelled" the moment it's posted. Reminders like "next class in 10 min" are local and need no server.
- **AI reading** of messy circulars or photos.

**Never on a server:** students' university portal passwords. If attendance reading from the portal is built (3B, option 3), it happens on the phone, with the student signing in on the university's own page.
