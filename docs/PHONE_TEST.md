# Real phone test (roadmap 1.5)

One full pass of the Android app on a real phone. The web version has been
tested in Chrome; this covers what only a phone can show: the file picker,
reading PDFs from phone storage, data kept after closing the app, the back
button, the on-screen keyboard and text size.

Write down anything wrong in the **Notes** column (a screenshot helps), then
send the list back. Nothing here needs a computer once the APK is installed.

## Before you start

1. **Build a test APK** (not a public release, so the website's download
   button keeps serving 1.0.0 until this passes):

   ```bash
   eas build -p android --profile preview
   ```

   It runs in the cloud and ends with a link and a QR code. Open it on the
   phone and install. Android may ask you to allow installs from your browser.

2. **Install over 1.0.0 if you have it.** Don't uninstall first, if 1.0.0 is on
   the phone with some data: section A checks that the update keeps it.

3. **Copy the test PDFs to the phone** (e.g. to Downloads), from
   `docs/reference/`:
   - `Academic_Calendar_2026_27_Odd.pdf`
   - `Timetable_Sem5_CSE_C.pdf`

4. Note the phone model, Android version, and whether the phone's display or
   font size is set larger than normal.

## A. Update and first start

| # | Do | Expect | OK? | Notes |
|---|----|--------|-----|-------|
| A1 | Install over 1.0.0 (if it was installed with data) and open | Your old timetable, calendar and changes are still there | | |
| A2 | To start fresh: phone Settings → Apps → NextClass → Storage → Clear data; open the app | Onboarding screen, every profile field shows "Select…" | | |
| A3 | Turn the phone's dark mode on and off (app theme on System) | App follows the phone | | |

## B. Onboarding and imports

| # | Do | Expect | OK? | Notes |
|---|----|--------|-----|-------|
| B1 | Tap Your Name and type | Keyboard does not cover the field | | |
| B2 | Pick Department, Semester 5, Section, Academic Year | Each list opens, scrolls, closes on pick; back button closes an open list | | |
| B3 | Import Timetable PDF → pick `Timetable_Sem5_CSE_C.pdf` | Phone's file picker opens; review shows the week's classes, labs marked | | |
| B4 | Confirm the timetable, pick electives if asked | Timetable tab shows Mon–Sat correctly | | |
| B5 | Import Academic Calendar PDF → pick the calendar PDF | Review lists events; first and last day of classes are pre-filled | | |
| B6 | Save the calendar | Calendar tab shows holiday / special-day dots | | |
| B7 | Import a non-PDF or cancel the picker | Clear message or nothing happens; no crash | | |

## C. Daily use

| # | Do | Expect | OK? | Notes |
|---|----|--------|-----|-------|
| C1 | Today tab | Today's classes, the one happening now highlighted, next-class countdown | | |
| C2 | Tomorrow tab on a date before a holiday / special day | Correct banner or classes | | |
| C3 | Calendar: open a date with an event for first years only | Event shown dimmed, "Not for Semester 5"; classes still listed | | |
| C4 | Long titles, small phone or large font | Nothing cut off or overlapping; headings fit | | |

## D. Recording changes

| # | Do | Expect | OK? | Notes |
|---|----|--------|-----|-------|
| D1 | Changes → New Override → Cancel a class today | Today drops that class | | |
| D2 | Add a Room Change; type the new room | Keyboard does not cover the field; the form moves up, no big empty gap above the keyboard; Apply works with the keyboard still open | | |
| D3 | Add a Swap, a Time Change, an Extra Class, a Day Order Shift | Each shows on the right day | | |
| D4 | Edit one change, delete another | List and Today update | | |
| D5 | Open any form, press the phone's back button | Form closes; back again goes to Today; back on Today closes the app | | |

## E. Data kept

| # | Do | Expect | OK? | Notes |
|---|----|--------|-----|-------|
| E1 | Close the app from recent apps, open again | Profile, timetable, calendar, changes all still there | | |
| E2 | Restart the phone, open the app | Same | | |
| E3 | Settings → Export JSON → Share backup → pick a notes app, email or "save to Drive" | Android's share sheet opens; the saved text starts with `{` and contains your classes | | |
| E4 | Copy that saved text; Settings → Import JSON, paste it | Data restored | | |

## F. Simulator and settings

| # | Do | Expect | OK? | Notes |
|---|----|--------|-----|-------|
| F1 | Settings → tap a quick preset | Today shows that moment; presets name your own classes | | |
| F2 | Reset to Real Time | Back to now | | |
| F3 | Edit Profile → change semester → Save | Settings shows the new semester; Calendar re-marks events | | |

## After the test

- Problems get fixed and this list re-run for the affected rows.
- When it passes: bump `version` in `app.json` (e.g. 1.1.0), build with the
  `production` profile, and publish it as a GitHub release named
  `NextClass.apk`, so the website's download button serves it.
