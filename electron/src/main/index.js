// PearCal desktop — Electron main entry. Phase E3 adds tray + close-to-tray,
// deep-link receive (pearcal://), and lifecycle hooks for graceful quit.
// Renderer ↔ main IPC contract is unchanged from E2; the new behavior lives
// behind ipcMain handlers and Electron app events.

// AppImage / desktop-launcher launches give us stdio wired to pipes whose
// other end can close (e.g. the launcher exits a few seconds after spawn).
// The next write to stderr then throws EPIPE asynchronously with no listener,
// surfacing as Electron's "A JavaScript error occurred in the main process"
// dialog. bare.js logs freely via console.warn/error from peer-connection
// error handlers, so install listeners that swallow EPIPE on both stdio
// streams. Other write errors still throw.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (err) => {
    if (err && (err.code === 'EPIPE' || err.code === 'ERR_STREAM_DESTROYED')) return
    throw err
  })
}

if (process.platform === 'linux') {
  process.env.ELECTRON_DISABLE_SANDBOX = '1'
}

const path = require('path')
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, shell, dialog, powerMonitor } = require('electron')
const { createBareKitShim } = require('./barekit-shim')
const { installBridge } = require('./bare-bridge')
const { reconcileSchedule } = require('./shell-handlers')
const { wakeGapFrom, WAKE_POLL_INTERVAL_MS } = require('../../vendor/src/lib/wakeGap.js')
const updateChecker = require('./update-checker')
const autoUpdater = require('./auto-updater')
const { startLogFile } = require('./log-file')

// Keep a copy of everything this process (and the worklet inside it) prints,
// so a field report has evidence even after a self-update (TODO #208).
startLogFile(path.join(app.getPath('userData'), 'logs'))
console.log('[main] PearCal ' + app.getVersion() + ' started')

// Targets that can update themselves in place: NSIS (Windows) and AppImage
// (Linux, identified by the $APPIMAGE env the runtime sets). Everything else —
// .deb, the unsigned/un-notarized Mac .dmg, and the unpackaged dev build —
// uses the notify-and-link checker instead.
const SUPPORTS_IN_PLACE_UPDATE =
  process.platform === 'win32' ||
  (process.platform === 'linux' && !!process.env.APPIMAGE)

// Single instance — the second invocation should focus the existing window
// (and forward any pearcal:// URL it was launched with) instead of opening
// a new one. requestSingleInstanceLock returns false in the second process,
// which immediately quits.
if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

// Register pearcal:// for cold-launch on macOS (open-url) and Win/Linux
// (second-instance argv). Mac also needs the app's Info.plist to declare
// the scheme — handled by electron-builder.protocols in Phase E4.
app.setAsDefaultProtocolClient('pearcal')

// AppUserModelID: Win10/11 looks up the app's display name + icon for
// toast notifications and Start menu grouping by this id. Without it,
// notifications show the executable-derived id (e.g. "app.electron.
// pearcal-electron") instead of "PearCal" and use a generic icon.
// Must match electron-builder's `appId` in package.json so the installer's
// Start-menu shortcut, the notification bridge, and the main process all
// reference the same identity. No-op on macOS/Linux but harmless.
app.setAppUserModelId('com.pearcal.desktop')

let mainWindow = null
let tray = null
let isQuitting = false
let pendingDeepLink = null  // arrived before window was ready

const shim = createBareKitShim()
const bridge = installBridge({
  shim,
  getMainWindow: () => mainWindow,
  requestQuit: () => { isQuitting = true; app.quit() }
})

// vendor/src/bare.js is a copy of ../../../src/bare.js placed there by
// scripts/prepack.js (postinstall + before each build) so the electron/
// subproject is self-contained for electron-builder packaging. Mobile
// continues to use ../../../src/bare.js directly via its own bundler.
require('../../vendor/src/bare.js')

