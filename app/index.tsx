import { useState, useEffect, useRef, useCallback } from 'react'

// Suppress non-fatal Bare runtime errors in dev mode
const originalHandler = (global as any).ErrorUtils?.getGlobalHandler?.()
;(global as any).ErrorUtils?.setGlobalHandler?.((error: any, isFatal: boolean) => {
  if (!isFatal && error?.message?.includes('keep awake')) return
  originalHandler?.(error, isFatal)
})
import { View, Text, StyleSheet, NativeModules, Platform, BackHandler, AppState, Appearance, StatusBar, Animated, Easing, DeviceEventEmitter, NativeEventEmitter, PixelRatio, useWindowDimensions } from 'react-native'
import { WebView } from 'react-native-webview'
import { Worklet } from 'react-native-bare-kit'
import b4a from 'b4a'
import { Asset } from 'expo-asset'
import Constants from 'expo-constants'
import * as FileSystem from 'expo-file-system/legacy'
import * as SecureStore from 'expo-secure-store'
import * as Clipboard from 'expo-clipboard'
import * as LocalAuthentication from 'expo-local-authentication'
import { requestLocalNetworkPermission } from '../modules/local-network'
import { excludeFromBackup } from '../modules/backup-exclusion'
import { autoExportFiles, planAutoExport } from '../src/ui-shared/lib/ics.js'
import { fetchCalendarText } from '../src/lib/webCalendars.js'

const { PearCalNotifications } = NativeModules
const { PearCalShare } = NativeModules
const { PearCalQRScanner } = NativeModules
const { PearCalCamera } = NativeModules
const { PearCalHaptic } = NativeModules
const { PearCalDeepLink } = NativeModules
const { PearCalBGSync } = NativeModules
const { PearCalICloudKeychain } = NativeModules
// GrapheneOS/Vanadium WebView resume-freeze recovery (WEBVIEW_FREEZE_FIX_PORT.md).
// Android's cached-app freezer freezes the out-of-process Vanadium renderer while
// we're backgrounded; after the 2026-07-19 Vanadium 151 update its compositor
// never re-attaches to the new window surface on resume, so the screen never
// repaints even though JS, input and haptics all still work. Only a FRESH render
// process recovers it — a view-remount just rebinds the same pooled stale one.
const { WebViewRecovery } = NativeModules
// Shared by two consumers: the Android renderer recovery below, and the worklet's
// foreground swarm rebuild, which needs to know whether we were away long enough
// for the peer connections to have died.
let _backgroundedAt = 0
// Returning after a short background is fine and reloading then would be a
// gratuitous ~1-2s flash, so only recover after a background long enough for the
// freezer to have actually kicked in. Tunable up if it feels eager.
const WEBVIEW_RECOVERY_MIN_BG_MS = 20_000
const LINK_REDELIVER_MS = 5_000

const { makeStartLock } = require('../src/lib/backendBootstrap')
const { buildInviteInjection } = require('../src/lib/inviteDelivery')
const { createEventRegistry } = require('../src/lib/eventRegistry')
const { createBgSyncWake } = require('../src/lib/bgSyncWake')
const {
  createSyncNotifyState, decideSyncNotify, contentId, contentKey,
  SUMMARY_ID: SYNC_SUMMARY_ID,
} = require('../src/lib/syncNotifyPolicy')

let _worklet: any = null
let _workletReady = false // 'ready' has arrived from the current worklet
let _workletStarted = false
let _workletStopping = false // told to shut down, no new init sent yet
let _currentMount = 0
let _ensureWorkletStarted: null | (() => Promise<any>) = null
let _terminateTimer: any = null                 // pending delayed terminate from a prior Activity teardown
let _notifyReady: null | (() => void) = null    // current mount's dbReady setter (routes 'ready' to the live component)
let _remountWebView: null | (() => void) = null  // current mount's WebView remounter (routes 'appDataReset' to the live component)
let _injectEvent: null | ((event: string, data: any) => void) = null  // current mount's WebView event injector
let _notifyError: null | ((msg: string) => void) = null               // current mount's error setter
let _nextId = 1
const _pending = new Map<number, (msg: any) => void>()
// Module-level, so it outlives any single mount. See src/lib/eventRegistry.js
// for why that lifetime mismatch mattered (TODO #126).
const _events = createEventRegistry()

// iOS woke the sleeping app to sync (src/lib/bgSyncWake.js).
const _bgSyncWake = createBgSyncWake({
  isReady: () => _workletReady,
  isActive: () => AppState.currentState === 'active',
  resume: () => { try { _worklet?.resume() } catch (e) {} },
  suspend: () => { try { _worklet?.suspend() } catch (e) {} },
  // Its answer comes after the reminders, which have to be set before iOS puts
  // the app back to sleep.
  sync: () => workletCall('sync').then(() => _remindersSet).then(() => _bgSyncWake.finish(true), () => _bgSyncWake.finish(false)),
  complete: (ok: boolean) => PearCalBGSync.completeBGSync(ok)
})
if (Platform.OS === 'ios' && PearCalBGSync) {
  const bgSyncEvents = new NativeEventEmitter(PearCalBGSync)
  bgSyncEvents.addListener('bgSyncTask', _bgSyncWake.onTask)
  bgSyncEvents.addListener('bgSyncLimit', _bgSyncWake.onLimit)
}

function onEvent (event: string, fn: (data: any) => void) {
  _events.on(event, fn)
}

function sendToWorklet (msg: object) {
  _worklet?.IPC.write(b4a.from(JSON.stringify(msg) + '\n'))
}

// A plain name for this device, for the question on the other one while linking.
function deviceModel (): string {
  const k: any = (Platform as any).constants || {}
  if (Platform.OS !== 'android') return (Platform as any).isPad ? 'iPad' : 'iPhone'
  const model = [k.Manufacturer, k.Model].filter(Boolean).join(' ').trim() || 'Android phone'
  return model.charAt(0).toUpperCase() + model.slice(1)
}

// --- Automatic .ics export (TODO #187) --------------------------------------
// Same model as PearCircle's auto-backup. The user picks a folder once and the
// shell keeps one .ics file per chosen calendar there, rewritten a few seconds
// after events change, when the app comes to the foreground and every 30
// minutes while it runs. Android keeps a Storage Access Framework grant on the
// folder (dirUri); iOS keeps a security-scoped bookmark. Both write through
// the PearCalFiles native module. Desktop has its own copy of this in
// electron/src/main/shell-handlers.js.
const { PearCalFiles } = NativeModules
const AUTO_EXPORT_CFG_FILE = FileSystem.documentDirectory + 'auto-export.json'
const AUTO_EXPORT_PASS_KEY = 'pearcal_auto_export_password'
const AUTO_EXPORT_CHECK_MS = 30 * 60 * 1000
const AUTO_EXPORT_DELAY_MS = 3000
type AutoExportCfg = {
  enabled: boolean, encrypted: boolean, dirUri: string | null, bookmark: string | null, folderName: string | null,
  calendars: string[], fingerprints: Record<string, string>, lastWrite: number | null, lastError: string | null
}
const autoExportSupported = () => !!PearCalFiles?.writeToFolder
let _autoExportDbReady = false
let _autoExportRunning = false
let _autoExportAgain = false
let _autoExportDelay: any = null
let _autoExportTimer: any = null

async function loadAutoExportCfg (): Promise<AutoExportCfg> {
  const base: AutoExportCfg = { enabled: false, encrypted: false, dirUri: null, bookmark: null, folderName: null, calendars: [], fingerprints: {}, lastWrite: null, lastError: null }
  try {
    const raw = await FileSystem.readAsStringAsync(AUTO_EXPORT_CFG_FILE)
    return { ...base, ...JSON.parse(raw) }
  } catch { return base }
}
async function saveAutoExportCfg (cfg: AutoExportCfg) {
  await FileSystem.writeAsStringAsync(AUTO_EXPORT_CFG_FILE, JSON.stringify(cfg))
  await excludeFromBackup(AUTO_EXPORT_CFG_FILE) // a rewritten file loses the mark
}
async function getAutoExportPassword (): Promise<string | null> {
  try { return await SecureStore.getItemAsync(AUTO_EXPORT_PASS_KEY) } catch { return null }
}
async function setAutoExportPassword (password: string): Promise<void> {
  if (!password) {
    await SecureStore.deleteItemAsync(AUTO_EXPORT_PASS_KEY).catch(() => {})
    return
  }
  await SecureStore.setItemAsync(AUTO_EXPORT_PASS_KEY, password, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  })
}
// What the settings screen sees. The grant and password stay in the shell.
function publicAutoExportCfg (cfg: AutoExportCfg, hasPassword: boolean) {
  return {
    supported: autoExportSupported(), enabled: cfg.enabled, encrypted: !!cfg.encrypted,
    hasPassword, folderName: cfg.folderName,
    hasFolder: !!(cfg.dirUri || cfg.bookmark), calendars: cfg.calendars,
    lastWrite: cfg.lastWrite, lastError: cfg.lastError,
  }
}

