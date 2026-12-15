# Timed events that span several days (#198)

**Goal** - let a timed event start on one day and end on a later one (e.g. Dec 31 11:00 PM to Jan 2 2:00 AM), with the start date/time and end date/time picked independently, as in Apple Calendar.

**Tier** - T2. The persisted event field `endDate` gains a meaning for timed events (today it is only written for all-day events). No new Hyperbee keys, IPC methods, topics or Autobase ops.

## Why

User request. Today only all-day events can span days. A timed event has one `date` plus `start` and `end` times, and turning off "All day" clears `endDate`. An event that ends after midnight can only be entered as `end < start`, which the widget already reads as "ends next day" (TODO #114) but the day/week time grids draw wrong. ICS import drops the end date of a timed DTEND, and export writes DTEND on the start date.

## Scope

### Data model

- A timed event may now carry `endDate` (`YYYY-MM-DD`, later than `date`). It means "ends at `end` on `endDate`".
- `endDate` stays `''` for a timed event that ends on its start date.
- Overnight events (`end < start`, no `endDate`) keep meaning "ends next day", so existing records still read correctly. New saves from the editor always write `endDate` when the end falls on a later day, including the one-night case.
- Validation on save: the end (`endDate` or `date`, plus `end`) must be after the start. The editor shows an inline error instead of saving.

### Editor (mobile `src/ui/App.jsx`, desktop `src/ui-desktop/components/EventModal.jsx`)

- Timed events get Start date + time and End date + time. All-day events keep Start date + End date.
- Changing the start moves the end by the same amount, keeping the duration (today it sets end = start + 1h).
- Toggling All day off keeps the end date instead of clearing it. Toggling it on keeps the dates and drops the times.
- Repeating events: the end date field stays hidden, as it is for all-day repeating events today. Timed multi-day repeats are out of scope for v1.

### Views

- Day and week time grids (mobile day view, desktop `DayView.jsx` / `WeekView.jsx`): draw a spanning event as one block per day - start to midnight on the first day, full height on middle days, midnight to end on the last day. The block on each day opens the same event.
- Month view: already uses `endDate` for any event, so the bar spans correctly. Check the label shows the start time on the first day only.
- Agenda/upcoming list, event detail, search results, share text: show "Dec 31, 11:00 PM - Jan 2, 2:00 AM".
- Widget (`src/widget-cache.js`): `readSpans` already includes any event with a later `endDate`. Extend the "Until 2:00 AM" carried label to the last day of a timed span, and treat middle days like an all-day row.

### Other code that reads start/end

- Series edits (`PROPAGATE` in `App.jsx`) only shift `endDate` for all-day events. Leave as is, since repeats cannot span days in v1.
- Busy-time shadows already copy `endDate`. The duplicate check that matches shadow to source by `date/start/end` should also compare `endDate`.
- ICS import: a timed DTEND on a later date sets `endDate`. ICS export: timed DTEND uses `endDate || date`. Web-calendar subscriptions (`useWebCalendars.js`) use the same parser and get the fix for free.
- Reminders fire from `date` + `start`, so they need no change.

What does NOT change:
- All-day events, repeat rules, sync, invites, groups, Hyperbee key layout (`events:{date}:{id}` stays keyed by the start date).

## Compat

Shared calendars will have members on older versions for a while.

- Old peers receive and store `endDate` on timed events without complaint, since the field already exists in the schema.
- Old month view and day lists show the event on every day it covers, which is correct.
- Old day/week time grids draw it on every day using the start and end times as if it were one day, so a Dec 31 11 PM - Jan 2 2 AM event shows a short 11 PM block on each of the three days (or a 30-minute stub where `end < start`). The data is intact and is shown correctly once they update.
- If an old peer edits the event and toggles All day off, it clears `endDate`. Their LWW write then wins. Same risk already exists for every field an old version does not know about. Accepted.
- No migration. Existing overnight `end < start` records keep working through the wrap rule.

## Verify

- Unit tests: span-splitting helper (first/middle/last day pieces, DST days, `end < start` legacy wrap), ICS round-trip of a timed multi-day event, duration-preserving start change, save-time validation.
- `npm run verify` green and desktop UI bundle builds.
- Device (rule 24): on the Android emulator and iOS Simulator, create Dec 31 11 PM - Jan 2 2 AM, check month, day, week, agenda, detail and widget. Edit it on one peer and confirm the other shows it (emulator + TCL pair). Install the previous release on one side and confirm the old view degrades as described above with no crash.
- Desktop: same checks in the Electron build.

## Rollback

Revert the PR. Events saved with a timed `endDate` keep the field. Reverted builds show them like the "old peers" case above (correct in month and lists, short block in the time grid). Nothing to clean up in stored data.

## Open questions

- Should the time grid show a small "continues" marker at the top/bottom edge of a split block? Proposed yes, matching the month-view continuation arrows.
- Maximum span for a timed event? Proposed none, same as all-day.
