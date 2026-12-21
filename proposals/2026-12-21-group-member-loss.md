# Stop group writes from dropping members (#207)

**Goal** - a device whose copy of a group is out of date must not be able to remove members for everyone, and members already lost this way should come back without anyone leaving or rejoining.

**Tier** - T3. It changes which group-record writes carry a full member list. No new keys, fields, IPC methods, topics or Autobase ops, and `apply()` is unchanged, so every version already reads the new writes correctly.

## What happened

Reported by Tim on 2026-12-21. He owns a group made on Android; a second member is on an iPhone; a PeerLoom Seeder follows it. His desktop (a paired sibling of the Android) had not been opened for a while. He opened it, it joined the group and updated to 1.0.63, and the iPhone member then vanished from the member list on every device: desktop, Android and iPhone.

The desktop journal shows it joining the group (`g36h8zm`) at 08:17:09 and logging `base error (joinGroup): Atomic state must flush to parent`, then updating. The relaunched app's output went to `/dev/null`, so the write that dropped the member is not in any log.

## Why it can happen

`apply()` decides how to merge an incoming group record by one test: if its `members` list contains the owner, it is the full truth and replaces the list. Anything else is merged in and can only add (`src/bare.js` around line 7933).

Several writes send `{ ...localCopy, updatedAt: now }` with the owner in it, from whatever the sending device has locally:

| Where (`src/bare.js`) | When | Who sends it |
| --- | --- | --- |
| ~10685, after granting a new writer | 2 s after any device's first writer-announce | any owner or member device |
| ~10445, identity patch | an announce carries a verified identity the record lacks | the owner identity, any of its devices |
| ~4276, owner writerKey stamp | group opens on the owner's device | owner, skipped on paired siblings |
| `putGroup:sync` from the UI | rename, colour, nickname | whoever edits |

A device that is still catching up holds an old copy. When it hears an announce from a device it has not recorded before (on a desktop that has just joined, that is every device in the group), it waits 2 s and re-sends that old copy as the full truth. The member who joined after the old copy was made is removed for everyone. This is the likeliest path for #207. The identity patch can do the same. A UI edit made right after catching up can too.

## Change

1. **Automatic re-sends become merges.** The post-grant re-send and the identity patch send only the members they mean to add or update, without the owner's entry. Every version's `apply()` already treats a record without the owner as add-only, so these writes can no longer remove anyone. The joiner's own broadcast already carries their real name, which is what the 2 s re-send was waiting for.
2. **Full-list writes stay only where a removal is meant.** Kick, leave, approving a rejoin, the duplicate-identity cleanup (~10655) and the owner's own writerKey stamp keep sending the full list, as today. They act on purpose and on fresh state.
3. **UI edits keep the full list but merge first.** Before `putGroup:sync` appends, it unions in any member the base's current view has that the outgoing record lacks and does not list in `removedMembers`. This covers a device whose local mirror is behind its own view. It does not cover a device whose view itself is behind, which is why (1) matters more.
4. **Self-repair for members already lost.** When a group opens and this device is a writable non-owner member who is neither in `members` nor in `removedMembers` of the view, it re-sends its own member record (the existing broadcastSelf, which is a merge) once, ignoring the `selfBroadcasted:` flag. Tim's iPhone member reappears once their phone runs this version and opens PearCal.
5. **Keep the desktop's log.** The desktop writes worklet output to a rotating file in its data folder, so the next report has evidence. Separate small PR.

## Not changing

- `apply()` and its owner-present test. Changing the merge rule would make old and new peers build different views from the same history.
- Per-member timestamps (a cleaner long-term model) are left for a later proposal; they need a version-gated rollout (`rolloutGate.js`).

## Tests

- Unit: the post-grant re-send and identity patch build records without the owner; `apply()` fed a stale-copy re-send keeps every member.
- Unit: self-repair fires once for a member missing from `members` and absent from `removedMembers`, and not for a removed member.
- Two-peer: desktop-style late joiner (old local copy) receives announces; the member list on the other peer is unchanged.
- Device: Android emulator (owner) + TCL or iPhone (member) + Linux desktop sibling opened late; the member list stays whole on all three.

## Open question

- Ship (1) to (4) together, or (1) and (4) first since they are the smallest and cover Tim's case?