// A worklet call from the shell itself, with a timeout so a worklet that went
// away mid-call cannot leave the export marked as running forever.
function workletCall (method: string, args: any[] = []): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = _nextId++
    const t = setTimeout(() => { _pending.delete(id); reject(new Error(method + ' timed out')) }, 20000)
    _pending.set(id, (msg: any) => {
      clearTimeout(t)
      if (msg.error) reject(new Error(msg.error)); else resolve(msg.result)
    })
    sendToWorklet({ id, method, args })
  })
}

async function runAutoExport () {
  if (!autoExportSupported() || !_autoExportDbReady || !_worklet) return
  if (_autoExportRunning) { _autoExportAgain = true; return }
  _autoExportRunning = true
  try {
    const cfg = await loadAutoExportCfg()
    const folder = Platform.OS === 'ios' ? cfg.bookmark : cfg.dirUri
    if (!cfg.enabled || !folder) return
    try {
      const [events, groups, personalCalendars] = await Promise.all([
        workletCall('listEvents'), workletCall('listGroups'),
        workletCall('listPersonalCalendars').catch(() => []),
      ])
      const files = autoExportFiles(events ?? [], groups ?? [], cfg.calendars, personalCalendars ?? [], { encrypted: !!cfg.encrypted })
      const plan = planAutoExport(files, cfg.fingerprints)
      const password = cfg.encrypted && plan.write.length > 0 ? await getAutoExportPassword() : null
      if (cfg.encrypted && plan.write.length > 0 && !password) {
        throw new Error('Backup password missing; set a password to resume encrypted backups')
      }
      let bookmark = cfg.bookmark
      for (const f of plan.write) {
        const body = cfg.encrypted ? await workletCall('encryptBackup', [f.content, password]) : f.content
        const r = await PearCalFiles.writeToFolder(bookmark ?? cfg.dirUri, f.name, body)
        if (typeof r?.bookmark === 'string') bookmark = r.bookmark
      }
      for (const name of plan.remove) {
        const r = await PearCalFiles.deleteFromFolder(bookmark ?? cfg.dirUri, name)
        if (typeof r?.bookmark === 'string') bookmark = r.bookmark
      }
      const changed = plan.write.length > 0 || plan.remove.length > 0
      await saveAutoExportCfg({
        ...cfg, bookmark, fingerprints: plan.fingerprints as Record<string, string>, lastError: null,
        lastWrite: changed || cfg.lastError || !cfg.lastWrite ? Date.now() : cfg.lastWrite,
      })
    } catch (e: any) {
      console.warn('[autoExport] failed:', e?.message ?? e)
      await saveAutoExportCfg({ ...cfg, lastError: e?.message ?? String(e) }).catch(() => {})
    }
  } finally {
    _autoExportRunning = false
    if (_autoExportAgain) { _autoExportAgain = false; scheduleAutoExport() }
  }
}

// Coalesce a burst of changes (a sync applying many entries, an import) into
// one export a few seconds after the last one.
function scheduleAutoExport () {
  if (_autoExportDelay) clearTimeout(_autoExportDelay)
  _autoExportDelay = setTimeout(() => { _autoExportDelay = null; runAutoExport().catch(() => {}) }, AUTO_EXPORT_DELAY_MS)
  if (!_autoExportTimer) _autoExportTimer = setInterval(() => { runAutoExport().catch(() => {}) }, AUTO_EXPORT_CHECK_MS)
}

// Set while the folder picker is up. Leaving the app for the picker looks like
// a trip to the background, and after WEBVIEW_RECOVERY_MIN_BG_MS the shell
// recycles the WebView, which dropped the user back on the calendar.
let _folderPickerOpen = false

async function pickAutoExportFolder () {
  _folderPickerOpen = true
  // Cleared a moment later: the picker's result can arrive before AppState
  // reports 'active', and the flag has to still be up when it does.
  try { return await pickAutoExportFolderInner() } finally { setTimeout(() => { _folderPickerOpen = false }, 3000) }
}

async function pickAutoExportFolderInner () {
  const cfg = await loadAutoExportCfg()
  if (Platform.OS === 'ios') {
    const picked = await PearCalFiles.pickFolder()
    if (!picked?.bookmark) return cfg
    cfg.bookmark = picked.bookmark
    cfg.folderName = picked.name ?? null
  } else {
    const SAF = (FileSystem as any).StorageAccessFramework
    const perm = await SAF.requestDirectoryPermissionsAsync()
    if (!perm?.granted || !perm.directoryUri) return cfg
    cfg.dirUri = perm.directoryUri
    cfg.folderName = decodeURIComponent(perm.directoryUri).split(/[:/]/).filter(Boolean).pop() ?? null
  }
  // The fingerprints describe files in the old folder.
  cfg.fingerprints = {}
  cfg.lastError = null
  await saveAutoExportCfg(cfg)
  return cfg
}

const MNEMONIC_KEY = 'pearcal.identity.mnemonic'
// Set once the legacy cloud copy has been scrubbed; see scrubLegacyCloudBackup.
const CLOUD_SCRUBBED_KEY = 'pearcal.identity.cloudScrubbed'

// The seed phrase is NOT a user-facing feature. It is the seed the device
// identity derives from - profile.id, group.ownerId, writer proofs and
// multi-device pairing all come off it - and it is never shown, exported or
// uploaded. The reveal / copy / export / backup-toggle surfaces were removed
// 2026-07-27; what remains here is local storage of the seed, plus a one-time
// scrub of the cloud copies the old backup feature left behind.
//
// iOS only. The Android half used Google Block Store, which was removed
// 2026-11-04 so the app carries no Google Play Services library (needed for
// IzzyOnDroid / F-Droid, TODO #190). Android installs that uploaded a seed
// between 1.0.22 and the July removal and never opened a later version keep
// that copy; Tim accepted that tradeoff.
const platformBackup: any = Platform.OS === 'ios' ? PearCalICloudKeychain : null

async function platformIsAvailable (): Promise<boolean> {
  if (!platformBackup?.isAvailable) return false
  try { return !!(await platformBackup.isAvailable()) } catch { return false }
}

async function platformReadMnemonic (): Promise<string | null> {
  if (!platformBackup?.readMnemonic) return null
  try { return (await platformBackup.readMnemonic()) ?? null } catch { return null }
}

async function platformDeleteMnemonic (): Promise<boolean> {
  if (!platformBackup?.deleteMnemonic) return false
  try { return !!(await platformBackup.deleteMnemonic()) } catch { return false }
}

// One-time cleanup for installs that ran the old backup feature.
//
// Backup defaulted to ON and had no reachable toggle, so every device that ever
// generated a seed also uploaded it to iCloud Keychain (or, on Android before
// 2026-11-04, Google Block Store).
// Removing the feature without this would leave those copies sitting there for
// good, which is the one outcome the removal is meant to prevent - a Block Store
// entry survives until it is explicitly deleted, and an iCloud Keychain item
// persists indefinitely.
//
// Best-effort and idempotent: it records a flag so it runs once, and a failure
// simply leaves the flag unset so the next launch tries again. Fire-and-forget,
// because nothing about starting the app depends on it.
//
// The iCloud Keychain module exists ONLY for this scrub now. Once iOS installs
// have rolled past this release it can be deleted outright, along with
// ios/PearCal/ICloudKeychain.*.
async function scrubLegacyCloudBackup (): Promise<void> {
  try {
    if (await SecureStore.getItemAsync(CLOUD_SCRUBBED_KEY)) return
    if (!(await platformIsAvailable())) {
      // No backend to scrub on this device (Android, or desktop).
      // Nothing was ever uploaded, so mark it done rather than retry forever.
      await SecureStore.setItemAsync(CLOUD_SCRUBBED_KEY, '1')
      return
    }
    const existing = await platformReadMnemonic()
    if (existing) {
      await platformDeleteMnemonic()
      // Confirm by read-back: the two backends disagree about what a successful
      // delete returns, so the only trustworthy signal is whether it is gone.
      if (await platformReadMnemonic()) {
        console.warn('[identity] legacy cloud seed copy could not be removed; will retry next launch')
        return
      }
      console.log('[identity] removed the legacy cloud backup of the seed phrase')
    }
    await SecureStore.setItemAsync(CLOUD_SCRUBBED_KEY, '1')
  } catch (e: any) {
    console.warn('[identity] cloud scrub failed, will retry next launch:', e?.message ?? e)
  }
}