app.whenReady().then(() => {
  const dataDir = path.join(app.getPath('userData'), 'pearcal')
  bridge.sendToBare({ method: 'init', dataDir, platform: 'desktop' })
  createWindow()
  createTray()

  // If we were cold-launched with a pearcal:// URL on Win/Linux, it lives
  // in process.argv. Capture it here so it gets delivered once the renderer
  // installs window.__pearHandleInvite.
  const cliUrl = process.argv.find(a => /^(pearcal:\/\/(join|pair|day\/|event\/)|pear:\/\/pearcal\/(join|pair))/.test(a))
  if (cliUrl) deliverDeepLink(cliUrl)

  // Reminders are stored as setTimeout handles in shell-handlers' in-memory
  // Map (see _reminders) and die with the process. Mobile's OS-managed
  // alarms survive restart; we have to walk the bare DB on cold launch and
  // re-schedule. callBare queues until bare init resolves, so this is safe
  // to fire-and-forget here.
  rehydrateReminders().catch(e => console.warn('[main] reminder rehydration failed:', e?.message ?? e))
  scheduleNextRehydration()

  // powerMonitor is only usable once the app is ready.
  startWakeWatch()

  if (SUPPORTS_IN_PLACE_UPDATE) {
    autoUpdater.start({ getMainWindow: () => mainWindow })
  } else {
    updateChecker.start({ getMainWindow: () => mainWindow })
  }
})

// Daily rolling rehydration interval. Desktop's setTimeout reminders die with
// the process (mobile's OS alarms survive), and firings past setTimeout's
// ~24.8-day ceiling can't be armed yet, so we re-run the reconcile daily to pull
// far-future firings in as they approach.
const REHYDRATE_INTERVAL_MS = 24 * 60 * 60 * 1000

// Re-arm reminders through the SAME top-K reconcile the shared UI uses live
// (computeUpcomingReminders → reconcileSchedule). Both drive the one
// _reconcileTimers batch in shell-handlers, so the cold-launch/daily rehydration
// and the UI's save/edit/foreground reconciles replace each other rather than
// double-fire. This is what makes a reminder created while the window is hidden
// in the tray actually arm without waiting for the next daily tick or a restart.
async function rehydrateReminders () {
  let tzName = null
  try { tzName = Intl.DateTimeFormat().resolvedOptions().timeZone } catch (_) {}
  const triples = await bridge.callBare('computeUpcomingReminders', [50, tzName])
  const list = Array.isArray(triples) ? triples : []
  reconcileSchedule(list, () => mainWindow)
  if (list.length) console.log('[main] rehydrated reminders: armed ' + list.length + ' upcoming firing(s)')
}

// Daily rolling rehydration so firings past setTimeout's ~24.8-day ceiling get
// armed as they approach, without requiring the user to restart. The reconcile
// batch replaces itself each pass, so re-running is idempotent (never duplicates).
let _rehydrateTimer = null
function scheduleNextRehydration () {
  if (_rehydrateTimer) clearTimeout(_rehydrateTimer)
  _rehydrateTimer = setTimeout(() => {
    rehydrateReminders().catch(e => console.warn('[main] reminder rehydration failed:', e?.message ?? e))
    scheduleNextRehydration()
  }, REHYDRATE_INTERVAL_MS)
}

const WEBSITE = 'https://peerloomllc.com'
const GITHUB_ISSUES = 'https://github.com/peerloomllc/pearcal-native/issues'

// Minimal application menu. PearCal is tray-based and the WebView UI is
// self-contained, so we ship just Edit (roles — required for Cmd/Ctrl text
// shortcuts to work in inputs on macOS) + Help (About / website / report an
// issue), plus the conventional macOS app menu. Replaces the dev-looking default
// Electron menu on macOS (which exposed DevTools + linked to electronjs.org) and
// the no-menu state on Windows/Linux.
function installAppMenu () {
  const isMac = process.platform === 'darwin'
  const open = (url) => shell.openExternal(url).catch(() => {})
  const showAbout = () => {
    dialog.showMessageBox(mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined, {
      type: 'info',
      title: 'About PearCal',
      message: 'PearCal',
      detail: 'Version ' + app.getVersion() +
        '\n\nA peer-to-peer calendar — no accounts, no servers. Your events live only on your devices and sync directly between them.' +
        '\n\n© PeerLoom LLC · ' + WEBSITE,
      buttons: ['OK', 'Visit Website'],
      defaultId: 0,
      cancelId: 0
    }).then(({ response }) => { if (response === 1) open(WEBSITE) }).catch(() => {})
  }

  const template = []
  if (isMac) {
    template.push({
      label: 'PearCal',
      submenu: [
        { label: 'About PearCal', click: showAbout },
        { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit', label: 'Quit PearCal' }
      ]
    })
  }
  template.push({
    label: 'Edit',
    submenu: [
      { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
      ...(isMac
        ? [{ role: 'pasteAndMatchStyle' }, { role: 'delete' }, { role: 'selectAll' }]
        : [{ role: 'delete' }, { type: 'separator' }, { role: 'selectAll' }])
    ]
  })
  template.push({
    role: 'help',
    submenu: [
      { label: 'PearCal Website', click: () => open(WEBSITE) },
      { label: 'Report an Issue…', click: () => open(GITHUB_ISSUES) },
      // macOS puts About in the app menu; Win/Linux have no app menu, so add it here.
      ...(isMac ? [] : [{ type: 'separator' }, { label: 'About PearCal', click: showAbout }])
    ]
  })
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow () {
  mainWindow = new BrowserWindow({
    width: 1536,
    height: 1080,
    minWidth: 720,
    minHeight: 480,
    backgroundColor: '#0f172a',
    title: 'PearCal',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '..', 'renderer', 'preload.js'),
      contextIsolation: false,
      nodeIntegration: false
    }
  })

  installAppMenu()
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'))

  mainWindow.webContents.once('did-finish-load', () => {
    bridge.flushBufferedEvents()
    if (pendingDeepLink) {
      const url = pendingDeepLink
      pendingDeepLink = null
      injectDeepLink(url)
    }
  })

  mainWindow.webContents.on('console-message', (_e, _level, message) => {
    console.log('[renderer]', message)
  })

  // Close-to-tray. The flag is set true by app.on('before-quit') and by the
  // tray's Quit menu item via requestQuit(); only then does the window
  // actually destroy itself. Otherwise close hides — same UX as mobile
  // pressing the home button.
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault()
      mainWindow.hide()
    }
  })
}

