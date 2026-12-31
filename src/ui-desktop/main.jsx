// Desktop renderer entry. Mirrors src/ui/main.jsx for IPC bridge
// setup, but mounts the desktop App component (Apple-Calendar-shaped
// sidebar + grid layout) instead of the mobile-shaped tree.
//
// Most setup is identical to mobile because the IPC contract is
// platform-agnostic — preload.js wires window.ReactNativeWebView.
// postMessage to ipcMain bare-call, and the main-side electron
// shell-handlers intercept the same method names mobile's RN shell
// intercepts. Both renderers see the same db/notifs/sync surface.

import { handleInviteLink, buildReinviteLink } from '../invite.js'
import { isPearcalLink } from '../ui-shared/lib/pearLinks.js'
import { addPressKeys } from '../ui-shared/lib/pressKeys.js'
import { createRoot } from 'react-dom/client'
import { emitter } from '../ui-shared/index.js'
import App from './App.jsx'

// IPC bridge — same shape as mobile main.jsx. The Electron preload
// already pre-wires window.ReactNativeWebView.postMessage, so the
// `if (!window.__pearDB)` branch fires here too — main.jsx-style
// bridge sits on top of preload's postMessage.
if (!window.__pearDB) {
  let _nextId = 1
  const _pending = new Map()

  window.__pearDB = {
    call (method, ...args) {
      return new Promise((resolve, reject) => {
        const id = _nextId++
        _pending.set(id, msg => {
          if (msg.error) reject(new Error(msg.error))
          else resolve(msg.result)
        })
        window.ReactNativeWebView.postMessage(JSON.stringify({ id, method, args }))
      })
    }
  }

  window.__pearResponse = function (msg) {
    const resolve = _pending.get(msg.id)
    if (resolve) { _pending.delete(msg.id); resolve(msg) }
  }

  window.__pearEvent = function (event, data) {
    window.dispatchEvent(new CustomEvent('pear:' + event, { detail: data }))
  }
}

window.addEventListener('pear:sync', e => emitter.emit('sync', e.detail))
window.addEventListener('pear:cameraResult', e => emitter.emit('cameraResult', e.detail))
window.addEventListener('pear:groupKeyUpdated', e => emitter.emit('groupKeyUpdated', e.detail))
window.addEventListener('pear:groupDeleted', e => emitter.emit('groupDeleted', e.detail))
window.addEventListener('pear:restoreChanged', e => emitter.emit('restoreChanged', e.detail))
window.addEventListener('pear:inviteBlocked', (e) => { emitter.emit('groupDeleted', e.detail); emitter.emit('inviteBlocked') })
window.addEventListener('pear:syncing', e => emitter.emit('syncing', e.detail))
window.addEventListener('pear:synced', e => emitter.emit('synced', e.detail))
window.addEventListener('pear:pendingRejoin', e => emitter.emit('pendingRejoin', e.detail))
window.addEventListener('pear:pendingApproval', e => emitter.emit('pendingApproval', e.detail))
window.addEventListener('pear:pendingApprovalCleared', e => emitter.emit('pendingApprovalCleared', e.detail))
window.addEventListener('pear:pairingStarted',   e => emitter.emit('pairingStarted', e.detail))
window.addEventListener('pear:pairingCompleted', e => emitter.emit('pairingCompleted', e.detail))
window.addEventListener('pear:pairingFailed',    e => emitter.emit('pairingFailed', e.detail))
window.addEventListener('pear:pairingExpired',   e => emitter.emit('pairingExpired', e.detail))
window.addEventListener('pear:pairingConfirm',   e => emitter.emit('pairingConfirm', e.detail))
window.addEventListener('pear:pairingConfirmGone', e => emitter.emit('pairingConfirmGone', e.detail))
window.addEventListener('pear:pairingNumber',    e => emitter.emit('pairingNumber', e.detail))
window.addEventListener('pear:profileChanged',   e => emitter.emit('profileChanged', e.detail))
window.addEventListener('pear:linkedDevicesChanged', e => emitter.emit('linkedDevicesChanged', e.detail))

