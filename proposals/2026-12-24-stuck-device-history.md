# Repair stuck linked devices that have a long history (#233)

**Goal** - a linked device stuck one-way (#210) recovers however much history it has, and when that history is already gone the user has a way out that keeps their events.

**Tier** - T3. Changes when old blocks are deleted and when a device moves to a new writer core. No new messages or Autobase ops.

## What happens

The #210 repair works only on devices with little history. A user with iPhone 1.0.65 and desktop 1.0.66 stayed one-way until they reset the desktop and reinstalled the iPhone.

Reproduced with engines on those versions: a device stuck on 1.0.63, then updated.

| Stuck device | Released versions | Prototype |
| --- | --- | --- |
| Little history | heals in 16 s | heals in 16 s |
| 200 events | not run | heals in 16 s |
| 400 events, other device on this fix since before the history grew | not run | heals in 16 s |
| 700 events, same | not run | heals in 16 s |
| 400 events, old blocks already deleted on both | still stuck after 2 min | still stuck |
| Base closes itself after opening (`treeHash` error) | nothing syncs | heals on first open, also with a 1.0.66 sibling |

We do not have the user's data, so their cause is likely, not proven.

Three things go wrong:

1. **The repair never starts.** `retainBase` deletes blocks older than the last 256. Opening the stuck base then waits forever for deleted blocks, and the repair runs only after opening. It also needs block 0 of the local core and the sibling's `remoteContiguousLength`, which retention removes too.
2. **Nobody can replay the history.** A new core has to read it from the start or skip ahead to a signed checkpoint. The stuck device is one of two signers and never signs, so there is no checkpoint: 4 of 817 view entries were signed. Both devices had deleted the stuck device's first 159 blocks.
3. **A new device cannot join either**, for the same reason.

## Change

1. **Recognise a stuck device before opening.** Autobase stores `autobase/local` on the core a base was started from and never removes it. A local core that has it, on a device with `adoptedFromPair`, no `ns` and a different base key, is stuck. This replaces the block 0 check.
2. **Move without the old core when it cannot be used.** If the base does not open within 10 s or closes itself, move to the new core at once and ask a sibling for write access (`personalWriterRequest`, #209). Otherwise the old core grants the new one first, as now.
3. **Wait for the grant itself.** Move once a sibling has the grant block or a later one.
4. **Keep history until a checkpoint covers it.** `retainBase` skips a base whose view has more than 256 unsigned entries. This applies to group calendars too.
5. **A way out when the history is gone.** Linked devices gets **Start linking over**, with a confirmation. The device makes a new personal base from its own saved data, and the user links the other devices again with the normal pairing. Events on both devices are kept and merged. The "This device can't send changes yet" line points to it.

Changes 1 to 4 are in the prototype. Change 5 is not.

## Cost

Calendars whose signing is stuck will use more storage, because nothing is deleted until signing works again. Tim's five-member group had 2,825 of 69,269 entries signed, so it would stop deleting. `runIndexerPolicyTick` already works on that cause for groups.

## Compatibility

Changes 1 to 3 need this release on the stuck device, and 1.0.64 or later on the other. Change 4 helps only from the moment a device updates. Change 5 needs this release on the device that starts over, and the others can be on 1.0.65 or later.

## Open risk

An event deleted on one device while the other was stuck can come back after **Start linking over**, because the new base does not know about the deletion. The confirmation says so.

## Tests

- `linked-own-log.js` gets a long-history case and a base that closes itself. The prototype passes the existing cases (29 checks repairing from 1.0.63, 18 joining) and `linked-two-way.js`.
- New: start over with lost history, link again, both ways, events from both devices kept.
- Unit: recognising a stuck core, holding the grant, when retention may delete.
- Group calendars: a normal group still gets its old blocks deleted.
- Devices: Start linking over on the TCL and an iPhone Simulator.

## Found while building

- **A device or person that joins late got nothing.** Retention also deleted the first blocks, which a joining device needs to find the signed checkpoint. On 1.0.66 a device linked to one with 400 events, and a person joining a calendar with 400 events, both stayed at 0. `retainBase` now keeps the first 32 blocks. This helps only bases whose first blocks are still there.
- **Set-up phones could not take a pairing code.** Linked devices gets **Scan a pairing code**, which the desktop app already had.
- **Deletions:** a device that already deleted an event sends that deletion again when a linked device publishes the event once more. This covers most of the open risk above.
- **Compatibility of change 5:** a stuck device on 1.0.66 did not recover when another one started over, and one on 1.0.65 missed older events. Every device needs this release.
