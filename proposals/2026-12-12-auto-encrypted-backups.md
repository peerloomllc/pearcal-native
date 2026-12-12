# Auto encrypted backups (optional password)

**Goal** - let a user encrypt automatic folder backups with a password (one `.ics.enc` file per calendar) and decrypt them on import, so exported calendars are not sitting in plaintext on disk or in a synced folder.

**Tier** - T3 (introduces crypto: password-based encryption, a new persisted encrypted file format and local password storage in OS secure storage). Not wire-affecting: no peer reads these files, no Hyperbee or Hyperswarm change. Blast radius is a single device's backup folder.

## Scope

What changes:
- **Worklet crypto (`src/lib/backupCrypto.js` + `src/bare.js` IPC)** - two pure helpers built on the `sodium-native` already bundled for identity, matching PearPetal's encrypted backup envelope (`pearpetal/proposals/2026-07-10-encrypted-backups.md`):
  - `encryptBackupText(plaintext, password, meta)`: Argon2id (`crypto_pwhash`, `ALG_ARGON2ID13`, INTERACTIVE limits = 2 ops / 64 MB) derives a 32-byte key from the password plus a random 16-byte salt; `crypto_secretbox_easy` (XSalsa20-Poly1305) seals the UTF-8 `.ics` text under a random 24-byte nonce.
  - `decryptBackupText(rawText, password)`: parses the JSON wrapper, re-derives the key from the stored salt and limits, and opens the box; a failed MAC (wrong password or tampering) throws `wrong password`.
  - `isEncryptedBackup(rawText)`: detects whether a picked file is an encrypted PearCal backup envelope.
  - Additive worklet IPC methods: `encryptBackup` and `decryptBackup`.
- **Encrypted envelope format** (saved as `pearcal-<slug>.ics.enc`, sealing the exact `.ics` text produced by `generateIcs`, so decryption feeds straight into the existing `.ics` importer):

```json
{
  "app": "pearcal",
  "version": 1,
  "format": "ics",
  "enc": {
    "kdf": "argon2id",
    "opslimit": 2,
    "memlimit": 67108864,
    "salt": "<base64>",
    "nonce": "<base64>",
    "cipher": "xsalsa20poly1305",
    "ct": "<base64>"
  }
}
```

- **Auto-export planner (`src/ui-shared/lib/ics.js`)**:
  - `autoExportFiles` accepts an optional `{ encrypted: true }` option so filenames end in `.ics.enc` when encryption is on and `.ics` when off.
  - `planAutoExport` still fingerprints the plaintext `.ics` (ignoring `DTSTAMP`) before encrypting. An unchanged calendar is skipped rather than re-encrypted with a fresh nonce on every tick, avoiding Syncthing and cloud-folder churn.
  - Switching encryption on removes the old `.ics` files tracked in `fingerprints` / `written` and writes `.ics.enc` files; switching it off removes `.ics.enc` files and writes `.ics` files.
- **Secure password storage (shell-only, never sent to peers or saved in Hyperbee)**:
  - Phone (`app/index.tsx`): stores the backup password in `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`). `auto-export.json` stores only `encrypted: boolean` and `hasPassword` is exposed to Settings (never the password itself). During `runAutoExport`, the shell calls the worklet's `encryptBackup` only for files in `plan.write`.
  - Android native (`android/app/src/main/java/com/pearcal/FilesModule.kt`): passes `"application/octet-stream"` instead of `"text/calendar"` to `DocumentsContract.createDocument` when `name` ends in `.enc`, so Android SAF does not append `.ics` onto `.ics.enc`.
  - Desktop (`electron/src/main/shell-handlers.js`): stores the backup password via Electron `safeStorage.encryptString` (mode `0o600`), mirroring `native-handlers.js`. `AUTO_EXPORT_NAME` accepts both `pearcal-<slug>.ics` and `pearcal-<slug>.ics.enc`. Fingerprints are stored in `auto-export.json` so unchanged encrypted files are skipped without decrypting on every check.
- **Settings UI (phone `src/ui/App.jsx` and desktop `src/ui-desktop/components/SettingsModal.jsx`)**:
  - Inside the existing Automatic Export section: an "Encrypt backups" toggle and a password setup / change flow (with a warning that a forgotten password cannot be recovered). Encryption cannot be enabled without a non-empty password.
- **Import UI (phone and desktop)**:
  - The existing Import `.ics` file picker also accepts `.enc` files.
  - If the picked file matches `isEncryptedBackup`, prompt for the password, call `db.decryptBackup(rawText, password)`, and hand the decrypted `.ics` text into the existing import flow. A wrong password shows an inline error and leaves the prompt open with no partial write.

What does NOT change:
- Plaintext `.ics` auto-export stays the default and continues working unchanged (for users who feed plain `.ics` files to external tools).
- No identity keys, recovery phrase or personal-base keys are placed in or derived for backups.
- No wire protocol, Hyperbee key/value, Hyperswarm topic or pairing change.
- No new npm dependency (`sodium-native` is already in `package.json`).

## Compat

- **Old peers / old files**: device-local files only; peers never read them. Old plaintext `.ics` files continue to import unchanged. An older app picking an `.ics.enc` file finds no `VEVENT` entries and rejects it cleanly without writing anything.
- **Params in the wrapper**: `opslimit`, `memlimit`, `salt` and `nonce` travel inside each `.ics.enc` file, so raising Argon2id cost later will not break decryption of older backups.
- **Forgotten password**: unrecoverable by construction; the UI states this clearly before saving the password.

## Verify

- `npm run verify` green (unit tests + bare bundle + UI bundle check) and desktop UI esbuild bundle green.
- New unit tests (`test/backupCrypto.test.js` and additions to `test/icsAutoExport.test.js`):
  - Encrypt and decrypt round-trip preserves exact `.ics` content; ciphertext contains no plaintext event title, date or description.
  - Wrong password or tampered ciphertext / salt / nonce throws `wrong password`.
  - `planAutoExport` skips unchanged encrypted calendars (no nonce churn) and deletes old `.ics` files when switching to `.ics.enc` (and vice versa).
  - Desktop `AUTO_EXPORT_NAME` and shell auto-export config accept `.ics.enc`.
- On-device / desktop smoke once built: turn on encrypted auto-export with a password, confirm `.ics.enc` files appear and old `.ics` files are removed, verify the file on disk is unreadable JSON ciphertext, import it back with the right password and verify events restore, and verify a wrong password shows an error with no writes.

## Rollback

Additive and opt-in. Reverting the implementation commits restores plaintext-only auto-export and import with no database migration. Existing plaintext `.ics` files remain unaffected. Any `.ics.enc` files written while the feature was enabled would need the decryption helper re-applied to open.

## RCA readiness

All failure modes are local: a KDF or encoding drift fails the unit round-trip immediately and surfaces as `wrong password` on import (never a silent partial import, because decryption completes before parsing or writing any event). If a backup cannot be opened by its own password in production, capture the non-secret wrapper header (`kdf`, `opslimit`, `memlimit`, `salt`, `nonce`, `cipher` - never the password), reproduce key derivation locally and fix the param or encoding mismatch.

## Open questions

None - key source (user-chosen password stored in OS secure storage) and per-calendar `.ics.enc` file layout were confirmed before drafting.
