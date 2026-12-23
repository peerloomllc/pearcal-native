# Leaving a calendar leaves it on all your linked devices (#229)

**Goal** - when someone leaves a shared calendar on one device, it goes from all their linked devices and stays gone, and the others no longer see them as a member.

**Tier** - T2. A new row in the personal base, which only a person's own linked devices read. Nothing changes in the shared calendar's own data, the invite or the pairing flow.

## What happens today

Confirmed on 2026-12-22 in the released 1.0.65 desktop app and on master in the Android emulator.

- Leaving on one device deletes its row from the shared list of calendars (`personalGroups:<id>`). Linked devices only act on that if the person was removed by the owner (`src/bare.js`, `del` + `groupMembership`). For a voluntary leave they keep the calendar, on purpose.
- When such a device next opens, it announces the person as a member again (self-repair, #449) and puts the calendar's row back (`joinGroup` calls `personalBaseAddGroup`).
- The device the person left on then sees a calendar it does not have, and joins it again.

So the person is listed again for everyone, and the calendar comes back on the device they left from.

## Change

1. **Record the leave.** When a person leaves (`syncMemberLeft` with their own id), write `personalLeft:<groupId>` = `{ groupId, leftAt }` to the personal base. Being removed by the owner, a deleted calendar and "remove broken calendar" do not write it.
2. **Act on it.** A linked device that has the calendar, with `joinedAt` not later than `leftAt`, removes it locally the way the leave button does (`deleteGroup` and `leaveGroup`). It tells the others with `memberLeft` only if their member list still has the person.
3. **Do not come back.** Once a leave is recorded, a `personalGroups:` row only makes a device join if it carries `afterLeave`, the time of the leave it came after. The date alone is not enough: 1.0.65 writes the row again when it starts, sometimes with the current time. A device also checks for the leave before it puts its own row back or announces the person again.
4. **Rejoining works.** A new join gets a `joinedAt` later than the recorded `leftAt`, even if that device's clock is behind, so the newest of the two wins on every device.
5. **Offline.** If the personal base cannot be written at that moment, the leave is kept on the device and written when it can be. A linked device that was off acts on it when it next syncs, also when it is brought up to date by fast-forward (`viewCatchUp.js`).
6. **Say so.** The leave confirmation mentions the other devices, only when there are any: "This also removes it from your other linked devices."

## Old and new versions together

Linked devices must build the same view from the same history, whatever their version. The new row is therefore sent as the existing `put` of type `groupMembership`, which old versions store as it is. It has no `groupKey`, so they do not try to join anything. No version gate is needed.

| Left on | Linked device | Result |
| --- | --- | --- |
| new | new | gone on both, stays gone |
| new | old | gone on the new one and stays gone. The old one keeps it until it is updated, and lists the person again when it opens |
| old | new | as today, the leave is not recorded |

When the old device is updated, it finds the recorded leave and removes the calendar.

## Limits

- A calendar left on one device before this change stays on the others. Leave it there too.
- If the linked device opens without a connection to the person's other devices, it does not know about the leave yet. It can list the person again until it syncs, then removes the calendar. The owner then gets a second notice that they left.

## Rollback

Old versions ignore the row, so going back to 1.0.65 behaves as 1.0.65 does today.

## Tests

- Unit: which of join and leave wins, including a clock that is behind; an old row does not cause a join; removal by the owner writes no leave.
- Engines: leave with the linked device on, off, and offline from the others; restart both; rejoin by invite; fast-forward; three linked devices; each mixed version pair above.
- Every member's list is checked after restarts, not only on the person's own devices.
- Devices: Android emulator or TCL with the desktop window, and the iPhone Simulator with the desktop window, both directions.
