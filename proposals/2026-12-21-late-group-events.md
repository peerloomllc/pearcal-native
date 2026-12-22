# Announce new writes so group events do not arrive late (#211)

**Goal** - an event sent to a group reaches connected devices right away, also when the sender had been quiet.

**Tier** - T3. Opens one more channel between devices (`protomux-wakeup`, already used by Autobase and our seeder connections). No new ops, keys or `apply()` changes.

## What happens

A group event sent soon after an app reopens sometimes sits until the two devices reconnect. It is stored and arrives later; nothing is lost.

Once Autobase has caught up with a writer that is not an indexer, it closes that writer. It expects a peer to announce, over its wakeup protocol, when that writer has something new. `src/bare.js` replicates with `store.replicate(conn)`, which never connects a base's wakeup protocol to the stream, so the announcement is never sent or heard. The 15 s realtime tick only checks writers that are still open.

## Change

- One shared `Wakeup` instance, passed as `wakeup` to every Autobase (groups and the personal base).
- `_wakeup.addStream(stream)` on every swarm connection, next to `store.replicate(conn)`.

That is all: Autobase already sends and handles the announcements.

## Measurements

Two linked engines; the second reopens, a personal event goes each way, then a group event each way. "Late" means not there after 25 s.

| Version | Late |
| --- | --- |
| Current master, both devices | 5 of 56 |
| This change, both devices | 0 of 56 |
| Re-check quiet writers on the 15 s tick, both devices | 1 of 56 |
| This change receiving, current master sending | 1 of 14 |

Events that were not late took about 2 s in every version. Earlier the same day: 3 of 28 on 1.0.63.

## Alternatives

Re-checking every known writer on the realtime tick needs no new channel and works with older senders, but it still had a late event and opens every writer of every group every 15 s.

## Compatibility and privacy

Older versions do not open the channel and behave as today, so both devices need the release for the benefit. Linking and syncing between old and new worked in the test. A peer must prove it knows a group's key before announcements for that group are exchanged, and an announcement holds writer keys and lengths, which members already see.

## Tests

- `test/harness/late-group-events.js`: the measurement above as a repeatable check, plus old and new in both directions.
- `linked-*` harnesses, `signer-policy-e2e.js` and `new-calendars-via-seeder.js` stay green.
- A group with a member who is not a linked device.
- Device: Android emulator and iPhone Simulator, reopen and send group events both ways.
