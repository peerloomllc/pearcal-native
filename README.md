# 🍐 PearCal

**A decentralized calendar sharing app for Android, iOS and desktop.**

PearCal syncs your calendar directly between devices - no accounts, no central server, no subscriptions. Your data lives on the devices in your groups.

Part of the [PeerLoom](https://peerloomllc.com) suite of account-free, peer-to-peer apps.

---

## Features

- **Shared group calendars** - create a group, invite family or friends via a link, and your events sync automatically. Sharing is free and needs no plan, no server and no account for anyone in the group
- **Import and export `.ics`** - bring events in from another calendar and take yours with you, so nothing is locked in
- **Fully offline-first** - works without an internet connection; syncs whenever devices are on the same network or can reach each other over the internet
- **Event reminders** - per-event reminder notifications with customizable lead times
- **Recurring events** - daily, weekly, bi-weekly, monthly and yearly repeat with a configurable end date
- **Event locations** - add an address or place to any event; tap 🧭 to open it in your maps app
- **Custom group colors** - color-code your groups for quick visual identification
- **Profile photos** - set a photo or avatar that appears across all your groups
- **Dark mode** - automatic dark theme throughout
- **No accounts** - your identity is a cryptographic key pair generated on your device; nothing is tied to an email or phone number
- **No data collection** - no company, including us, ever sees your calendar data

---

## How It Works

PearCal uses **peer-to-peer technology** powered by [Hypercore Protocol](https://hypercore-protocol.org) to sync your calendar directly between devices.

### No servers
Most calendar apps (Google Calendar, Apple Calendar, etc.) store your data on a central server. The app company can read your events, sell your data, get hacked, go down or shut down. PearCal has no central server. Your events are stored on your own devices and on those of the people in your groups. The relay and the seeder described below only ever handle encrypted data they cannot read.

### How sync works
When two devices in the same group are online at the same time - whether on the same Wi-Fi network or anywhere on the internet - they find each other using a distributed hash table (DHT), a technology similar to how BitTorrent works. Once connected, they sync directly, device to device. On the few networks where no direct connection is possible, a relay run by PeerLoom can pass the encrypted traffic on. It cannot read it, keeps nothing and can be turned off in Settings.

### Encrypted by default
All data is encrypted in transit using the same cryptographic primitives that secure modern messaging apps. Only devices that have joined a group can read its events.

### What about offline changes?
PearCal is designed to handle this gracefully. If you add an event while offline, it will sync to your group members the next time your devices connect. Conflicts are resolved automatically using a last-write-wins strategy.

### Invites
Joining a group works via an invite link or QR code. The link holds what a device needs to join, so send it only to people you want in the group: copy it to a message, share it via the system share sheet or let someone scan your QR code directly. Removing a member takes them off the list. It is not a lock: they keep the events they already have, and a phone they still have could get back in. To keep new events from someone for good, make a new group without them.

### Optional blind seeder
Because there is no server, a group syncs only while two of its devices are
online together. If you want a group to stay reachable when every phone is
asleep, you can run the **blind seeder** on hardware you own.

It is blind by construction. It replicates the group's encrypted blocks and can
report only counts - bytes, blocks, writers and peers - never contents. It holds
no key that could decrypt an event. The group admits a seeder explicitly and can
revoke it group-wide.

Install [PeerLoom Seeder](https://github.com/peerloomllc/peerloom-seeder) for
this. It runs on Linux, macOS, Windows, Umbrel and Start9 and serves every
PeerLoom app. Running one is entirely optional; PearCal works without it.
The older PearCal-only seeder in [`seeder-launcher/`](seeder-launcher/) is
retired.

### When phones can't reach each other directly
Most of the time your devices connect straight to one another. Some mobile
networks make that impossible, and on those networks a purely direct app simply
never connects. So when - and only when - a direct connection has already failed,
PearCal falls back to a **relay** run by PeerLoom: one public machine both
devices can reach, which passes the scrambled data between them.

Being honest about what that means:

- The relay cannot read anything. Your devices encrypt end to end and the relay
  never holds a key. It forwards scrambled bytes and forgets them; it stores
  nothing.
- It does see that two devices are talking and roughly how much - the usual
  disclosure for any relay. That is not nothing, so we say so plainly rather
  than calling it zero-knowledge.
- It is a last resort, never a first choice. A direct connection is always tried
  first, and if one becomes possible later the relay is dropped.
- You can turn it off **on Android and iOS**: **Profile → Advanced → Connection
  → "Use a relay when direct fails"**. Off means strictly device to device, at
  the cost of not connecting at all on a network that blocks it. The desktop
  apps use the relay on the same direct-first terms but do not expose the switch
  yet - it is on there and cannot currently be turned off.

---

## Screenshots

<p align="center">
  <img src="metadata/android/screenshots/Pixel_9_Pro_Framed/light/scene-1.png" width="180" alt="Month view (light)" />
  <img src="metadata/android/screenshots/Pixel_9_Pro_Framed/dark/scene-2.png" width="180" alt="Event details (dark)" />
  <img src="metadata/android/screenshots/Pixel_9_Pro_Framed/light/scene-3.png" width="180" alt="Group sharing (light)" />
  <img src="metadata/android/screenshots/Pixel_9_Pro_Framed/dark/scene-4.png" width="180" alt="Invite (dark)" />
  <img src="metadata/android/screenshots/Pixel_9_Pro_Framed/light/scene-5.png" width="180" alt="Profile (light)" />
</p>

---

## Privacy

- No accounts or sign-up required
- No analytics, tracking or telemetry
- No third-party SDKs
- Location search is not used - locations are plain text to avoid sending queries to external services
- All sync traffic is encrypted end-to-end
- PearCal contacts a website in two cases only: to download a web calendar you added, and on desktop to check GitHub for a new version and download it

---

## Desktop (beta)

PearCal also runs on macOS, Windows and Linux as a native desktop app built on Electron, sharing the same peer-to-peer backend as mobile. Desktop and mobile pair into a single identity - events, groups and reminders sync between every device on the same identity.

Installers are produced by the local build scripts in `electron/scripts/` and land in `electron/dist/`:

- **macOS 13 or newer**: `PearCal-X.Y.Z-arm64.dmg` and `PearCal-X.Y.Z.dmg` - signed with a Developer ID Application certificate. Hardened runtime and notarization are currently **off**, because macOS Sequoia's local-network handling does not recognize Hyperswarm's raw sockets under the hardened runtime. Restoring them is tracked as an open item, so expect an "unidentified developer" prompt on first launch
- **Windows**: `PearCal Setup X.Y.Z.exe` - NSIS installer, currently unsigned (Authenticode signing not yet wired), so SmartScreen warns on first download
- **Linux**: `PearCal-X.Y.Z.AppImage` and `pearcal-electron_X.Y.Z_amd64.deb`

Pairing on desktop uses the same `pearcal://pair?topic=…` URL the mobile app generates - paste it into the onboarding sheet, click it from a browser or scan a QR code from a phone. Camera capture and QR scanning are not wired on desktop, by design.

The full architecture pivot from the original Pear runtime to Electron is documented at `docs/superpowers/plans/2026-04-27-pear-desktop-electron-pivot.md` - that's the canonical reference for build pipeline, signing posture, native module replacements and what survives vs. what was replaced.

Known coverage gaps:
- **Linux distro coverage**: on Ubuntu, Debian and Linux Mint, use the `.deb`. On other distros, use the AppImage.

---

## Known Limitations

- **Two devices must be online at the same time** to sync - there is no push delivery when every device in a group is offline at once. Running the optional blind seeder removes this limitation, because the seeder is always online
- **No two-way sync with other calendars** - you can follow a Google, iCloud or work calendar through its web link, but only to read it. PearCal changes nothing there and does not support CalDAV. Use `.ics` import and export to move events between them
- **It does not hide anything from your group members** - the design keeps your calendar away from any server operator, including us. Everyone you invite to a group sees that group's events

---

## License

[MIT](LICENSE) © 2026 PeerLoom LLC

---

## Feedback & Bug Reports

Please open an [issue](../../issues) on GitHub. Include your platform (Android, iOS or desktop), OS version and a description of what happened.
