# 2026-12-04 - New calendars reach your other devices through the seeder

**Status**: Draft, waiting for Tim.

## Goal

A calendar made or joined on one of your devices shows up on your other linked
devices even when the two are never open at the same time, as long as you have
a PeerLoom Seeder. Same bug PearOffice had (peerloom-seeder #24), fixed there by
`pearoffice/proposals/2026-12-04-new-files-via-seeder.md` (commit 1e9e202).

## Tier

T2. Devices act in a new way on a record they already fetch: the keyring on
the seeder. No new messages, topics or keyring fields, and no seeder change.
One new local field (`via` on the `recovered:{groupId}` row) that never leaves
the device.

## What happens today

Phone A and laptop B are linked, with a seeder. A makes a calendar while B is
off, then A closes. B starts with only the seeder online and never gets it.

- Linked devices tell each other about calendars through the personal base
  (`groupMembership` ops, `src/bare.js` ~4659). That only works while both are
  online, because the personal base is never registered with a seeder
  (`src/bare.js` ~1638, `joinPersonalSwarm` ~4597).
- Each device keeps the keyring, an encrypted list of its calendars with
  their keys, on its seeders (`src/lib/keyringSync.js`). A writes the new
  calendar there within about a minute, and `createGroup` adds the seeder to
  the calendar itself (~3779), so the seeder holds both the key and the data.
- B never reads it. `write()` returns before any network call when nothing
  changed on B (~line 101), which is every timed check on an idle device.
- When `write()` does merge the seeder's copy, it keeps a linked device's
  calendar in the list but does not open it (header, lines 15-16).
- Only a phrase restore opens listed calendars (`src/lib/restoring.js` through
  `addRecoveredGroup`, `src/bare.js` ~2244), and only while `restore:pending`
  is set.

## Design

1. **Read on every timed check.** When nothing changed here, `keyringSync`
   still fetches each paired seeder's copy, merges it into `keyring:local` and
   takes in new calendars. It writes back only when this device has something
   to add, as today. That is one `keyring-get` per seeder per minute.
2. **Open what is new** (`takeNew`, after every merge in the check and in
   `write()`). For each calendar the merged keyring lists as not removed, call
   a new injected `addGroup(entry, seederKeys)` unless `skipGroup(groupId)`
   says no. `seederKeys` are the seeders that returned a copy.
3. **`skipGroup` in bare.js** is true when any of these hold:
   - a `groups:{id}` record exists (open, broken, `migratedTo` or `deleted`);
   - `keyringLeft:{id}`, `forgottenGroup:{id}` (`isForgottenGroup`),
     `deletedGroup:{id}` or `blockedFromGroup:{id}` is set;
   - a join is in flight (`_joinInFlight`) or listed in
     `personalMeta:pendingGroups`;
   - `restore:pending` is set (the restore opens them itself).
4. **Open through `addRecoveredGroup`**, which saves the record with its keys,
   sets the seeder hint (`_plsHints` and `recovered:{id}`) and calls
   `joinGroup`. It takes a new option so the row is
   `recovered:{id} = { ..., via: 'keyring' }`.
5. **No "make a copy" for these.** `recoveryStateFor` returns `'copy'` when no
   other member is listed. A calendar only you are in lists just your own id,
   so a linked device would be offered a copy of a calendar A still owns.
   With `via: 'keyring'` it returns `'waiting'`. B shows the events from the
   seeder and can write once A is online and lets it in.
6. **No gap for changes.** As in PearOffice: `poke()` defaults to the short
   settle (3 s), and only the minute check waits out `gapMs`. A calendar made
   just before A closes still reaches the seeder.

## Removal safety

- The keyring marks a calendar removed when a device leaves or deletes it
  (`isGone`, keyringSync ~82), and `groups()` drops removed items, so B never
  opens one. A's own `keyringLeft:` row stays, so A does not reopen it either.
- `addRecoveredGroup` deletes `keyringLeft:{id}`. `skipGroup` checks it first,
  so that delete only runs for calendars this device never left.
- Removals are pruned after 30 days. After that the calendar is no longer
  listed, so there is nothing to open. If a third device still has it, it
  lists it again and B opens it, which is correct.
- A calendar B left or forgot is skipped by B's own rows.

## Compat

Older builds keep today's behavior and write the same keyring, so mixed pairs
work, with the older device getting calendars only when both are online. Older code ignores
`via`, so after a downgrade a solo calendar may offer a copy until A is online.

## Verify

- **Unit, in `npm test`:** `test/keyringSync.test.js` with a fake `addGroup`
  and `skipGroup`. A calendar listed by a linked device is opened on the next
  timed check with no local change; one marked removed, or skipped, is not;
  one already open is not opened twice; the seeders passed are the ones that
  answered.
- **Engines, by hand:** `test/harness/new-calendars-via-seeder.js` on
  `test/harness/engines.js` (real `src/bare.js` processes on a local DHT) and
  `../peerloom-seeder`'s `createSeeder`, like `keyring-e2e.js`. It needs the
  sibling checkout and runs several processes, so it stays out of `npm test`.
  A pairs the seeder; B restores from A's words, finishes and pairs; B stops.
  A makes a calendar with an event, waits until the seeder's keyring lists it,
  stops. B starts alone with the seeder: the calendar is listed with its key,
  shows the event and reads `'waiting'`, not `'copy'`. A calendar left on B
  earlier is not brought back. Fails on master, passes on the branch.
- `npm run verify`.
- Emulator plus the TCL, linked, with the Linux seeder.

## Rollback

Revert the PR. Calendars already opened this way stay, as any joined calendar
does.

## Out of scope

- **Seeding the personal base.** That would carry everything linked devices
  share, but the base is not encrypted, so it needs its own T3 proposal.
- **Personal calendars and subscriptions.** They live only in the personal
  base, not the keyring. Personal events are in the sealed personal backup,
  but that is read only on a restore, and calendar names and subscriptions are
  not in it at all. A separate question that depends on the item above.
- **Calendars A joined by invite.** Joining does not add A's paired seeder to
  the calendar (only creating and pairing do). B will list it and open it,
  but sees its events only when the seeders its members added, or a member,
  are online.

## Open questions

1. A solo calendar reached this way shows as "waiting" until A is online, and
   never offers a copy. If A is lost for good, the way out is a phrase
   restore, which keeps the copy offer. Agree?
2. Should joining a calendar by invite also add this device's paired seeders,
   as creating one does? It would close the gap above. It writes a `pseeder`
   row to a shared calendar, so it may be its own proposal.
