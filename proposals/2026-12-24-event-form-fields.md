# Choose which fields the event form shows

**Goal** - people can hide the parts of the event form they never use (GitHub #482 request 5, TODO #248).

**Tier** - T2 only because it adds a persisted profile field. The field stays on the device: `updateProfile` sends linked devices only the name and photo. No wire, op or IPC change.

## Scope

- **Setting.** Settings, under Events: "Event form", a list of switches, all on. Phones and desktop. Each device has its own choice, like the other settings there.
- **Can be hidden:** Repeat, Reminders, Groups, Share busy time (phones only), Meeting link, Location, Notes, Private notes, Who can edit.
- **Always shown:** title, all day, dates, times, and the calendar picker when there is more than one calendar.
- **Field.** `profile.hiddenFields`, a list such as `['location', 'privateNote']`. Missing or empty means everything is shown. Unknown names are ignored.
- **A field with something in it is always shown**, so nobody edits an event without seeing its location or groups. Reminders count as filled when they differ from the default reminder, and "Who can edit" when it differs from what a new event starts with.
- **"Show all fields"** at the bottom of the form, when something is hidden. It lasts until the form closes.

Hiding only changes what is drawn. A new event still gets the default reminder and the default group, and saving an event never clears a hidden field.

**Not changing:** the event detail view, the order of the fields and what is saved with an event.

## Templates: not included

The request also asks for reusable templates. Two things already do most of that: phones suggest earlier titles while typing and fill in the time, location and meeting link, and Duplicate copies an event. Templates would add a new kind of synced record, plus screens to make, edit and delete them. Bringing the title suggestions to desktop is smaller and needs no new data, so that becomes its own TODO item.

## Compat

- **Existing users** have no field, so nothing changes until they turn a switch off.
- **Older version or downgrade.** The field is ignored and kept.
- **Linked devices** never receive it.

## Verify

- Unit tests for the rule that decides what is shown: nothing hidden, hidden and empty, hidden and filled, default and other reminders, unknown names.
- TCL and iPhone Simulator: hide fields, create an event and check it has the default reminder, edit an event with a hidden location, "Show all fields", restart.
- Desktop: the same in a window.
- `npm run verify` passes.

## Rollback

Revert the PR. The field stays unused.
