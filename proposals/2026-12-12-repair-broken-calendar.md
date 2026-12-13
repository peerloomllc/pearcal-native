# Repair broken shared calendars in place (#156)

**Goal** - diagnose why a shared calendar has stopped syncing and give users an in-place repair path (local resync, local store rebuild or owner-run calendar reset) so they never have to recreate a group and re-enter events by hand.

**Tier** - T2 (adds a new control-channel message for owner-signed migration markers, a new local-rebuild IPC method and a user-facing repair flow built on the existing `rekeyGroup` / `commitRekey` / `adoptGroupMigration` pipeline). No wire-breaking change to Autobase ops or Hyperswarm topics.

## Scope

### 1. Diagnosis (`src/lib/calendarHealth.js` + `getGroupHealth` IPC)

Classify a shared calendar into one concrete state so the UI shows the right action instead of one generic warning:

- `healthy` - synced recently, base open and writable.
- `keyless` - encrypted group missing its local `encryptionKey` (already handled by `KeylessNotice` + fresh invite paste).
- `broken-local` - `group.brokenAt` is set because the local Autobase failed to open on disk.
- `quorum-stalled` - base is open, `indexers.behindPct >= 50` (with `total >= 100`) or `base.writable === false` after grace period while other members exist, and automatic `#159` signer repair cannot run because a majority of declared signers is unreachable.
- `stale` - base is open and healthy locally, but nothing has arrived from peers for 48 hours (`classifySyncHealth`).

### 2. One-tap local repair (any member, single device)

- **Retry sync** (shown on `stale`): calls existing `resyncGroup(groupId)` (bounces Hyperswarm topic, re-broadcasts `writer-announce`, downloads writer cores and runs `base.update()`), with inline progress and result ("Synced just now" or "Still no response from other members").
- **Rebuild local copy** (shown on `broken-local` and as a secondary action on `stale` when Retry sync fails): new IPC `rebuildLocalGroup(groupId)`.
  - Requires `groupKey` (and `encryptionKey` if `encrypted`) on the local group record.
  - Closes the damaged base (if open), leaves the topic, moves the group's local corestore namespace aside (so storage audit reclaims it instead of reusing corrupt blocks), clears `brokenAt` / `brokenError` and calls `joinGroup(record)` fresh.
  - Local mirrored events stay visible while peers re-sync, and identity-match (`identityPublicKey`) lets any online member re-admit this device as a writer without a new invite.
  - If the user is the sole member and the base cannot open, falls back to "Make a copy you own" from local mirrored events.

### 3. Owner-run calendar reset (cross-peer, for permanently stuck quorum)

Builds directly on the existing `rekeyGroup`, `commitRekey` and `adoptGroupMigration` code in `src/bare.js`:

- **New IPC `resetBrokenGroup(groupId)`** (owner only):
  - Runs `rekeyGroup(groupId)` -> `commitRekey(groupId)`, falling back to local mirrored `NS.events` when `oldBase.view` is unreadable.
  - Generates a fresh `encryptionKey` (when the old group was encrypted) and includes `newEncryptionKey` in the signed migration marker so adopting members land on the new encrypted topic directly.
  - **Dual delivery of the signed migration marker:**
    1. Still attempts `safeAppend` into `oldBase` (for groups where quorum still works).
    2. Also sends the same owner-signed migration marker over `activeChannels` whenever a peer connects on the old group's Hyperswarm topic, and keeps announcing the old topic for a grace window (30 days or until all active members have joined the new base). Because Hyperswarm connections do not depend on Autobase quorum, members on a quorum-dead calendar still receive the verified marker and auto-adopt the new base via `adoptGroupMigration`.
  - **Owner invite fallback:** if a member never overlaps with the owner while the old topic is open, the owner can still share a normal invite link to the new calendar (and existing events are already there).
- **UI (phone `src/ui/App.jsx` and desktop `src/ui-desktop/components/GroupSettingsModal.jsx`):**
  - Replace the dead-end "Remove this group" banner on `broken-local` with "Rebuild from peers" (plus "Remove this group" as secondary).
  - Add "Try syncing now" to `SyncHealthNotice`.
  - Surface the owner-only "Reset calendar" button on `quorum-stalled` (and behind Group Settings > Advanced when a group is `stale`), with a plain-language confirmation explaining that events and members carry over to a fresh calendar log.

What does NOT change:
- Keyless repair (`repairKeylessGroupFromInvite` / `reconcileGroupEncryptionKey`) stays as is.
- Automatic `#159` signer trimming (`indexerPolicy.js`) stays the primary fix whenever a majority of signers is reachable.
- No change to personal calendars, birthdays, private notes, reminders or invite link format.
- No change to `removeBrokenGroup` (still available as the escape hatch).

## Compat

- **Old peers on `resetBrokenGroup`:**
  - Peers on builds that already have `adoptGroupMigration` (and receive the marker via `oldBase`) auto-adopt if the old group was unencrypted or kept the same key.
  - Peers on older builds that do not understand the control-channel migration message ignore unknown control messages safely; the owner can send them a regular invite link to the new calendar, which works on every build.
- **Signature verification:** control-channel migration markers are verified with the exact same `verifyMigrationMarker` check against the old group's `ownerIdentity` / `ownerPublicKey`, so a non-owner or removed member cannot redirect a group.
- **No data loss:** old group records are marked `migratedTo` rather than hard-deleted, and local events are rewritten to the new group ID only after the new base is persisted and open.

## Verify

- `npm run verify` green (unit tests + bare bundle + UI bundle check) and desktop UI esbuild bundle green.
- Pure unit tests (`test/calendarHealth.test.js`): every classification state (`healthy`, `keyless`, `broken-local`, `quorum-stalled`, `stale`) and precedence order.
- Harness tests (`test/harness/`):
  - `rebuildLocalGroup` recovers a peer whose local group namespace is corrupted while another peer is online, preserving events and restoring writability.
  - `resetBrokenGroup` on a **quorum-dead** calendar (2 of 3 indexers permanently gone) moves the owner and a surviving member to the new encrypted base over the control channel, carrying all events across without re-inviting.
  - Forged migration marker from a non-owner on the control channel is rejected.
- Real-device verification on the preserved `TCL owner` stuck calendar specimen (`#159`) before shipping, keeping a backup of the TCL store first if needed.

## Rollback

- Purely additive IPC methods, control-channel message type and UI buttons.
- Reverting the PR removes the repair buttons and control-channel handler without touching any existing Hyperbee keys or Autobase records. Any calendar already reset before rollback remains a normal valid shared calendar.

## Open questions

1. **Key rotation on reset:** should `resetBrokenGroup` always mint a fresh `encryptionKey` for encrypted groups, or reuse the existing one so older peers that only read `oldBase` markers can adopt without an invite? (Recommended: mint a fresh key for clean isolation, since older peers can always take an invite link.)
2. **Non-owner visibility on `quorum-stalled`:** when a non-owner's calendar is quorum-stalled, show "Ask the owner to reset this calendar in Group Settings" rather than letting a non-owner fork the group? (Recommended: yes, owner-only reset prevents competing forks.)
