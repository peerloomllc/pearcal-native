// In-place auto-update for targets that support it (NSIS on Windows, AppImage
// on Linux). electron-updater reads the latest.yml / latest-linux.yml that
// electron-builder uploads alongside each GitHub release (see build.publish in
// package.json) and downloads the new build. Once our signature on it is checked
// (update-verify.js) we prompt the user to restart into it. .deb and the unsigned/un-notarized Mac .dmg can't self-
// update — those stay on the notify-and-link path in update-checker.js.
//
// autoUpdater is a no-op unless the app is packaged, so main/index.js only
// starts this on the supported, packaged targets.

const { app, ipcMain, net, shell } = require('electron')
const path = require('path')
const { verifyUpdate } = require('./update-verify')
// Required lazily inside start() so platforms that never auto-update in place
// (the unsigned Mac .dmg, .deb) don't pull electron-updater in at module load.
// index.js requires this file on every platform but only calls start() on the
// supported targets — a top-level require here would crash Mac at launch if the
// dep were ever missing from the packed node_modules.
let autoUpdater = null

const INITIAL_DELAY_MS = 30 * 1000
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000   // every 6h while running

const RELEASES = 'https://github.com/peerloomllc/pearcal-native/releases/'

let _timer = null
let _checked = false   // the downloaded update carries our signature
let _getMainWindow = null

function _send (channel, payload) {
  const win = _getMainWindow?.()
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

function start ({ getMainWindow }) {
  _getMainWindow = getMainWindow

  autoUpdater = require('electron-updater').autoUpdater

  // Ask before downloading: surface the available version and only fetch it
  // when the user clicks Download. Once downloaded and checked, install on the
  // next quit if they don't restart right away.
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.logger = { info: console.log, warn: console.warn, error: console.error, debug () {} }

  autoUpdater.on('update-available', (info) => _send('update-can-download', { version: info?.version }))
  autoUpdater.on('download-progress', (p) => _send('update-progress', { percent: Math.round(p?.percent ?? 0) }))
  autoUpdater.on('update-downloaded', _onDownloaded)
  autoUpdater.on('error', (err) => console.warn('[autoupdate] error:', err?.message ?? err))

  // Renderer's "Download" button → start the download (progress + ready follow).
  ipcMain.handle('update:download', () => {
    _checked = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.downloadUpdate().catch(e => console.warn('[autoupdate] download failed:', e?.message ?? e))
  })
  // Renderer's "Restart now" button.
  ipcMain.handle('update:install', () => {
    if (!_checked) return
    try { autoUpdater.quitAndInstall() } catch (e) { console.warn('[autoupdate] install failed:', e?.message ?? e) }
  })
  ipcMain.handle('update:check-now', () => _check())
  // The button on the banner when the check of a download failed.
  ipcMain.handle('update:open', () => shell.openExternal(RELEASES + 'latest').catch(() => {}))

  setTimeout(_check, INITIAL_DELAY_MS)
  _timer = setInterval(_check, CHECK_INTERVAL_MS)
}

// A download may be installed once our signature on it is good. Otherwise the
// banner offers the download page.
async function _onDownloaded (info) {
  try {
    const name = path.basename(info.downloadedFile)
    const beside = async (ext) => {
      const res = await net.fetch(RELEASES + 'download/v' + info.version + '/' + name + ext, { signal: AbortSignal.timeout(30 * 1000) })
      if (!res.ok) throw new Error(name + ext + ': ' + res.status)
      return res.text()
    }
    await verifyUpdate({
      file: info.downloadedFile,
      name,
      sidecar: await beside('.sha256'),
      signature: await beside('.sha256.sig'),
      installed: app.getVersion(),
    })
    _checked = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.addQuitHandler()   // skipped at the download, when installing was not allowed yet
    _send('update-ready', { version: info.version })
  } catch (e) {
    console.warn('[autoupdate] not installing:', e?.message ?? e)
    _send('update-unchecked', { version: info?.version })
  }
}

function _check () {
  return autoUpdater.checkForUpdates().catch(e => console.warn('[autoupdate] check failed:', e?.message ?? e))
}

function stop () {
  if (_timer) { clearInterval(_timer); _timer = null }
}

module.exports = { start, stop }