const db = {
  getProfile:    ()          => window.__pearDB.call('getProfile'),
  updateProfile: (u)         => window.__pearDB.call('updateProfile', u),
  listEvents:    (opts)      => window.__pearDB.call('listEvents', opts),
  putEvent:      (ev)        => window.__pearDB.call('putEvent', ev),
  deleteEvent:   (d, id)     => window.__pearDB.call('deleteEvent', d, id),
  deleteEventSeries: (rid)   => window.__pearDB.call('deleteEventSeries', rid),
  localDeleteEvent: (d, id)  => window.__pearDB.call('localDeleteEvent', d, id),
  addHolidays:      (evs)    => window.__pearDB.call('addHolidays', evs),
  getGroup:      (id)        => window.__pearDB.call('getGroup', id),
  // #164 - the link is built by the WORKLET, from the authoritative group
  // record. A UI copy can be missing the local-only encryptionKey and would
  // mint an invite that produces a keyless join.
  buildInvite:   (id)        => window.__pearDB.call('buildInvite', id),
  buildReinvite: (id)        => window.__pearDB.call('buildReinvite', id),
  listGroups:    ()          => window.__pearDB.call('listGroups'),
  putGroup:      (g)         => window.__pearDB.call('putGroup', g),
  deleteGroup:   (id)        => window.__pearDB.call('deleteGroup', id),
  isBlockedFromGroup: (id)   => window.__pearDB.call('isBlockedFromGroup', id),
  clearBlockedFromGroup: (id) => window.__pearDB.call('clearBlockedFromGroup', id),
  // TODO #146 - this was missing, and its absence was invisible. handleInviteLink
  // is SHARED with mobile (src/invite.js) and gates the keyless-group repair on
  // `db.repairKeylessGroup` being truthy, so on desktop the branch silently fell
  // through to `already_member` - which is exactly the dead end TODO #124 exists
  // to remove ("returning already_member here is exactly what made that cure a
  // dead end"), reintroduced on desktop by omission. A keyless group on Pear
  // Desktop could therefore not be healed by any user action at all. Nothing
  // failed loudly, because a missing proxy entry just reads as undefined.
  repairKeylessGroup: (id, k) => window.__pearDB.call('repairKeylessGroup', id, k),
  reinviteMember: (gid, mid) => window.__pearDB.call('reinviteMember', gid, mid),
  listMembers:   (gid)       => window.__pearDB.call('listMembers', gid),
  putMember:     (gid, m)    => window.__pearDB.call('putMember', gid, m),
  removeMember:  (gid, mid)  => window.__pearDB.call('removeMember', gid, mid),
  getAvatar:     (hash)      => window.__pearDB.call('getAvatar', hash),
  resyncGroup:   (groupId)   => window.__pearDB.call('resyncGroup', groupId),
  resyncAll:     ()          => window.__pearDB.call('resyncAll'),
  removeBrokenGroup: (id)    => window.__pearDB.call('removeBrokenGroup', id),
  setMemberNickname: (groupId, nick) => window.__pearDB.call('setMemberNickname', groupId, nick),
  getReminders:  (id)     => window.__pearDB.call('getReminders', id),
  putReminders:  (id, r)  => window.__pearDB.call('putReminders', id, r),
  getRsvp:       (eid, mid)       => window.__pearDB.call('getRsvp', eid, mid),
  listRsvps:     (eid)            => window.__pearDB.call('listRsvps', eid),
  listMyRsvps:   ()               => window.__pearDB.call('listMyRsvps'),
  putRsvp:       (eid, mid, s, gids) => window.__pearDB.call('putRsvp', eid, mid, s, gids),
  getPrivateNote: (id)       => window.__pearDB.call('getPrivateNote', id),
  putPrivateNote: (id, text) => window.__pearDB.call('putPrivateNote', id, text),
  // Personal calendars + per-device visibility (TODO #189).
  listPersonalCalendars:  ()  => window.__pearDB.call('listPersonalCalendars'),
  putPersonalCalendar:    (c) => window.__pearDB.call('putPersonalCalendar', c),
  deletePersonalCalendar: (id) => window.__pearDB.call('deletePersonalCalendar', id),
  getCalendarVisibility:  ()  => window.__pearDB.call('getCalendarVisibility'),
  setCalendarVisibility:  (v) => window.__pearDB.call('setCalendarVisibility', v),
  // Web calendar subscriptions (TODO #189 phase 2). fetchCalendarUrl is
  // answered by the native shell, the rest by the worklet.
  listSubscriptions:      ()  => window.__pearDB.call('listSubscriptions'),
  putSubscription:        (s) => window.__pearDB.call('putSubscription', s),
  deleteSubscription:     (id) => window.__pearDB.call('deleteSubscription', id),
  getSubscriptionFeeds:   ()  => window.__pearDB.call('getSubscriptionFeeds'),
  putSubscriptionFeed:    (id, f) => window.__pearDB.call('putSubscriptionFeed', id, f),
  fetchCalendarUrl:       (url, opts) => window.__pearDB.call('fetchCalendarUrl', url, opts),
  encryptBackup:          (text, pw) => window.__pearDB.call('encryptBackup', text, pw),
  decryptBackup:          (raw, pw)  => window.__pearDB.call('decryptBackup', raw, pw),
  // TODO #134 - the relay ENGINE was already here (prepack.js vendors src/, so
  // desktop picks up the shared worklet automatically), but the renderer is a
  // separate UI tree, so the relay was on with no way to turn it off. It is the
  // one control a privacy-minded user might actually want, so it should not have
  // stayed mobile-only.
  getRelayStatus:     ()  => window.__pearDB.call('getRelayStatus'),
  setUseRelay:        (on) => window.__pearDB.call('setUseRelay', on),
  getBlindPeerKey:    ()  => window.__pearDB.call('getBlindPeerKey'),
  setBlindPeerKey:    (k) => window.__pearDB.call('setBlindPeerKey', k),
  listPeerloomSeeders: () => window.__pearDB.call('listPeerloomSeeders'),
  keyringStatus:       () => window.__pearDB.call('keyringStatus'),
  revealRecoveryPhrase: () => window.__pearDB.call('revealRecoveryPhrase'),
  pairPeerloomSeeder:  (link) => window.__pearDB.call('pairPeerloomSeeder', link),
  setPeerloomSeederGroup: (k, gid, on) => window.__pearDB.call('setPeerloomSeederGroup', k, gid, on),
  forgetPeerloomSeeder: (k) => window.__pearDB.call('forgetPeerloomSeeder', k),
  removeBlindPeerKey: ()  => window.__pearDB.call('removeBlindPeerKey'),
  restoreMnemonic:    (m) => window.__pearDB.call('restoreMnemonic', m),
  restoreFromPhrase:  (m) => window.__pearDB.call('restoreFromPhrase', m),
  restoreStatus:      ()  => window.__pearDB.call('restoreStatus'),
  recoverCopy:        (gid) => window.__pearDB.call('recoverCopy', gid),
  getGroupHealth:     (gid) => window.__pearDB.call('getGroupHealth', gid),
  rebuildLocalGroup:  (gid) => window.__pearDB.call('rebuildLocalGroup', gid),
  resetBrokenGroup:   (gid) => window.__pearDB.call('resetBrokenGroup', gid),
  // #163: hand a group to another member, or claim one whose owner has gone
  // quiet. The engine checks both again in apply().
  transferOwnership:  (gid, targetId) => window.__pearDB.call('transferOwnership', gid, targetId),
  claimOwnership:     (gid) => window.__pearDB.call('claimOwnership', gid),
  listPendingRejoins: ()  => window.__pearDB.call('listPendingRejoins'),
  approveRejoin:      (gid, ipk) => window.__pearDB.call('approveRejoin', gid, ipk),
  denyRejoin:         (gid, ipk) => window.__pearDB.call('denyRejoin', gid, ipk),
  listPendingApprovals: ()  => window.__pearDB.call('listPendingApprovals'),
  enablePersonalSync:   ()  => window.__pearDB.call('enablePersonalSync'),
  startLinkingOver:     ()  => window.__pearDB.call('startLinkingOver'),
  getPersonalSyncStatus: () => window.__pearDB.call('getPersonalSyncStatus'),
  startPairing:         ()  => window.__pearDB.call('startPairing'),
  cancelPairing:        ()  => window.__pearDB.call('cancelPairing'),
  answerPairing:        (id, yes) => window.__pearDB.call('answerPairing', id, yes),
  consumePairLink:      (url) => window.__pearDB.call('consumePairLink', url),
  getPairingStatus:     ()  => window.__pearDB.call('getPairingStatus'),
  listLinkedDevices:    ()  => window.__pearDB.call('listLinkedDevices'),
  setDeviceNickname:    (n) => window.__pearDB.call('setDeviceNickname', n),
  removeDeviceFromList: (k) => window.__pearDB.call('removeDeviceFromList', k),
  // Desktop-only login-item control (TODO #103), intercepted in
  // electron/src/main/shell-handlers.js. Both resolve to the applied boolean.
  getLaunchAtLogin:     ()  => window.__pearDB.call('desktopGetLaunchAtLogin'),
  setLaunchAtLogin:     (b) => window.__pearDB.call('desktopSetLaunchAtLogin', b),
  // Automatic .ics export to a folder (TODO #186), also intercepted in main.
  getAutoExport:        ()  => window.__pearDB.call('desktopGetAutoExport'),
  setAutoExport:        (p) => window.__pearDB.call('desktopSetAutoExport', p),
  pickExportFolder:     ()  => window.__pearDB.call('desktopPickExportFolder'),
  writeAutoExport:      (f) => window.__pearDB.call('desktopWriteAutoExport', f),
}