async function localSetMnemonic (value: string): Promise<void> {
  await SecureStore.setItemAsync(MNEMONIC_KEY, value, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  })
}

async function handleNativeRequest (msg: any) {
  const { nativeId, method, args = [] } = msg
  try {
    let result: any = null
    switch (method) {
      // The seed lives ONLY in this device's secure store. It used to be mirrored
      // to iCloud Keychain / Google Block Store and read back from there, which
      // meant a seed phrase sat in Apple's or Google's cloud for a feature the
      // user could not see, enable or disable. Removed 2026-07-27; see
      // scrubLegacyCloudBackup for the cleanup of copies already uploaded.
      case 'hasMnemonic': {
        result = !!(await SecureStore.getItemAsync(MNEMONIC_KEY))
        break
      }
      case 'getMnemonic': {
        result = await SecureStore.getItemAsync(MNEMONIC_KEY)
        break
      }
      case 'setMnemonic': {
        const value = args[0]
        if (typeof value !== 'string' || value.length === 0) {
          throw new Error('setMnemonic: value must be a non-empty string')
        }
        await localSetMnemonic(value)
        result = true
        break
      }
      case 'deleteMnemonic': {
        // Full reset (TODO #118). Nothing mirrors the seed to the cloud any more,
        // but an install that predates that removal may still have a copy up
        // there, and leaving it would hand the same identity back on the next
        // boot - making a full reset no reset at all. So the platform copy is
        // cleared here too, and confirmed by READ-BACK: the two backends
        // disagree about what a successful delete returns, so the only
        // trustworthy signal is whether the seed is still recoverable.
        await SecureStore.deleteItemAsync(MNEMONIC_KEY).catch(() => {})
        if (await platformIsAvailable()) {
          await platformDeleteMnemonic()
          if (await platformReadMnemonic()) {
            throw new Error('the cloud copy of the seed could not be removed')
          }
        }
        result = true
        break
      }
      default:
        throw new Error('Unknown native request: ' + method)
    }
    sendToWorklet({ type: 'nativeResponse', nativeId, result })
  } catch (e: any) {
    sendToWorklet({ type: 'nativeResponse', nativeId, error: e?.message ?? String(e) })
  }
}

function notifId (eventId: string): number {
  let h = 0
  for (const c of eventId) h = (Math.imul(31, h) + c.charCodeAt(0)) | 0
  return Math.abs(h)
}

// Format a "HH:mm" 24-hour time string as 12-hour with am/pm (e.g. "9:30am").
// Mirrors the bare-side formatTime helper — keeps notification copy consistent
// across the scheduler (RN) and sync-change notifications (bare).
function formatTime12h (t: string | undefined): string {
  if (!t) return ''
  const [hStr, mStr] = t.split(':')
  const h = parseInt(hStr, 10)
  if (isNaN(h)) return t
  const ampm = h >= 12 ? 'pm' : 'am'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return h12 + ':' + (mStr ?? '00') + ampm
}

const MORNING_DIGEST_BASE = 900000
const MORNING_DIGEST_SLOTS = 3

// The worklet sends every reminder that should be set (TODO #276). The native
// side changes only those that differ, so one already set or shown stays. One
// list at a time.
let _remindersSet: Promise<void> = Promise.resolve()
function setReminders (list: any[]) {
  _remindersSet = _remindersSet
    .then(() => PearCalNotifications?.setReminders?.(list))
    .catch((e: any) => console.warn('[reminders] not set:', e?.message))
  return _remindersSet
}

// Coalesce syncNotify bursts. When the phone wakes on charger overnight, Autobase
// catch-up applies N buffered remote changes at once and each emits a syncNotify →
// postNow → a separate local notification. Without a window the user wakes to a
// flood. Buffer within a fixed window and collapse >1 into a single summary.
const SYNC_NOTIFY_COALESCE_MS = 5000
let _syncNotifyBuffer: Array<{ title: string, body: string, tab: string, groupSettingsId?: string }> = []
let _syncNotifyTimer: any = null
// Timer-free policy state for anything posted OUTSIDE the foreground buffer
// (TODO #128). See src/lib/syncNotifyPolicy.js for why it cannot use a timer.
const _syncNotifyState = createSyncNotifyState()

function postSyncNotification (opts: any) {
  PearCalNotifications?.postNow?.(opts).catch?.(() => {})
}

function flushSyncNotify () {
  _syncNotifyTimer = null
  const buf = _syncNotifyBuffer
  _syncNotifyBuffer = []
  if (buf.length === 0) return
  if (buf.length === 1) {
    const { title, body, tab, groupSettingsId } = buf[0]
    // Content-derived id, so an identical repeat REPLACES rather than stacks.
    postSyncNotification({ id: contentId(contentKey(title, body)), title, body, tab, groupSettingsId })
    return
  }
  postSyncNotification({
    id: SYNC_SUMMARY_ID,
    title: 'Calendar updated',
    body: buf.length + ' changes',
    tab: buf[0].tab || 'calendar',
  })
}

function queueSyncNotify (data: any) {
  // Foreground: buffer and coalesce on a timer. Safe here because JS timers run
  // while the app is active. Unchanged behaviour.
  if (AppState.currentState === 'active' && !data?.immediate) {
    _syncNotifyBuffer.push({
      title: data?.title ?? 'Calendar updated',
      body:  data?.body  ?? '',
      tab:   data?.tab   ?? '',
      groupSettingsId: data?.groupSettingsId,
    })
    if (!_syncNotifyTimer) {
      _syncNotifyTimer = setTimeout(flushSyncNotify, SYNC_NOTIFY_COALESCE_MS)
    }
    return
  }
  // Backgrounded, or a one-off important alert. A deferred flush would never run
  // here: RN freezes JS timers while the app is backgrounded, so the flush only
  // happens once the app is foregrounded again, which is why background sync
  // notifications used to not fire at all (#100). Measured 2026-07-23 on a Pixel
  // 9 Pro: a 3s timer scheduled at background time had still not fired after 12s
  // and only ran on resume. So post synchronously.
  //
  // But posting synchronously per event is what turned an overnight catch-up
  // into a wall of notifications, because the flood guard above is skipped
  // entirely. Route through the timer-free policy instead, which suppresses
  // exact repeats and collapses a burst into one summary that updates in place
  // (TODO #128).
  if (_syncNotifyTimer) { clearTimeout(_syncNotifyTimer); _syncNotifyTimer = null }
  // Don't strand anything the foreground path had already buffered.
  flushSyncNotify()
  const decision = decideSyncNotify(data, _syncNotifyState, Date.now())
  if (!decision.post) return
  postSyncNotification({
    id: decision.id,
    title: decision.title,
    body: decision.body,
    tab: decision.tab,
    groupSettingsId: decision.groupSettingsId,
  })
}

function calcFireTime (event: any): number | null {
  const [y, mo, d] = event.date.split('-').map(Number)
  let h = 9, m = 0
  if (!event.allDay && event.start) {
    const parts = event.start.split(':').map(Number)
    h = parts[0]; m = parts[1]
  }
  return new Date(y, mo - 1, d, h, m, 0, 0).getTime() - event.reminder * 60 * 1000
}

function calcReminderFireTime (ev: any, reminder: number): number | null {
  const [y, mo, d] = ev.date.split('-').map(Number)
  if (reminder === -1) {
    // MORNING_OF: 9 AM on the event date
    return new Date(y, mo - 1, d, 9, 0, 0, 0).getTime()
  }
  if (reminder === -2) {
    // DAY_BEFORE: 9 AM the day before
    return new Date(y, mo - 1, d - 1, 9, 0, 0, 0).getTime()
  }
  // Positive offset: minutes before event start (all-day uses 9 AM as base)
  let h = 9, m = 0
  if (!ev.allDay && ev.start) {
    const parts = ev.start.split(':').map(Number)
    h = parts[0]; m = parts[1]
  }
  const eventStartMs = new Date(y, mo - 1, d, h, m, 0, 0).getTime()
  return eventStartMs - reminder * 60 * 1000
}

