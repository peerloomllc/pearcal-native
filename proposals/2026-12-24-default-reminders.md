# Several default reminders

**Goal** - new events can start with more than one reminder, for example a day before and 30 minutes before (GitHub #482 request 6, TODO #246).

**Tier** - T2 only because it adds a persisted profile field. The field stays on the device: `updateProfile` sends linked devices only the name and photo. No wire, op or IPC change.

## Scope

- **Setting.** "Default reminders" under Settings, Events, on phones and desktop. Up to three, the most an event can have, or none. It uses the same reminder list as the event form.
- **Field.** `profile.defaultReminders`, a list such as `[1440, 30]`. An empty list means none.
- **Where it applies**, the same places as today: new events, group events that arrive from others, and web calendars with reminders switched on.
- **One shared function** reads the setting. Today six places each read `defaultReminder` themselves.

**Not changing:** events that already exist, the "starting now" alert, and the limits of 50 scheduled alerts and 20 for web calendars. With three reminders per event those 50 cover fewer days ahead. The app fills them again as it does now.

## Bug fixed along the way

"Morning of (9 AM)" and "Day before (9 AM)" can be chosen as the default, but new events and arriving group events then get no reminder. They are stored as -1 and -2, and the code takes anything not above 0 as "none". Found by reading the code. The shared function treats only 0 as none.

## Compat

- **Existing users** have no list, so their `defaultReminder` is used, or 15 minutes if that is missing. Someone who chose one of the two 9 AM options starts getting those reminders on new events.
- **Downgrade.** The app also keeps `defaultReminder` set to the first entry (0 for none), so an older version uses that one.
- **Changed in an older version, then updated again.** The list counts only while its first entry equals `defaultReminder`. Otherwise `defaultReminder` wins.
- **Linked devices** never receive either field.

## Verify

- Unit tests for reading the setting: no field, old field only, none, 9 AM options, a list, and a list that no longer matches. Web calendar alerts with two defaults, still 20 at most.
- TCL and iPhone Simulator: set two defaults, create an event and check both are there and scheduled, set none, set "Morning of", restart.
- Desktop: the same in a window.
- `npm run verify` passes.

## Rollback

Revert the PR. Older code uses `defaultReminder`. Reminders already on events stay.
