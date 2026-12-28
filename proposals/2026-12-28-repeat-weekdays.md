# Repeat on several weekdays, delete this and the following events

**Goal** - one event can repeat on several days of the week, and a repeating event can be ended from a chosen date on (GitHub #516, TODO #257).

**Tier** - T2. Adds one optional field to an event, which linked devices and group members receive. No new op, topic, key or IPC message.

## Scope

**Weekdays**

- With Weekly, Every 2 weeks or a custom number of weeks, the form shows seven day buttons, on phones and desktop. The day of the event's date is always on and moves with the date.
- New field `recurrenceDays`, for example `[1, 2, 3]` for Monday to Wednesday, numbered like `getDay()`. It is only written when more than one day is chosen. `recurrence` stays `weekly` or `biweekly`.
- `stepRecurrenceDate` goes to the next chosen day in the same week, or to the first chosen day N weeks later. Weeks start on Monday here, whatever "Start week on" says, so every device gets the same dates.
- Changing the days counts as a change of the repeat rule: the affected events are made again, as today.
- Calendar files and web calendars: `FREQ=WEEKLY;BYDAY=MO,TU,WE` is read and written. Today it arrives as a single event. With an interval above 1 and `WKST` other than Monday it still does.

**Deleting**

- Phones: "This & Future" joins "This Event" and "Entire Series", laid out like the edit sheet.
- Desktop: the same three choices. Today it can only delete one event of a series at a time.
- "This & Future" deletes those events and sets the end of the series on the ones that stay (`repeatForever: false`, `recurrenceEnd` = the last date left). Without that, a series that repeats forever would fill up again.
- Who a deletion reaches doesn't change. On phones, someone who didn't create the event removes it only for themselves, so the new end date stays on their device too.

Editing already offers all three choices on phones and desktop.

**Not included:** weekdays with a monthly repeat ("every month" in the request), and the limit of 500 events per series. Five days a week reaches that limit after about two years.

## Compat

- **Older versions** store every date as its own event, so they show all the right days without knowing the field.
- **Changing the repeat rule in an older version** makes the series again with one weekday.
- **Repeat forever:** an older version adds the next year itself, about nine months after the event was made, and only for one weekday. On linked devices that can reach the updated ones for events outside shared calendars. Updating before then avoids it.
- **Existing events** have no field and behave as before.

## Verify

- Unit tests: stepping by 1, 2 and 3 weeks, across a new year, Sunday with Monday; top-up of a forever series; single-day series unchanged; calendar file round trip, also across time zones; planning a "This & Future" delete, at the first, a middle and the last event, forever and with an end date.
- TCL and iPhone Simulator: create Monday to Wednesday, change the days, delete each way, restart.
- Full desktop app: the same, plus a shared calendar with a 1.0.67 copy that must show the same dates after creating and after "This & Future".
- `npm run verify` passes.

## Rollback

Revert the PR. Events already made stay on their dates; the extra field is ignored.