async function handleNotification (msg: any, webViewRef: any) {
  try {
    if (msg.method === 'scheduleForEvent') {
      const ev       = msg.args[0]
      const reminders: number[] = msg.args[1] ?? []
      if (ev) {
        const base = notifId(ev.id)

        // Cancel all 4 slots first (3 reminder slots + 1 start-time slot)
        for (let i = 0; i < 4; i++) {
          await PearCalNotifications?.cancel?.(base + i).catch(() => {})
        }

        // Schedule up to 3 reminder alarms
        const OPTION_LABELS: Record<string, string> = {
          '5': '5 min', '10': '10 min', '15': '15 min', '30': '30 min',
          '60': '1 hr', '120': '2 hrs', '1440': '1 day',
          '10080': '1 wk', '20160': '2 wk',
          '-1': 'Morning of', '-2': 'Day before',
        }
        // Custom intervals (TODO #83 Part B) — fall back to a derived
        // short form like "3 day" / "90 min" instead of the raw `${n}min`.
        function deriveLabel (m: number): string {
          if (!Number.isFinite(m) || m <= 0) return ''
          if (m % 10080 === 0) { const w = m / 10080; return w + (w === 1 ? ' wk' : ' wks') }
          if (m % 1440 === 0)  { const d = m / 1440;  return d + (d === 1 ? ' day' : ' days') }
          if (m % 60 === 0)    { const h = m / 60;    return h + (h === 1 ? ' hr' : ' hrs') }
          return m + ' min'
        }
        for (let i = 0; i < Math.min(reminders.length, 3); i++) {
          const reminder = reminders[i]
          const fireAt = calcReminderFireTime(ev, reminder)
          if (!fireAt || fireAt <= Date.now()) continue
          const label = OPTION_LABELS[String(reminder)] ?? deriveLabel(reminder)
          const body = ev.allDay
            ? 'All day · ' + label
            : label + ' · ' + formatTime12h(ev.start) + '–' + formatTime12h(ev.end)
          try {
            await PearCalNotifications?.schedule?.({
              id:      base + i,
              title:   ev.title,
              body,
              fireAt,
              eventId: ev.id,
              tab:     'calendar',
            })
          } catch (schedErr: any) {
            console.log('Reminder alarm error (non-fatal):', schedErr?.message)
          }
        }

        // Schedule start-time alarm at slot base+3 (non-all-day only)
        if (!ev.allDay && ev.start) {
          const [y, mo, d] = ev.date.split('-').map(Number)
          const [h, m2] = ev.start.split(':').map(Number)
          const startFireAt = new Date(y, mo - 1, d, h, m2, 0, 0).getTime()
          if (startFireAt > Date.now()) {
            try {
              await PearCalNotifications?.schedule?.({
                id:      base + 3,
                title:   ev.title + ' is starting now',
                body:    formatTime12h(ev.start) + ' to ' + formatTime12h(ev.end),
                fireAt:  startFireAt,
                eventId: ev.id,
                tab:     'calendar',
              })
            } catch (schedErr: any) {
              console.log('Start alarm error (non-fatal):', schedErr?.message)
            }
          }
        }
      }
    } else if (msg.method === 'cancelForEvent') {
      const base = notifId(msg.args[0])
      for (let i = 0; i < 4; i++) {
        await PearCalNotifications?.cancel?.(base + i).catch(() => {})
      }
    }
    webViewRef.current?.injectJavaScript(
      'window.__pearResponse(' + JSON.stringify({ id: msg.id, result: null }) + ');true;'
    )
  } catch (e: any) {
    webViewRef.current?.injectJavaScript(
      'window.__pearResponse(' + JSON.stringify({ id: msg.id, error: e.message }) + ');true;'
    )
  }
}

// The text follows the phone's text size, from 100 to 140%. Android scales the page's
// text with textZoom, iPhone with -webkit-text-size-adjust. Boxes that hold text grow
// with --text-scale.
const MAX_TEXT = 1.4
const textPercent = (fontScale: number) => Math.round(Math.min(Math.max(fontScale, 1), MAX_TEXT) * 100)

function buildHtml (appBundleJs: string): string {
  const text = textPercent(PixelRatio.getFontScale())
  // Prefer the NATIVE app version (Android versionName / iOS
  // CFBundleShortVersionString) so the About page always matches the installed
  // binary. The app.json require is baked into the JS bundle at Metro-bundle
  // time and can lag the native version by a release when Metro reuses a cached
  // app.json (the 1.0.32-on-a-1.0.33-build bug). Fall back to app.json where the
  // native value is unavailable (e.g. web).
  const APP_VERSION: string =
    Constants.nativeApplicationVersion || (require('../app.json') as any).expo.version
  const html = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="UTF-8" />',
    // Pictures come with the calendar data, never from an address (as on the desktop).
    '<meta http-equiv="Content-Security-Policy" content="img-src data: blob:" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />',
    '<style>',
    '* { box-sizing: border-box; margin: 0; padding: 0; }',
    'html, body, #root { height: 100dvh; width: 100%; overflow: hidden; }',
    ':root { --sat: env(safe-area-inset-top); --sab: env(safe-area-inset-bottom); --text-scale: ' + text / 100 + '; }',
    'body { -webkit-text-size-adjust: ' + (Platform.OS === 'ios' ? text : 100) + '%; }',
    '</style>',
    '<script>window.__PEARCAL_VERSION__="' + APP_VERSION + '"</script>',
    '</head>',
    '<body>',
    '<div id="root"></div>',
    '<script>' + appBundleJs + '</script>',
    '</body>',
    '</html>',
  ]
  return html.join('\n')
}

