# Let a half-linked device finish linking by itself (#209)

**Goal** - a linked device that never got write access to the personal base asks for it again until it gets it, and the app says when a device cannot send its changes.

**Tier** - T3. Adds one message type on the existing device-pair channel. No new keys, topics, Autobase ops or `apply()` changes.

## What happened

A user emailed on 2026-12-21: desktop (Ubuntu/Zorin) and iPhone, paired from the desktop. Changes go from the iPhone to the desktop but not back.

Pairing ends with three messages on the pair channel: the first device sends `granted` (mnemonic, personal base key), the new device opens the personal base and replies `personalWriter` with its writer key, and the first device appends `{ addWriter }` and replies `complete`.

If the first device is not there for the last step (its app was backgrounded, closed or lost the connection), the new device keeps the personal base, lists both devices and receives every change, but stays read-only. Every personal write is guarded by `personalBase.writable` and quietly stays local. Nothing retries: groups have `reannounceUnwritableGroups()`, the personal base has nothing. The UI never shows `writable`.

Reproduced with two real engines (`test/harness/linked-half-paired.js`, a test copy of the first device drops `personalWriter`):

| Step | Result |
| --- | --- |
| New device joins the personal base | yes, lists 2 devices |
| First device restarts on normal code, adds an event | reaches the new device |
| New device becomes writable within 30 s | no |
| New device's event reaches the first device | no |
| Restart the new device and pair again | writable, its earlier event arrives |

A normal pairing syncs both ways (`test/harness/linked-two-way.js`, all pass).

## Change

1. **Ask again.** While the personal base is open and not writable, the device sends `{ type: 'personalWriterRequest', bootstrap, writerKey, sig }` on every open pair channel: when a channel opens and on each realtime tick (15 s). `sig` is an ed25519 signature by the identity key over `pearcal-personal-writer:<bootstrap>:<writerKey>`. It stops once the base is writable.

2. **Grant it.** A device with a writable personal base that receives the request checks that `bootstrap` is its own personal base key, that `sig` verifies against its own `identityPublicKey` (linked devices share one identity, so only a holder of the same recovery phrase can sign), that the key is not already a writer, and that there is no `blockedWriter:personal:` or `deviceMetaHidden:` marker for it. Then it appends `{ addWriter: writerKey }` through `safeAppend`, as pairing does. Handled outside `_pairSession`, so no pairing needs to be in progress.

3. **Say so.** Linked devices (phone page and desktop modal) shows a line when this device is linked but not writable: "This device can't send changes yet. Open PearCal on another linked device to finish linking." It disappears once writable. The brief read-only moment right after a normal pairing may show it for a few seconds.

Writes made while read-only are already flushed when the base becomes writable (`runPersonalConsolidation` on the `writable` event, TODO #191), so nothing is lost.

## Security

The request proves the sender holds the shared identity secret, which comes only from the recovery phrase. Anyone holding it can already pair a new device, so this grants nothing new. Removing a device from the list is cosmetic today (it does not revoke access, TODO #95 v2); the grant still skips devices with a hidden or blocked marker so a removed row does not come back by itself.

## Compatibility

Older versions ignore unknown pair-channel message types, so an old first device does not grant; the half-linked device keeps asking harmlessly until that device updates. Both sides need this release for the self-repair. The workaround for anyone affected now: close the new device's app and pair again.

## Tests

- Unit: request building and checking (signature, wrong bootstrap, wrong identity, already a writer, hidden or blocked key).
- `test/harness/linked-half-paired.js` flipped to expect the new device to become writable within 60 s of the first device coming back, without pairing again, and its earlier event to arrive.
- `test/harness/linked-two-way.js` stays green.
- Devices: pair the Android emulator with a desktop engine, cut the last step, confirm the warning shows, then clears and events sync once the other device is back.