const notifs = {
  scheduleForEvent: (ev, reminders) => window.__pearDB.call('scheduleForEvent', ev, reminders),
  cancelForEvent:   (id) => window.__pearDB.call('cancelForEvent', id),
  restoreAll:       ()   => window.__pearDB.call('restoreAll'),
}

const sync = {
  createGroup: (name, meta) => window.__pearDB.call('createGroup', name, meta),
  joinGroup:   (g)          => window.__pearDB.call('joinGroup', g),
  leaveGroup:  (id)         => window.__pearDB.call('leaveGroup', id),
  deleteGroup: (id)         => window.__pearDB.call('deleteGroup:sync', id),
  putEvent:    (gid, ev)    => window.__pearDB.call('putEvent:sync', gid, ev),
  deleteEvent: (gid, id, d, who, whoId, rid, evTitle) => window.__pearDB.call('deleteEvent:sync', gid, id, d, who, whoId, rid, evTitle),
  putGroup:    (g)          => window.__pearDB.call('putGroup:sync', g),
  memberLeft:  (groupId, memberId) => window.__pearDB.call('memberLeft:sync', groupId, memberId),
  purgeMember: (groupId, memberId) => window.__pearDB.call('purgeMember:sync', groupId, memberId),
  // Read-only storage reports (#163). The write side of mobile's storage
  // section - reclaimStorage, rebuildLocalDb, auditStorage and the purges - is
  // deliberately NOT here: mobile hides those behind `{false && ...}` because a
  // device left missing blocks the shared history still references cannot heal
  // itself (#154), and a rebuild is unrecoverable when it goes wrong. Porting
  // them would give desktop a button mobile withholds. Re-add both together
  // once a device can repair a block gap on its own.
  storageBreakdown: () => window.__pearDB.call('storageBreakdown'),
  analyzeStorage: (opts) => window.__pearDB.call('analyzeStorage', opts),
  nativeShare: (title, text) => window.__pearDB.call('nativeShare', title, text),
  exportIcs: (content) => window.__pearDB.call('exportIcs', content),
  takePhoto: () => window.__pearDB.call('takePhoto'),
  openURL: (url) => window.__pearDB.call('openURL', url),
  // #163. The engine wipes and re-inits, then emits appDataReset, which the
  // Electron main process answers by clearing session storage and relaunching.
  resetAppData: (opts) => window.__pearDB.call('resetAppData', opts),
}