export default function Root () {
  const [dbReady,      setDbReady]      = useState(false)
  const [webViewReady, setWebViewReady] = useState(false)
  const [pageColor,    setPageColor]    = useState('#111')
  // Bumped to force a fresh WebView after a reset wipes the data underneath
  // it; used as the component key so React drops the old tree entirely.
  const [webViewEpoch, setWebViewEpoch] = useState(0)
  const [error,        setError]        = useState<string | null>(null)
  const [html,         setHtml]         = useState<string | null>(null)
  const [pendingInvite, setPendingInvite] = useState<string | null>(null)
  // The last link handed to the page, and when. Coming back from 20s+ in the
  // background, the paused 2s link poll fires at once and injects the link into
  // the renderer the recovery below is about to kill, so the link was lost
  // (seen with a pearcal://event link from PearOffice, 2026-10-26). If the
  // renderer dies within LINK_REDELIVER_MS of an injection, the link is handed
  // to the reloaded page again.
  const lastInjectedLinkRef = useRef<{ url: string, at: number } | null>(null)
  const webViewRef = useRef<any>(null)
  const dbReadyRef = useRef(false)

  // Poll for pending tab navigation (from notification taps)
  useEffect(() => {
    if (!dbReady || !webViewReady) return
    const { PearCalLink } = NativeModules
    if (!PearCalLink) return
    const interval = setInterval(async () => {
      try {
        const tab = await PearCalLink.getPendingTab()
        if (tab && webViewRef.current) {
          webViewRef.current.injectJavaScript(
            `if(window.__pearSetTab) { window.__pearSetTab(${JSON.stringify(tab)}); } true;`
          )
        }
        if (PearCalLink.getPendingGroupSettingsId) {
          const gid = await PearCalLink.getPendingGroupSettingsId()
          if (gid && webViewRef.current) {
            webViewRef.current.injectJavaScript(
              `if(window.__pearOpenGroupSettings) { window.__pearOpenGroupSettings(${JSON.stringify(gid)}); } true;`
            )
          }
        }
        // #24: a calendar file opened or shared into the app. The native side
        // already read it; the WebView parses it and opens the import sheet.
        if (PearCalLink.getPendingIcs) {
          const raw = await PearCalLink.getPendingIcs()
          if (raw && webViewRef.current) {
            const { text, filename } = JSON.parse(raw)
            webViewRef.current.injectJavaScript(
              `if(window.__pearHandleIcs) { window.__pearHandleIcs(${JSON.stringify(text)}, ${JSON.stringify(filename)}); } true;`
            )
          }
        }
      } catch(e) {}
    }, 1000)
    return () => clearInterval(interval)
  }, [dbReady, webViewReady])

  // Poll for pending invite links every 2 seconds
  useEffect(() => {
    if (!dbReady) return
    const { PearCalLink } = NativeModules
    if (!PearCalLink) return
    const interval = setInterval(async () => {
      try {
        const link = await PearCalLink.getPendingLink()
        if (link) {
          setPendingInvite(link)
        }
      } catch(e) {}
    }, 2000)
    return () => clearInterval(interval)
  }, [dbReady])

  // Reconcile alarms when the device's timezone changes. Events are stored as
  // wall-clock (date + "HH:mm") and turned into absolute UTC ms at schedule time
  // via `new Date(y,mo,d,h,m).getTime()` — that math is TZ-sensitive, so a
  // pending AlarmManager alarm armed in one zone fires at the wrong wall-clock
  // after the user crosses zones. Android NotificationsModule emits this event
  // on ACTION_TIMEZONE_CHANGED / ACTION_TIME_CHANGED.
  useEffect(() => {
    if (!dbReady || !webViewReady) return
    const sub = DeviceEventEmitter.addListener('pearcalTimezoneChanged', (zone?: string) => {
      // Also without a screen, which the call below needs.
      if (zone) sendToWorklet({ method: 'refreshReminders', id: -96, args: [zone] })
      webViewRef.current?.injectJavaScript(
        'if (window.__pearOnTimezoneChange) { window.__pearOnTimezoneChange(); } true;'
      )
    })
    return () => sub.remove()
  }, [dbReady, webViewReady])

  // Inject pending invite link when WebView, DB, and WebView DOM are all ready.
  // Device links (pearcal://pair?...) go the same way: the UI asks first.
  useEffect(() => {
    if (pendingInvite && dbReady && webViewReady && webViewRef.current) {
      const url = pendingInvite
      setPendingInvite(null)
      // TODO #148 - this used to be `if(window.__pearHandleInvite){…}`, which is
      // a SILENT no-op when the WebView's DOM has loaded but its bundle has not
      // run yet. By this point the link is already gone from native
      // (getPendingLink nulls it on read) and from React state (cleared just
      // above), so the invite was simply lost and the join sheet never appeared.
      // buildInviteInjection parks it on `window` instead, and the bundle drains
      // it the moment it defines the handler.
      webViewRef.current?.injectJavaScript(buildInviteInjection(url))
      lastInjectedLinkRef.current = { url, at: Date.now() }
    }
  }, [pendingInvite, dbReady, webViewReady])

  // The 12 words for the Recovery phrase screen
  // (proposals/2026-10-22-phrase-recovers-calendars.md, section 2). The phone's
  // own unlock comes first: fingerprint, face or its PIN, whichever it has.
  // A phone with no lock at all has nothing to ask, and the screen's warning
  // is the only gate. The words come straight from secure storage to the
  // screen; nothing is copied or uploaded.
  async function revealRecoveryPhrase (): Promise<string> {
    const level = await LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE)
    if (level !== LocalAuthentication.SecurityLevel.NONE) {
      const r = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Show your recovery phrase',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      })
      if (!r.success) throw new Error(r.error === 'user_cancel' || r.error === 'system_cancel' || r.error === 'app_cancel' ? 'cancelled' : 'not unlocked')
    }
    const words = await SecureStore.getItemAsync(MNEMONIC_KEY)
    if (!words) throw new Error('no phrase stored')
    return words
  }

  const onWebViewMessage = useCallback((e: any) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data)

      if (['scheduleForEvent', 'cancelForEvent', 'restoreAll'].includes(msg.method)) {
        handleNotification(msg, webViewRef)
        return
      }
      if (msg.method === 'exitApp') { if (Platform.OS === 'android') BackHandler.exitApp(); return }
      // The app's own dark or light mode can differ from the phone's, which is
      // what Android colors the clock and icons for. iOS adapts by itself.
      if (msg.method === 'statusBar') { if (msg.args?.[1]) setPageColor(msg.args[1]); if (Platform.OS === 'android') StatusBar.setBarStyle(msg.args?.[0] === 'light' ? 'dark-content' : 'light-content'); return }
      if (msg.method === 'haptic') { PearCalHaptic?.impact?.(msg.args?.[0] ?? 'light'); return }
      if (msg.method === 'openURL') {
        // Answers true or false, so the UI can say "PearOffice isn't installed"
        // when no app takes a pearoffice:// link. Android rejects with
        // ActivityNotFoundException, iOS resolves open's completion result.
        const respond = (ok: boolean) => webViewRef.current?.injectJavaScript(
          'window.__pearResponse(' + JSON.stringify({ id: msg.id, result: ok }) + ');true;'
        )
        Promise.resolve(PearCalDeepLink?.openURL?.(msg.args?.[0] ?? ''))
          .then((r: any) => respond(r !== false))
          .catch(() => respond(false))
        return
      }
      if (msg.method === 'canOpenLightning') {
        PearCalDeepLink?.canOpenLightning?.().then((can: boolean) => {
          webViewRef.current?.injectJavaScript(
            'window.__pearEvent("canOpenLightning",' + JSON.stringify(can) + ');true;'
          )
        }).catch(() => {
          webViewRef.current?.injectJavaScript('window.__pearEvent("canOpenLightning",false);true;')
        })
        return
      }
      if (msg.method === 'openLightning') {
        PearCalDeepLink?.openLightning?.(msg.args?.[0] ?? '').catch?.(() => {})
        return
      }
      if (msg.method === 'copyText') {
        // navigator.clipboard is unreliable in the about:blank WebView, so
        // copying routes through the shell via expo-clipboard.
        const respond = (result: any) => {
          webViewRef.current?.injectJavaScript(
            'window.__pearResponse(' + JSON.stringify({ ...result, id: msg.id }) + ');true;'
          )
        }
        const text = msg.args?.[0]
        if (typeof text !== 'string' || text.length === 0) {
          respond({ ok: false, error: 'text must be a non-empty string' })
          return
        }
        Clipboard.setStringAsync(text)
          .then(() => respond({ ok: true }))
          .catch((err: any) => respond({ ok: false, error: err?.message ?? String(err) }))
        return
      }
      if (msg.method === 'revealRecoveryPhrase') {
        const respond = (o: any) => webViewRef.current?.injectJavaScript(
          'window.__pearResponse(' + JSON.stringify({ ...o, id: msg.id }) + ');true;'
        )
        revealRecoveryPhrase()
          .then((words) => respond({ result: words }))
          .catch((err: any) => respond({ error: err?.message ?? String(err) }))
        return
      }
      // TODO #178: no screenshots while the recovery words are on screen.
      // Android only; iOS has no equivalent and the screens warn instead.
      if (msg.method === 'setScreenSecure') {
        PearCalShare?.setScreenSecure?.(!!msg.args?.[0])?.catch?.(() => {})
        webViewRef.current?.injectJavaScript('window.__pearResponse(' + JSON.stringify({ id: msg.id, result: true }) + ');true;')
        return
      }
      if (msg.method === 'exportIcs') {
        PearCalShare?.shareCalendar?.(msg.args?.[0] ?? '').catch?.(() => {})
        return
      }
      // Web calendar subscriptions (TODO #189): the WebView cannot fetch an
      // arbitrary site (CORS), so the shell downloads the feed and hands the
      // text back. Nothing else is sent anywhere.
      if (msg.method === 'fetchCalendarUrl') {
        fetchCalendarText(msg.args?.[0] ?? '')
          .then((result: string) => webViewRef.current?.injectJavaScript(
            'window.__pearResponse(' + JSON.stringify({ id: msg.id, result }) + ');true;'))
          .catch((err: any) => webViewRef.current?.injectJavaScript(
            'window.__pearResponse(' + JSON.stringify({ id: msg.id, error: err?.message ?? String(err) }) + ');true;'))
        return
      }
      if (msg.method === 'autoExportGet' || msg.method === 'autoExportSet' || msg.method === 'autoExportPickFolder') {
        const respond = (o: any) => webViewRef.current?.injectJavaScript(
          'window.__pearResponse(' + JSON.stringify({ ...o, id: msg.id }) + ');true;'
        )
        ;(async () => {
          if (msg.method === 'autoExportPickFolder') {
            await pickAutoExportFolder()
          } else if (msg.method === 'autoExportSet') {
            const patch = msg.args?.[0] ?? {}
            const cfg = await loadAutoExportCfg()
            if (typeof patch.password === 'string') {
              await setAutoExportPassword(patch.password)
              if (patch.password.length > 0) {
                cfg.fingerprints = {}
              } else {
                cfg.encrypted = false
              }
            }
            if (typeof patch.encrypted === 'boolean') {
              if (patch.encrypted && !(await getAutoExportPassword())) {
                throw new Error('Set a backup password first')
              }
              cfg.encrypted = patch.encrypted
            }
            if (typeof patch.enabled === 'boolean') cfg.enabled = patch.enabled
            if (Array.isArray(patch.calendars)) cfg.calendars = patch.calendars.map(String)
            await saveAutoExportCfg(cfg)
          }
          if (msg.method !== 'autoExportGet') await runAutoExport()
          return publicAutoExportCfg(await loadAutoExportCfg(), !!(await getAutoExportPassword()))
        })()
          .then((result) => respond({ result }))
          .catch((err: any) => respond({ error: err?.message ?? String(err) }))
        return
      }

      const bareId = _nextId++
      _pending.set(bareId, result => {
        webViewRef.current?.injectJavaScript(
          'window.__pearResponse(' + JSON.stringify({ ...result, id: msg.id }) + ');true;'
        )
      })
      sendToWorklet({ ...msg, id: bareId })
      // Anything that changes events or groups refreshes the exported files.
      if (/^(put|delete|remove|import|leave|join)/i.test(msg.method ?? '')) scheduleAutoExport()
    } catch (err) { console.error('WebView msg error:', err) }
  }, [])

  useEffect(() => {
    const mount = ++_currentMount
    let buf = ''

    // Adopt a worklet that survived a quick Activity teardown (force-close →
    // reopen within the cleanup's terminate window): cancel its pending
    // terminate so the reopen doesn't get its own worklet killed mid-init — the
    // stuck-on-loading bug. Route 'ready' to THIS mount so re-init leaves the
    // loading screen even though the once-registered handler closed over a
    // prior mount's setter.
    if (_terminateTimer) { clearTimeout(_terminateTimer); _terminateTimer = null }
    _notifyReady = () => { setDbReady(true); dbReadyRef.current = true }
    _notifyError = (msg: string) => setError(msg)
    _injectEvent = (event: string, data: any) => {
      webViewRef.current?.injectJavaScript(
        'window.__pearEvent(' + JSON.stringify(event) + ',' + JSON.stringify(data) + ');true;'
      )
    }
    // Remount rather than reload: the WebView's source is inline HTML with
    // baseUrl 'https://localhost', and WKWebView's reload() re-requests that
    // baseUrl for real - so on iOS it tried to fetch https://localhost and
    // showed "Failed to start PearCal. Could not connect to the server"
    // (reported on-device 2026-07-27). Android re-renders the HTML instead,
    // which is why only iOS broke. Bumping the key drops the old React tree
    // and loads the same inline HTML fresh, which is what we actually wanted.
    _remountWebView = () => { setWebViewReady(false); setWebViewEpoch(n => n + 1) }

    async function start () {
      // Clear stale bundles — keep only the 2 most recent (bare + UI)
      try {
        const cacheDir = FileSystem.cacheDirectory!
        const cacheContents = await FileSystem.readDirectoryAsync(cacheDir)
        const bundles = cacheContents.filter(f => f.startsWith('ExponentAsset') && f.endsWith('.bundle'))
        if (bundles.length > 2) {
          const infos = await Promise.all(bundles.map(async f => {
            const info = await FileSystem.getInfoAsync(cacheDir + f)
            return { name: f, modificationTime: (info as any).modificationTime ?? 0 }
          }))
          infos.sort((a, b) => b.modificationTime - a.modificationTime)
          for (const info of infos.slice(2)) {
            await FileSystem.deleteAsync(cacheDir + info.name, { idempotent: true })
          }
        }
      } catch(e) {}
      const docDir = FileSystem.documentDirectory!
      const dataUri = docDir + 'pearcal'
      await FileSystem.makeDirectoryAsync(dataUri, { intermediates: true }).catch(() => {})
      const dataDir = dataUri.replace(/^file:\/\//, '')

      // iPhone: keep the calendars, the export settings and the page's own storage out
      // of iCloud Backup. No-op on Android, see modules/backup-exclusion.
      await excludeFromBackup(dataDir)
      await excludeFromBackup(AUTO_EXPORT_CFG_FILE)
      await excludeFromBackup(docDir.replace(/\/Documents\/?$/, '/Library/WebKit'))

      // Nudge iOS to show the Local Network prompt so same-WiFi peers connect
      // directly (see modules/local-network). Fire-and-forget; no-op off iOS.
      requestLocalNetworkPermission()

      // Remove any seed phrase the old backup feature left in iCloud Keychain /
      // Google Block Store. One-time, best-effort, and nothing here waits on it.
      scrubLegacyCloudBackup().catch(() => {})

            // Request notification permission on first launch (Android 13+)
            if (Platform.OS === 'android') {
              try {
                const { PermissionsAndroid } = require('react-native')
                await PermissionsAndroid.request(
                  'android.permission.POST_NOTIFICATIONS',
                  {
                    title: 'PearCal Reminders',
                    message: 'Allow PearCal to send event reminders',
                    buttonPositive: 'Allow',
                    buttonNegative: 'Deny',
                  }
                )
              } catch(e) { console.log('Permission request error:', e) }
            }
      const jsAsset = Asset.fromModule(require('../assets/app-ui.bundle'))
      await jsAsset.downloadAsync()
      const appBundleJs = await fetch(jsAsset.localUri!).then(r => r.text())
      setHtml(buildHtml(appBundleJs))

      const bareModule = Platform.OS === 'ios'
        ? require('../assets/bare-ios.bundle')
        : require('../assets/bare-universal.bundle')
      const bundleAsset = Asset.fromModule(bareModule)
      await bundleAsset.downloadAsync()
      const source = await fetch(bundleAsset.localUri!).then(r => r.text())

      if (_workletStarted && _worklet) {
        // Warm reopen: the worklet survived the Activity teardown (its pending
        // terminate was cancelled at the top of this effect). The teardown's
        // `shutdown` closed its DB, so re-init to reopen it; init() → 'ready'
        // then reaches THIS mount via _notifyReady.
        _workletStopping = false
        sendToWorklet({ method: 'init', dataDir, platform: Platform.OS, deviceName: deviceModel() })
        return
      }
      if (!_ensureWorkletStarted) {
        // Memoized single-writer bring-up (proposal 2026-07-11 Part 5): the body
        // runs exactly once even under a near-simultaneous re-entry, so the
        // Autobase writer core is never opened twice. Body kept at its existing
        // indent to keep the diff to the wrapper lines only.
        _ensureWorkletStarted = makeStartLock(async () => {
      // This body registers the COMPLETE set of IPC event handlers, and
      // `_eventHandlers` is module-level so it outlives any single mount. The
      // teardown below nulls `_ensureWorkletStarted` but cannot clear the map
      // (a warm reopen adopts the live worklet and its handlers), so without
      // this every cold re-entry appended a second, third, Nth copy of every
      // handler and each one fired on the same IPC message. One `syncNotify`
      // then became N identical notifications at the same instant (TODO #126).
      // Clearing here rather than in the teardown makes it idempotent by
      // construction: whatever path got us here, exactly one copy survives.
      _events.reset()
      const nextWorklet = new Worklet()
      _worklet = nextWorklet
      _workletReady = false

      nextWorklet.IPC.on('data', (chunk: Uint8Array) => {
        buf += b4a.toString(chunk)
        const lines = buf.split('\n')
        buf = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.trim()) continue
          try {
            const msg = JSON.parse(line)
            if (msg.type === 'event') {
              _events.dispatch(msg.event, msg.data)
            } else if (msg.type === 'response') {
              const resolve = _pending.get(msg.id)
              if (resolve) { _pending.delete(msg.id); resolve(msg) }
            } else if (msg.type === 'nativeRequest') {
              handleNativeRequest(msg)
            }
          } catch (e) { console.error('IPC parse error:', e) }
        }
      })

      onEvent('bareReady', () => sendToWorklet({ method: 'init', dataDir, platform: Platform.OS, deviceName: deviceModel() }))
      onEvent('appDataReset', (data: any) => {
        // The worklet has already wiped the data and re-init'd itself (TODO
        // #118). Two things it cannot do from in there, so they land here.
        //
        // 1. Cancel the scheduled OS alarms. Reminders live in AlarmManager /
        //    UNUserNotificationCenter, NOT in the database, so a wipe leaves
        //    them armed and the user keeps getting reminders for events that
        //    no longer exist.
        // 2. Reload the WebView. It still holds the previous user's React
        //    state - profile, groups, the open settings sheet - and rendering
        //    that over an empty database is how you get a UI insisting on
        //    groups that are gone.
        ;(async () => {
          await setReminders([])
          console.log('[reset] cleared scheduled reminders, remounting WebView (keepIdentity=' +
            !!data?.keepIdentity + ')')
          if (_remountWebView) _remountWebView()
        })().catch(() => {})
      })
      onEvent('widgetCache', (payload: any) => {
        const mod = (NativeModules as any).WidgetCache
        if (mod?.writeCache) mod.writeCache(JSON.stringify(payload)).catch?.(() => {})
      })
      onEvent('ready', () => {
        if (_workletStopping) return // sent just before the shutdown; the next init sends its own
        // Registered once per process, so route to the CURRENT mount via
        // _notifyReady rather than this closure's (possibly stale) setDbReady —
        // otherwise a warm remount's fresh component never leaves the loading screen.
        if (_notifyReady) _notifyReady()
        else { setDbReady(true); dbReadyRef.current = true }
        _autoExportDbReady = true
        _workletReady = true
        scheduleAutoExport()
        if (Platform.OS === 'ios') {
          PearCalBGSync?.checkPendingBGSync?.().then((pending: boolean) => {
            if (pending) {
              workletCall('sync').then(() => _remindersSet)
                .then(() => PearCalBGSync.completeBGSync(true), () => PearCalBGSync.completeBGSync(false))
            }
          }).catch(() => {})
        }
      })
      onEvent('error', (msg: string) => {
        if (msg && msg.includes('keep awake')) return // ignore second worklet startup error
        if (_notifyError) _notifyError(msg)
        else setError(msg)
      })
      onEvent('groupKeyUpdated', (group: any) => { _injectEvent?.('groupKeyUpdated', group) })
      onEvent('reminders', (list: any) => { setReminders(Array.isArray(list) ? list : []) })
      onEvent('sync', (payload: any) => {
        _injectEvent?.('sync', payload)
        scheduleAutoExport()
      })
      onEvent('syncing', (data: any) => { _injectEvent?.('syncing', data) })
      onEvent('synced', (data: any) => { _injectEvent?.('synced', data) })
      onEvent('groupDeleted', (groupId: string) => { _injectEvent?.('groupDeleted', groupId) })
      onEvent('restoreChanged', (data: any) => { _injectEvent?.('restoreChanged', data ?? null) })
      onEvent('joinFailed', (data: any) => { _injectEvent?.('joinFailed', data ?? null) })
      onEvent('joinStalled', (data: any) => { _injectEvent?.('joinStalled', data ?? null) })
      onEvent('personalCalendarsChanged', (data: any) => { _injectEvent?.('personalCalendarsChanged', data ?? null) })
      onEvent('subscriptionsChanged', (data: any) => { _injectEvent?.('subscriptionsChanged', data ?? null) })
      onEvent('pendingApproval', (groupId: string) => { _injectEvent?.('pendingApproval', groupId) })
      onEvent('pendingApprovalCleared', (groupId: string) => { _injectEvent?.('pendingApprovalCleared', groupId) })
      onEvent('pendingRejoin', (data: any) => { _injectEvent?.('pendingRejoin', data) })
      onEvent('inviteBlocked', (groupId: string) => { _injectEvent?.('inviteBlocked', groupId) })

      // Device-pair events (TODO #11 Phase 4). Forward to WebView so the
      // OnboardingModal + ProfileTab listeners react to pair lifecycle.
      onEvent('pairingStarted', (data: any) => { _injectEvent?.('pairingStarted', data) })
      onEvent('pairingCompleted', (data: any) => { _injectEvent?.('pairingCompleted', data) })
      onEvent('pairingFailed', (data: any) => { _injectEvent?.('pairingFailed', data) })
      onEvent('pairingExpired', (data: any) => { _injectEvent?.('pairingExpired', data) })
      onEvent('pairingConfirm', (data: any) => { _injectEvent?.('pairingConfirm', data) })
      onEvent('pairingConfirmGone', (data: any) => { _injectEvent?.('pairingConfirmGone', data) })
      onEvent('pairingNumber', (data: any) => { _injectEvent?.('pairingNumber', data) })

      // Identity-scoped profile sync (TODO #11 follow-up). Fires when a
      // sibling device edits name/avatar so the UI re-reads profile state.
      onEvent('profileChanged', (data: any) => { _injectEvent?.('profileChanged', data ?? null) })

      // Linked-devices list change (TODO #95). Fires when any device's
      // deviceMeta row is added or renamed so the Profile -> DEVICES list
      // refreshes.
      onEvent('linkedDevicesChanged', (data: any) => { _injectEvent?.('linkedDevicesChanged', data ?? null) })

      // Blind-peer list change (#116 facet #2). Fires when a seederFollow row is
      // added/updated/removed - including a live seeder groupCount update - so the
      // Profile -> Blind Peer list refreshes in place.
      onEvent('blindPeersChanged', (data: any) => { _injectEvent?.('blindPeersChanged', data ?? null) })

      onEvent('scheduleMorningDigest', async (items: any) => {
        try {
          for (let i = 0; i < MORNING_DIGEST_SLOTS; i++) {
            await PearCalNotifications?.cancel?.(MORNING_DIGEST_BASE + i).catch(() => {})
          }
          if (!Array.isArray(items)) return
          for (const it of items) {
            if (!it || typeof it.slot !== 'number' || !it.fireAt) continue
            if (it.fireAt <= Date.now()) continue
            try {
              await PearCalNotifications?.schedule?.({
                id:    MORNING_DIGEST_BASE + it.slot,
                title: it.title ?? 'Good morning',
                body:  it.body ?? '',
                fireAt: it.fireAt,
                tab:   'calendar',
              })
            } catch (e: any) {
              console.log('Morning digest schedule error (non-fatal):', e?.message)
            }
          }
        } catch (e) {}
      })

      onEvent('cancelMorningDigest', async () => {
        for (let i = 0; i < MORNING_DIGEST_SLOTS; i++) {
          await PearCalNotifications?.cancel?.(MORNING_DIGEST_BASE + i).catch(() => {})
        }
      })

      onEvent('syncNotify', (data: any) => {
        try { queueSyncNotify(data) } catch (e) {}
      })

      // Handle share requests from WebView
      onEvent('canOpenLightning', (can: boolean) => { _injectEvent?.('canOpenLightning', can) })
      onEvent('haptic', (style: string) => {
        PearCalHaptic?.impact?.(style ?? 'light')
      })
      onEvent('qrScanResult', (result: string) => { _injectEvent?.('qrScanResult', result) })
      onEvent('nativeShare', (data: any) => {
        try {
          const { title, text } = data
          PearCalShare?.share?.(title ?? '', text ?? '').catch?.(() => {})
        } catch (e) {}
      })
      onEvent('takePhoto', () => {
        PearCalCamera?.capture?.()
          .then((base64: string) => {
            setTimeout(() => { _injectEvent?.('cameraResult', base64) }, 500)
          })
          .catch(() => {})
      })
      onEvent('qrScan', () => {
        PearCalQRScanner?.scan?.()
          .then((result: string) => { _injectEvent?.('qrScanResult', result) })
          .catch(() => {})
      })

      try {
        nextWorklet.start('/bare.bundle', source)
        _workletStarted = true
      } catch (e) {
        _workletStarted = false
        _worklet = null
        try { nextWorklet.terminate?.() } catch {}
        throw e
      }
        })
      }
      await _ensureWorkletStarted()

      // Initial check for link set before React loaded
      const { PearCalLink } = NativeModules
      if (PearCalLink) {
        try {
          const link = await PearCalLink.getPendingLink()
          if (link) {
              setPendingInvite(link)
          }
        } catch(e) {}
      }
    }

    start().catch(e => setError(e.message))
    return () => {
      // Android can start the new window before it removes this one. The worklet
      // is then the new window's: leave it alone (TODO #261).
      if (mount !== _currentMount) return
      // This mount is going away; stop routing 'ready' into its (now stale)
      // setter. A reopen re-sends init and installs its own _notifyReady, so the
      // fresh mount gets the 'ready' that leaves the loading screen.
      _notifyReady = null
      _remountWebView = null
      _injectEvent = null
      _notifyError = null
      _autoExportDbReady = false  // the shutdown below closes the database
      if (_worklet) {
        _workletStopping = true
        sendToWorklet({ method: 'shutdown', args: [], id: -1 })
        // Delay the terminate so a quick reopen can adopt the worklet and CANCEL
        // this timer (see the effect top) — otherwise it would kill the worklet
        // out from under the reopened Activity mid-init → stuck loading screen.
        _terminateTimer = setTimeout(() => {
          _terminateTimer = null
          try { _worklet?.terminate() } catch(e) {}
          _worklet = null
          _workletStarted = false
          _workletStopping = false
          _ensureWorkletStarted = null
        }, 3000)
      }
    }
  }, [])
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      webViewRef.current?.injectJavaScript('if(window.__pearBack) window.__pearBack(); true;')
      return true
    })
    return () => sub.remove()
  }, [])

  // Forward OS light/dark changes into the WebView (TODO #196). Needed on
  // Android where WebView prefers-color-scheme does not track night mode
  // reliably, and keeps iOS in sync immediately on system theme flips.
  useEffect(() => {
    if (!webViewReady) return
    const pushScheme = (cs: string | null | undefined) => {
      const scheme = cs === 'light' ? 'light' : 'dark'
      webViewRef.current?.injectJavaScript(
        `window.__pearColorScheme=${JSON.stringify(scheme)};window.dispatchEvent(new Event('pearcolorscheme'));true;`
      )
    }
    pushScheme(Appearance.getColorScheme())
    const sub = Appearance.addChangeListener(({ colorScheme }) => pushScheme(colorScheme))
    return () => sub.remove()
  }, [webViewReady])

  // Trigger resync when app returns to foreground
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: string) => {
      // Renderer recovery runs BEFORE (and independently of) the resync branch
      // below: that one is gated on dbReadyRef, but a frozen WebView has nothing
      // to do with whether the DB is up, and gating it there would skip recovery
      // on exactly the slow-start cases most likely to have been backgrounded.
      //
      // How long we were away is tracked on BOTH platforms now, not just Android:
      // the worklet needs it to decide whether the swarm's connections are stale
      // enough to rebuild from scratch. Compute it once here, before either
      // consumer below, since the Android renderer-recovery branch used to clear
      // `_backgroundedAt` and would otherwise leave foregroundSync reading zero.
      let bgMs = 0
      if (state === 'background' || state === 'inactive') {
        if (_backgroundedAt === 0) _backgroundedAt = Date.now()
      } else if (state === 'active') {
        bgMs = _backgroundedAt ? Date.now() - _backgroundedAt : 0
        _backgroundedAt = 0
      }
      if (Platform.OS === 'android' && state === 'active') {
        if (bgMs >= WEBVIEW_RECOVERY_MIN_BG_MS && !_folderPickerOpen && WebViewRecovery?.terminateRenderer) {
          WebViewRecovery.terminateRenderer().catch(() => {})
        }
      }
      if (state === 'active' && dbReadyRef.current) {
        sendToWorklet({ method: 'foregroundSync', id: -98, args: [{ bgMs, platform: Platform.OS }] })
        sendToWorklet({ method: 'refreshWidgetCache', id: -97, args: [] })
        scheduleAutoExport()
      } else if (state === 'background' && Platform.OS === 'android') {
        // react-native-bare-kit registers a global AppState listener that
        // suspend()s the worklet on 'background' (node_modules/react-native-bare-kit
        // /index.js: AppState 'change' → update('background') → suspend()). That
        // freezes the Bare event loop — the 15s sync tick stops, remote group ops
        // stop replicating/applying, and no syncNotify fires until the next
        // foreground catch-up (#100). We run BareService (a foreground service) +
        // a wake lock specifically to keep syncing in the background, so undo the
        // auto-suspend by resuming. Deferred to the next tick so it lands after
        // BareKit's synchronous suspend handler (which is registered earlier, at
        // module import, and so fires first). Android only — iOS genuinely
        // suspends the process in the background and has no foreground-service path.
        setTimeout(() => { try { _worklet?.resume() } catch (e) {} }, 0)
      }
    })
    return () => sub.remove()
  }, [])

  const textSize = textPercent(useWindowDimensions().fontScale)
  useEffect(() => {
    if (!webViewReady) return
    webViewRef.current?.injectJavaScript(`document.documentElement.style.setProperty('--text-scale',${textSize / 100});${Platform.OS === 'ios' ? `document.body.style.webkitTextSizeAdjust='${textSize}%';` : ''}true;`)
  }, [textSize, webViewReady])

  if (error) return (
    <View style={styles.center}>
      <Text maxFontSizeMultiplier={MAX_TEXT} style={styles.emoji}>warning</Text>
      <Text maxFontSizeMultiplier={MAX_TEXT} style={styles.errorText}>Failed to start PearCal</Text>
      <Text maxFontSizeMultiplier={MAX_TEXT} style={styles.errorDetail}>{error}</Text>
    </View>
  )

  if (!dbReady || !html) return <PearLoadingScreen />

  const redeliverLastLink = () => {
    const last = lastInjectedLinkRef.current
    if (last && Date.now() - last.at < LINK_REDELIVER_MS) {
      lastInjectedLinkRef.current = null
      setPendingInvite(last.url)
    }
  }

  return (
    <WebView
      key={webViewEpoch}
      ref={webViewRef}
      source={{ html, baseUrl: 'https://localhost' }}
      style={[styles.webview, { backgroundColor: pageColor }]}
      textZoom={textSize}
      onMessage={onWebViewMessage}
      javaScriptEnabled
      domStorageEnabled
      originWhitelist={['*']}
      injectedJavaScriptBeforeContentLoaded={`window.__pearPlatform=${JSON.stringify(Platform.OS)};window.__pearColorScheme=${JSON.stringify(Appearance.getColorScheme() === 'light' ? 'light' : 'dark')};${(() => {
        const mod = (NativeModules as any).PearCalScreenshot
        const scene = mod?.scene ?? 0
        const dark = mod?.dark ?? -1
        if (scene <= 0) return ''
        return `window.__PEARCAL_SCREENSHOT_SCENE=${scene};window.__PEARCAL_SCREENSHOT_DARK=${dark};`
      })()}true;`}
      onLoadEnd={() => setWebViewReady(true)}
      // Fires when the renderer dies — including the deliberate terminate above
      // (didCrash=false). Reloading rebinds a FRESH render process to the current
      // window surface, which is the whole point; without this the terminate
      // would leave a blank WebView. webViewReady must drop first, or the effects
      // gated on it would inject into a WebView that no longer exists.
      onRenderProcessGone={(e: any) => {
        console.warn('[webview] render process gone, didCrash=' + e?.nativeEvent?.didCrash + ' -> reload')
        setWebViewReady(false)
        webViewRef.current?.reload()
        redeliverLastLink()
      }}
      // The same on iPhone: iOS ends the page's process while the app waits in the
      // background, and without this the screen stays black.
      onContentProcessDidTerminate={() => {
        console.warn('[webview] content process ended -> new WebView')
        _remountWebView?.()
        redeliverLastLink()
      }}
      onError={e => setError(e.nativeEvent.description)}
    />
  )
}

// Fills the brief gap between the native splash and the WebView being ready.
// The pear icon (frame-free) on the same dark background reads as a continuation
// of the native splash; a gentle breathing pulse signals that it is still loading.
function PearLoadingScreen() {
  const pulse = useRef(new Animated.Value(1)).current
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.06, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1,    duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    ).start()
  }, [])
  return (
    <View style={styles.center}>
      <Animated.Image source={require('../assets/images/icon.png')} style={[styles.icon, { transform: [{ scale: pulse }] }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  webview: { flex: 1, backgroundColor: '#111' },
  center:  { flex: 1, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', gap: 12 },
  icon:        { width: 96, height: 96, borderRadius: 21 },
  errorText:   { color: '#D45F7A', fontSize: 14 },
  errorDetail: { color: '#888', fontSize: 11, fontFamily: 'monospace', textAlign: 'center', padding: 16 },
})