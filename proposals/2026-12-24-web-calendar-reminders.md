# Reminders for web calendars

**Goal** - each web calendar gets a "Reminders" switch, off by default, so its events can send the same alerts as the user's own (GitHub #481, TODO #237).

**Tier** - T2 (new synced field on the subscription record). No wire or op change.

## Scope

- **Field.** `subscription:{id}` gets `reminders: true` when the switch is on, and no field when it is off. It syncs to linked devices with the rest of the record, so every linked device sends the alerts, as with the user's own events.
- **Switch.** In the web calendar's sheet on phones and its window on desktop, under the color: "Reminders", with "Alerts for this calendar's events, using your default reminder".
- **Alerts.** Each event gets the user's default reminder, and timed events also get "is starting now". With the default set to "None", only the second. No per-event reminders: web events are read-only.
- **Limit.** Phones schedule the next 50 alerts, because iOS allows 64. Today those are the 50 soonest. Web calendars may fill at most 20 of them, soonest first, so a busy one cannot push out the user's own. The list is rebuilt each time the app opens.
- **Morning summary.** Counts events from web calendars with the switch on. Today it can say "No events today" when a web calendar has some.
- **Time zone.** Events are converted with the time zone the UI passes in, as reminders already do, because the worklet keeps the zone it started with.
- **Rescheduling.** After a download that changed the file, and after the switch, the color or the calendar itself changes.

Built in `computeUpcomingReminders` and `scheduleMorningDigest`, using `listWebEvents` from #488. The native alarm code does not change.

**Not changing:** how web calendars download (only while the app is open), group sync and the user's own reminders. A calendar that is switched off in the list still sends reminders if this switch is on, as decided for other calendars on 2026-11-04.

## Compat

- **Existing web calendars** have no field, so nothing changes until the user turns the switch on.
- **Older linked device.** It ignores the field and sends no alerts. If the user edits that web calendar there, the old code drops the field and the switch turns off everywhere. The user can turn it back on.
- **Downgrade.** The field is ignored.

## Known limit

If an event moves on the website while the app is closed, the alert still fires at the old time. It is corrected at the next download.

## Verify

- Unit tests: off by default, survives an edit, limit of 20, default reminder "None", all-day events, morning summary, two time zones.
- Two linked devices in the headless harness: the switch arrives on the other one. With 1.0.66 as the second device, an edit there turns it off and nothing else breaks.
- TCL and iPhone Simulator: a test calendar with an event a few minutes ahead sends both alerts, and none after the switch is turned off.
- Desktop: the same, in a real window.
- `npm run verify` passes.

## Rollback

Revert the PR. Scheduled alerts are replaced the next time the app opens and the field stays unused.

## Open questions

None. Tim chose the switch per calendar, off by default, on 2026-12-24.
