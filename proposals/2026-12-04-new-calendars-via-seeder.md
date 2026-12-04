# 2026-12-04 - New calendars reach your other devices through the seeder

**Status**: Approved 2026-12-04 by Tim, with both open questions answered (see Decided).

## Goal

A calendar made or joined on one of your devices shows up on your other linked
devices even when the two are never open at the same time, as long as you have
a PeerLoom Seeder. Same bug PearOffice had (peerloom-seeder #24), fixed there by
`pearoffice/proposals/2026-12-04-new-files-via-seeder.md` (commit 1e9e202).

## Tier

T2. Devices act in a new way on a record they already fetch: the keyring on
the seeder. No new messages, topics or keyring fields, and no seeder change.
One new local field (`via` on the `recovered:{groupId}` row) that never leaves
the device. Joining a calendar also writes a `pseeder:` row, an existing
record type, under the apply rule that already lets any member add one
(`acceptRecord`, `src/lib/peerloomSeeder.js`). No apply rule changes. Pairing
a seeder already writes these rows as a non-owner member today.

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

7. **Joining adds your seeders.** See the next section.

## Joining a calendar adds your paired seeders

Today `pseeder:{seederKey}` rows are written in two places, both through
`plsWriteRow` (`src/bare.js` ~1920): `createGroup` adds every paired seeder to
a new calendar (~3779), and `pairPeerloomSeeder` adds a newly paired seeder to
every calendar this device is in (~1953), owned or joined. Joining by invite
writes none, so a joined calendar reaches your seeder only if someone else
added it.

**What the joining device writes.** For each paired seeder, one signed row,
built by `plsRecord.buildRecord`: `{ seederKey, writer, addedBy, addedAt,
updatedAt, v: 1, sig }`, with `writer` and `addedBy` its own profile
publicKey. It writes only when no row for that seeder exists at all. A live
row means someone already backs it up there. A revoked row means someone
turned it off, and writing again would be a re-admit, which only the owner
or that row's `addedBy` may do; the joiner leaves it alone.

**When.** A joiner cannot write until a member lets its writer in, and the
apply rule needs its publicKey in `members` first. So it runs in the
existing writable hook in `joinGroup` (`doBroadcastSelf`, ~3940), after the
member record is appended, then `plsSweep()`. A local flag
`plsJoinAdded:{groupId}` makes it run once, so a restart does not retry
after the person has changed the rows. B, opening a calendar through the
keyring, runs the same step once writable; it finds A's rows and writes none.

**Who may write it.** `acceptRecord` takes a first row (no existing row) from
any writer whose publicKey is in the calendar's `members`, when `addedBy`
equals `writer` and the signature checks. That is a non-owner member. Later
rows, such as a revoke, need the owner or `addedBy`. Old PearCal versions
store the row and ignore it.

**What other members see.** Every member registers the calendar with every
non-revoked seeder its rows name (`plsSeedersOf`), so their devices start
backing it up to the joiner's seeder too. The seeder stores it scrambled and
cannot read it. Settings lists the seeder under that calendar with "added
by" the joiner's name (`listPeerloomSeeders`). The owner can turn it off.

**A member who leaves or is removed.** Today nothing happens to their rows:
`leaveGroup` does not touch them, and after removal the member is no longer
in `members`, so it cannot change its own row. The other members keep
backing the calendar up to the departed member's seeder. This already
happens for anyone who paired a seeder, and joining makes it more common.
This change closes it with the existing rule:
- **Leaving** (the person's own leave or delete, before the base closes):
  revoke every row this device added, as `forgetPeerloomSeeder` does, then
  ask that seeder to drop the calendar. Best effort; if the device cannot
  write, the row stays and the owner can turn it off.
- **Removed by the owner:** the owner's device revokes the rows whose
  `addedBy` is the removed member's publicKey, in the same step. The owner
  may change any row.

A removed member still holds the calendar's keys, as today. Revoking stops
the seeder from getting new data. It does not take back what it already has.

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
- **Unit, joining:** a test beside `test/peerloomSeeder.test.js` for the
  rule this relies on: a first row from a non-owner member is accepted, from a
  non-member it is not, and a joiner's re-admit of a revoked row is refused.
- **Engines, joining:** in the same harness, the owner Ana creates a calendar
  with no seeder; A, paired with the seeder, joins it by invite. Once A is
  writable, Ana's view has `pseeder:{seederKey}` with `addedBy` A, and the
  seeder holds the calendar. With Ana offline, B opens it from the keyring
  and shows its events. A leaves: the row is revoked. Repeat with Ana
  removing A instead: Ana's device revokes it.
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
- **Taking back data a seeder already holds** after a member leaves. That
  would need the calendar's key changed, which PearCal does not do.

## Decided (Tim, 2026-12-04)

1. A solo calendar reached this way shows as "waiting" until A is online and
   never offers a copy. If A is lost for good, the way out is a phrase
   restore, which keeps the copy offer.
2. Joining a calendar by invite also adds your paired seeders, in this
   proposal.
