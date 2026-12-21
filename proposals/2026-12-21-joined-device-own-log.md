# Fix one-way sync when a device with its own personal base joins another (#210)

**Goal** - a device that already created a personal base can join another device and sync both ways, and devices already stuck one-way recover after updating, with no reset or re-pairing.

**Tier** - T3. Changes which writer key a joined device uses. No new messages, ops or `apply()` changes.

## What happens

Tapping **Add a device** (phone) or **Pair another device** (desktop) runs `enablePersonalSync()`, which creates a personal base even if the user cancels. If that device then joins with another device's link:

1. `_handlePairGranted` saves the new bootstrap, but `ensurePersonalBase()` returns the old base because it is still open. Pairing reports success; nothing syncs.
2. After a restart it opens the new base in the same `personal` namespace, reusing the old local core and its `autobase/boot` pointer, which points into the old base. Its events reach the others. Theirs never reach it.

Pairing again reports success and changes nothing. A user reported the same symptom on 2026-12-21; whether this is their cause is not confirmed yet.

Reproduced with the released 1.0.63 Linux app and an iPhone Simulator (iPhone: Add a device, Cancel, then open the desktop's link), and with two engines on 1.0.63 and current master. 1.0.64 (#209) does not fix it.

## Change

1. **Switch properly when joining.** If the received base key differs from the current one, leave the old topic, close the old base, then open the new one with namespace `personal:<baseKey>` and an explicit `keyPair` from that namespace. The namespace is stored as `ns` in `personalMeta:bootstrap`. Pairing again to the same base keeps the existing `ns`.
2. **Carry events over.** Clear the `consolidated:` and `cons:` markers when switching, so `runPersonalConsolidation()` publishes what the new base lacks.
3. **Repair stuck devices.** On open, if `adoptedFromPair` is set and there is no `ns`, read block 0 of the local core. No heads means the core started its own base, so the device is stuck: apply 1 and 2. A normally joined core has the shared base as a head and is left alone.
4. **Get write access.** The repaired device has a new writer key and asks for it with the existing `personalWriterRequest` (#209).
5. **Hide the old device row** the repaired device leaves in Linked devices.
6. **Correct the desktop welcome text**, which names a menu the phone does not have.

The explicit `keyPair` is required: Autobase stores the local key on the bootstrap core itself (`autobase/local`), so a new namespace alone reopens the broken core. Tried, and it stayed stuck.

## Prototype results

| Case | 1.0.63 / master | Prototype |
| --- | --- | --- |
| Device with its own base joins, before and after restarts | nothing, then one-way | both ways |
| Its events from before joining | arrive only after a restart | arrive |
| Stuck device opened on the new code | stays one-way | both ways |
| Normally joined device opened on the new code | both ways | both ways, left alone (first prototype; the later `keyPair` change does not touch this path) |

## Compatibility

A stuck device needs this release. The device that grants it access needs 1.0.64 or later. Going back to an older version returns the device to the one-way state.

## Open risk

An event deleted on another device while this one was stuck must not come back when it republishes. Publishing has to wait until the device has caught up. Not tested in the prototype.

## Tests

- `test/harness/linked-own-log.js`: join, restart, events from before joining, events missed while stuck, deletions made while stuck, repair, pairing again after repair.
- `linked-two-way.js` and `linked-half-paired.js` stay green.
- Unit: detection of a stuck core.
- Devices: the same steps on the Linux app and an iPhone Simulator, starting stuck on 1.0.63.