function createTray () {
  try {
    // Note for KDE Plasma Wayland devs: the tray (and BrowserWindow) icon
    // will show as a generic placeholder in `electron .` dev mode, regardless
    // of the file passed here. KDE resolves app icons via the system icon
    // theme + .desktop file, not the path Electron supplies at runtime —
    // packaging via electron-builder (Phase E4) installs a .desktop file
    // pointing at the properly registered icon, which fixes both.
    //
    // macOS menu-bar icons are conventionally white-on-transparent (template
    // images) so they auto-theme between light and dark menu bars. Use the
    // monochrome Android status-bar drawable (ic_stat_name) as the source on
    // Mac, downsized to 22×22 (the canonical menu-bar size), and flagged as
    // a template — Cocoa renders it black on light bg, white on dark bg.
    //
    // Linux/Windows trays expect a colored full-bleed icon and use the
    // standard build/icon.png (resized once to keep the source tiny — Mac
    // doesn't auto-resize at all; Linux/Windows do but starting from 32×32
    // avoids any "1024×1024 source got blurred down" surprise).
    let trayIcon
    if (process.platform === 'darwin') {
      const trayPath = path.join(__dirname, '..', '..', 'build', 'tray-icon.png')
      trayIcon = nativeImage.createFromPath(trayPath).resize({ width: 22, height: 22 })
      trayIcon.setTemplateImage(true)
    } else {
      const iconPath = path.join(__dirname, '..', '..', 'build', 'icon.png')
      trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 32, height: 32 })
    }
    tray = new Tray(trayIcon)
    tray.setToolTip('PearCal')
    tray.setContextMenu(Menu.buildFromTemplate([
      {
        label: 'Show PearCal',
        click: () => { if (mainWindow) { mainWindow.show(); mainWindow.focus() } }
      },
      { type: 'separator' },
      {
        label: 'Quit PearCal',
        click: () => { isQuitting = true; app.quit() }
      }
    ]))
    tray.on('click', () => { if (mainWindow) { mainWindow.show(); mainWindow.focus() } })
  } catch (e) {
    console.error('[main] tray setup failed:', e?.message ?? e)
  }
}

// Deep link routing. Mobile injects pearcal:// URLs into
// window.__pearHandleInvite, which is set up by src/ui/main.jsx with a
// pre-mount buffer. We do the same here.
function deliverDeepLink (url) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.webContents.isLoading()) {
      pendingDeepLink = url
    } else {
      injectDeepLink(url)
    }
  } else {
    pendingDeepLink = url
  }
}

function injectDeepLink (url) {
  const safe = JSON.stringify(url)
  // Pair URLs must bypass the join-sheet flow and go straight to
  // consumePairLink — mobile splits these in app/index.tsx:434-439, the
  // electron path needs the same split or the OnboardingModal pair handshake
  // never runs. Browser-clicked pearcal://pair URLs hit only this code path
  // (the OnboardingModal paste flow calls db.consumePairLink directly and
  // is unaffected).
  const isPair = /^(pearcal:\/\/pair|pear:\/\/pearcal\/pair)/.test(url)
  const fn = isPair ? '__pearHandlePair' : '__pearHandleInvite'
  mainWindow.webContents.executeJavaScript(
    `if (window.${fn}) window.${fn}(${safe}); true;`
  ).catch(() => {})
}

