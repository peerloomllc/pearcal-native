# Calendars that stop opening after cleanup

Tier: T2 (data on the device). No wire change. TODO #255.

## Problem

`retainBase` deletes blocks from this device's own log. One of them holds the address of the signed checkpoint (Autobase's `digest`), written once and pointed back to by every later block. With about 260 changes or more, and nobody else online who has that block:

| | 1.0.66 | #513 | Prototype |
|---|---|---|---|
| Creator restarts: does the calendar sync again? | never opens | never opens if already damaged | opens in under 1 s |
| Someone joins a damaged calendar | 0 of 340 events | 0 | 340, 6 s after the creator's phone opens the new version |
| Personal calendar of linked devices, after a restart | never opens | not tested | opens |
| A new device linked to it | 0 of 400 | 0 if already damaged | 340 of 340 |

Events stay visible, because they come from the local database. There is no error. Cleanup is in every version since 1.0.33. This may also be what happened to the user in #233.

`@peerloom/core` had the same bug and fixed it by never clearing the device's own log. PearCal has its own copy of the code, so it did not get that fix. Apps on `@peerloom/core` are not affected.

## Change

1. **Never clear this device's own log** (`retainBase`). Same rule as `@peerloom/core`. Other people's logs are still cleared, except the first 32 blocks (#513).
2. **Repair a damaged calendar.** If the block is missing from the device's own log, Autobase no longer waits for it. The device writes the address again as soon as the calendar opens. This is a small addition to `patches/autobase+7.28.1.patch`, needed for the desktop app too.
3. **Let people join a damaged calendar.** When the start of the creator's log is gone, the joining device reads the address from the end of it. The invite already contains that log's key, so nobody else has to be trusted.

## Not chosen

Sending the address in a message between members. It worked for members other than the creator too, but it changes the protocol and a newcomer would trust any member's word for it. It is only better when the creator's device never comes back.

## Cost

A device keeps its own changes for good: about 0.6 MB per 1,000 changes, measured.

## Compatibility

- Damaged calendars are repaired once the creator's device runs the new version. The person joining needs it too.
- An older version can still join a calendar that is not damaged.

## Open risks

- Change 2 is in the sync library. A device that repairs itself signs again from its current state.
- If a calendar changed signers, the address can be in another device's log, and that device must update as well. Not tested yet.
- One of 6 runs with three members stopped during setup, on 1.0.66, without an error.

## Tests

Done on the prototype, engines only: creator restarts alone, damaged calendar with one and with three members, member who joined halfway, old version joining, personal calendar with a new linked device. Unit tests pass (878, before change 1 was simplified).

Still to do when building: events made while the calendar was stuck are sent after the repair, a calendar whose signers changed, `linked-*` and `fast-forward-events` harnesses, `retention-safety.js`, the desktop patch, TCL and iPhone Simulator with data damaged by 1.0.66, `npm run verify`.