window.__pearBuildReinviteLink = function(group, publicKey) { return buildReinviteLink(group, publicKey) }

// Avatar hash resolver with in-memory LRU cache. Bare's apply hook
// dedupes inline avatar data: URLs into avatar-hash refs (members carry
// `avatarHash` instead of `avatar`), so member rows from peers need a
// hash → data-URL round-trip to render. Mirrors mobile's main.jsx shim.
const AVATAR_CACHE_MAX = 256
const _avatarCache = new Map()
const _avatarInflight = new Map()
window.__pearResolveAvatar = function (hash) {
  if (!hash) return Promise.resolve(null)
  if (_avatarCache.has(hash)) {
    const v = _avatarCache.get(hash)
    _avatarCache.delete(hash); _avatarCache.set(hash, v)
    return Promise.resolve(v)
  }
  if (_avatarInflight.has(hash)) return _avatarInflight.get(hash)
  const p = window.__pearDB.call('getAvatar', hash).then(data => {
    _avatarInflight.delete(hash)
    if (data == null) return null
    _avatarCache.set(hash, data)
    if (_avatarCache.size > AVATAR_CACHE_MAX) {
      const firstKey = _avatarCache.keys().next().value
      _avatarCache.delete(firstKey)
    }
    return data
  }).catch(() => { _avatarInflight.delete(hash); return null })
  _avatarInflight.set(hash, p)
  return p
}

// Deep link — invites and device links surface as a CustomEvent the App can
// pick up; it asks before anything happens.
// pearcal://day and pearcal://event links open a day or an event instead
// (proposals/2026-10-26-pearcal-pearoffice-links.md in the suite root).
// Buffered for a cold launch from a link, until <App> has its listener.
const __pearLinkBuffer = []
window.__pearDrainLinks = function() {
  return __pearLinkBuffer.splice(0)
}
window.__pearHandleInvite = function(url) {
  if (!url) return
  if (isPearcalLink(url)) {
    __pearLinkBuffer.push(url)
    window.dispatchEvent(new CustomEvent('pear:openLink'))
    return
  }
  // Kept for a cold launch from an invite link, until <App> has its listener.
  window.__pearPendingJoin = url
  window.dispatchEvent(new CustomEvent('pear:pendingJoin', { detail: url }))
}

addPressKeys()
const root = createRoot(document.getElementById('root'))
root.render(<App db={db} notifs={notifs} sync={sync} />)