// macOS: cold launch from a pearcal:// URL fires open-url synchronously
// before app.whenReady; warm receipt fires whenever a URL is opened.
app.on('open-url', (event, url) => {
  event.preventDefault()
  deliverDeepLink(url)
  if (mainWindow) { mainWindow.show(); mainWindow.focus() }
})

// Win/Linux: second-instance fires when a second invocation is blocked by
// requestSingleInstanceLock. The URL lives in argv.
app.on('second-instance', (_event, argv) => {
  const url = argv.find(a => /^(pearcal:\/\/(join|pair|day\/|event\/)|pear:\/\/pearcal\/(join|pair))/.test(a))
  if (url) deliverDeepLink(url)
  if (mainWindow) { mainWindow.show(); mainWindow.focus() }
})

// ── Wake-from-sleep sync (TODO #167) ────────────────────────────────────────
//
// The phones run foregroundSync off AppState; the desktop ran it never, so a
// machine that slept for hours came back with the same dead connections the
// iPhone had and nothing at all to trigger a recovery. Hyperswarm cannot notice
// on its own: the sockets read as open and only each stream's own keep-alive
// eventually gives up, which is the multi-minute delay PR #312 was about.
//
// Two triggers, because neither is reliable alone. powerMonitor's resume is the
// clean signal but does not arrive on every Linux desktop environment, and a
// hibernating or paused machine can skip suspend entirely; the wall-clock check
// catches those. Both funnel into one place so a wake that fires both only syncs
// once.
let _sleptAt = 0
let _lastWakeSync = 0
let _wakePollAt = 0
let _wakePollTimer = null

function syncAfterWake (awayMs, reason) {
  if (awayMs <= 0) return
  // powerMonitor resume and the clock check routinely both fire for one wake.
  if (Date.now() - _lastWakeSync < 10_000) return
  _lastWakeSync = Date.now()
  console.log('[main] awake after ' + Math.round(awayMs / 1000) + 's (' + reason + '), resyncing')
  // platform is deliberately the real platform: the swarm-bounce decision only
  // carves out Android, whose worklet survives a background behind a foreground
  // service. A desktop that slept has no such protection and must rebuild.
  bridge.callBare('foregroundSync', [{ bgMs: awayMs, platform: process.platform }])
    .catch(e => console.warn('[main] wake resync failed:', e?.message ?? e))
  rehydrateReminders().catch(() => {})
}

function startWakeWatch () {
  powerMonitor.on('suspend', () => { _sleptAt = Date.now() })
  powerMonitor.on('resume', () => {
    const awayMs = _sleptAt ? Date.now() - _sleptAt : 0
    _sleptAt = 0
    // A resume with no recorded suspend still means we slept; fall back to the
    // poll interval so the bounce threshold is cleared rather than skipped.
    syncAfterWake(awayMs || WAKE_POLL_INTERVAL_MS * 2, 'powerMonitor resume')
  })
  _wakePollAt = Date.now()
  _wakePollTimer = setInterval(() => {
    const elapsed = Date.now() - _wakePollAt
    _wakePollAt = Date.now()
    const gap = wakeGapFrom(elapsed)
    if (gap) syncAfterWake(gap, 'clock gap')
  }, WAKE_POLL_INTERVAL_MS)
  if (_wakePollTimer.unref) _wakePollTimer.unref()
}

let _bareShutdownDone = false
let _bareShutdownInFlight = false
app.on('before-quit', (e) => {
  isQuitting = true
  if (_wakePollTimer) { clearInterval(_wakePollTimer); _wakePollTimer = null }
  if (_bareShutdownDone || !bridge) return
  e.preventDefault()
  if (_bareShutdownInFlight) return
  _bareShutdownInFlight = true
  Promise.race([
    bridge.callBare('shutdown').catch(() => {}),
    new Promise(r => setTimeout(r, 3000))
  ]).finally(() => {
    _bareShutdownDone = true
    app.quit()
  })
})

app.on('window-all-closed', () => {
  // With close-to-tray, this only fires when isQuitting is true (the
  // window was explicitly destroyed). Quit so the process actually exits.
  app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
  else if (mainWindow) mainWindow.show()
})
