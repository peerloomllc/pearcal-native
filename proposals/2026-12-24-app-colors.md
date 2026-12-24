# Choose the app's colors

**Goal** - people can pick the app's main color and background (GitHub #482 request 1, TODO #247).

**Tier** - T2 only because it adds two persisted profile fields. They stay on the device: `updateProfile` sends linked devices only the name and photo. No wire, op or IPC change.

## Scope

- **Color.** Gold (today's), Orange, Pink, Purple, Blue, Teal or Green. It colors buttons, today's date, selected tabs and switches.
- **Background.** Warm (today's), Cool or Plain. Plain is black in dark mode and white in light mode.
- **Both work with Auto, Dark and Light**, so 21 combinations in each mode.
- **Where.** Settings, General. Phones: "Appearance" opens a page with the mode, the color and the background. Desktop: two rows under Theme. Colors are shown as round swatches with a name for screen readers.
- **Fields.** `profile.accent` and `profile.background`, each a name such as `'blue'`. Missing or unknown means today's look.

**Fixed choices, no free color picker.** A free color can make text on buttons unreadable. Each color has its own shade per mode with about the same contrast as today's gold, or better:

| | Dark | Light (phones) | Light (desktop) |
|---|---|---|---|
| Orange | #E97F44 | #D1692B | #BA550D |
| Pink | #EB759E | #D36089 | #BB4B75 |
| Purple | #AF89EF | #9A73D7 | #865EC1 |
| Blue | #5C9DF0 | #4789D9 | #3273C3 |
| Teal | #20ADAD | #0D9696 | #0E7F80 |
| Green | #55AD6B | #3D9757 | #258343 |

Desktop has its own light shades because it puts white text on buttons, where phones use dark text. Its gold stays as it is, which is hard to read there in light mode (2.8 where 4.5 is recommended).

**Not changing:** event, calendar and member colors, red for deleting, the app icon, the phone widgets (they stay gold) and the first screen before the profile has loaded.

## Compat

- **Existing users** have neither field, so nothing changes.
- **Older version or downgrade.** The fields are ignored and kept.
- **Linked devices** never receive them.

## Verify

- Unit tests: missing and unknown names give today's look, and every new color has enough contrast on its buttons (4.5) and on every background (3).
- TCL and iPhone Simulator: change both in dark and light, restart, status bar still readable.
- Desktop: the same in a window.
- `npm run verify` passes.

## Rollback

Revert the PR. The fields stay unused.
