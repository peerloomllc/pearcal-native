const Hypercore     = require('hypercore')
const Hyperbee      = require('hyperbee')
const Hyperswarm    = require('hyperswarm')
const Autobase      = require('autobase')
const Corestore     = require('corestore')
const BlindPeering  = require('blind-peering')
const Wakeup        = require('protomux-wakeup')
const sodium        = require('sodium-native')
const b4a           = require('b4a')
const IdentityKey   = require('keet-identity-key')
const bip39         = require('bip39-mnemonic')
const { computeTodayCache } = require('./widget-cache.js')
const { canonicalize, signMessage, verifySignature } = require('./lib/sign.js')
const { rekeyGroup: _rekeyGroupLib } = require('./lib/rekey.js')
const {
  groupDeletedKey, isGroupScopedDelete, shouldBlockMirror, remainingGroupsAfterUnshare,
  shouldClearScopedTombstone, eventIdFromKey,
} = require('./lib/eventTombstone.js')
const { planEventWrite, personalAppendValue } = require('./lib/eventMove.js')
const calendarsLib = require('./lib/calendars.js')
const webCalLib = require('./lib/webCalendars.js')
const { mergeSyncDelta } = require('./lib/syncDelta.js')
const { shouldCopyEvent, datedAhead, wasDeletedWhileAway, personalRowType, publishedKey, shouldCopyPersonal, wasDeletedOnSibling } = require('./lib/viewCatchUp.js')
const { SEEDER_PAIR_SCAN_TIMEOUT_MS } = require('./lib/seederPairTiming.js')
const {
  resolveGroupEncryptionKey, resolveGroupEncryptedFlag, classifyKeylessGroup, resolvedPeerCount,
  needsEncryptedLatchBackfill, isEncryptedButKeyless,
  isGroupRecordKey, groupIdFromRecordKey,
} = require('./lib/groupRecord.js')
const { summariseSeederCoverage, seederCoverageLabel } = require('./lib/blindPeerListing.js')
const { raceAppend, withTimeout, APPEND_TIMEOUT_MS } = require('./lib/appendTimeout.js')
const { shouldSwallowFault, parseConflictLog } = require('./lib/conflictSeatbelt.js')
const { guardOwnLog } = require('./lib/ownLog.js')
const { wakeKnownWritersOnly } = require('./lib/knownWriters.js')
const { readSavedEntries } = require('./lib/savedEntries.js')
const { badEntry, isWriterKey } = require('./lib/badEntry.js')
const {
  rowType, isLocked, fitsCalendar, ownsMemberId, personOf, hasProof, mayActAs, takeEvent, takeGroup,
  mayManage, changeOwner, rowDigest, sameRow, groupLooksDifferent, fullGroup,
} = require('./lib/whoWrote.js')
const { isMemberRemovedInView, isUnfinishedJoin, canClaimOwnership, shouldHonorGroupDeleted } = require('./lib/ownerGuard.js')
const { buildSeedInvite, buildSeedBundle } = require('./lib/seedInvite.js')
const { buildInviteLink, buildReinviteLink } = require('./lib/inviteLink.js')
const {
  SEED_ENROLL_PROTOCOL, SEED_ENROLL_ID,
  buildSeedEnrollBatch, parseSeedEnrollAck, autoFollowEligible,
  buildSeedLeave, parseSeedLeaveAck,
} = require('./lib/seedEnroll.js')
const {
  seederRecordKey, parseSeederRecordKey, buildSeederRecord, acceptSeederRecord,
  buildSeederRevocation, resolveSeederDisplayName,
} = require('./lib/seederRecord.js')
const { parseSeederPairLink } = require('./lib/seederPairLink.js')
const plsClient = require('./peerloom-seeder/client.js')
const { DROP_GRACE_MS: PLS_DROP_GRACE_MS } = require('./peerloom-seeder/protocol.js')
const plsRecord = require('./lib/peerloomSeeder.js')
const { seederPairTopic } = require('./lib/seederPairTopic.js')
const { setupSeederPairChannel } = require('./lib/seederPair.js')
const { createStoreFlusher } = require('./lib/storeFlush.js')
const { RELAY_PUBLIC_KEY, RELAY_PUBLIC_KEY_Z, relayThroughFor, relayingDht, lastDirectFailure, relayDialCount, resetRelayStats } = require('./lib/relay.js')
const { shouldBounceSwarm } = require('./lib/swarmBounce.js')
const { createLookAgain, baseHasPeer } = require('./lib/lookAgain.js')
const { createGroupTopics } = require('./lib/groupTopics.js')
const { pendingLeaveTopicHex, rejoinPendingLeaves } = require('./lib/pendingLeaveTopic.js')
const { resetPlan } = require('./lib/resetPlan.js')
const { classifySyncHealth, shouldStampSync } = require('./lib/syncHealth.js')
const { classifyCalendarHealth } = require('./lib/calendarHealth.js')
const { classifyRollout, REQUIRED_VERSION } = require('./lib/rolloutGate.js')
const { putRow, memberMergeRecord, withViewMembers, withViewLook, outgoingLook, needsSelfRepair } = require('./lib/groupMemberMerge.js')
const {
  MOVE_LINKED_DEVICES, CAN_MOVE, MOVE_PREFIX,
  sealFor, openSealed, pickMove, canMove, applyToPersonalView, shouldCarry,
} = require('./lib/personalMove.js')
const { LEFT_PREFIX, hasLeft, isNewJoin, leaveTime, joinTime } = require('./lib/leaveRecord.js')
const { startLogRing, readLogTail } = require('./lib/logRing.js')
const { personalAddress, personalNamespace, joinedNamespace, joinedMeta, reusedOwnCore, holdsGrant } = require('./lib/personalNamespace.js')
const { buildPersonalWriterRequest, checkPersonalWriterRequest } = require('./lib/personalWriterRequest.js')
const { HEX64, pairCommit, pairMac, verifyPairMac, pairNumber, signPair, verifyPair, cleanDeviceName } = require('./lib/pairHandshake.js')
const { createSharedCalendars } = require('./lib/sharedCalendars.js')
const { signedLeave, leaveSigner } = require('./lib/leaveNotice.js')
const { decideIndexerChange } = require('./lib/indexerPolicy.js')
const { buildLiveSeen, mergeLiveSeen, isRelayedLive, SHARE_INTERVAL_MS } = require('./lib/liveness.js')
const { createKeyringSync } = require('./lib/keyringSync.js')
const { entryFromGroup } = require('./lib/keyring.js')
const { createRestoring } = require('./lib/restoring.js')
const { createPersonalBackup, fetchPersonal } = require('./lib/personalBackup.js')
const { encryptBackupText, decryptBackupText } = require('./lib/backupCrypto.js')
const {
  decideEventConsolidation,
  decideTombstoneConsolidation,
  decideReminderConsolidation,
  decideNoteConsolidation,
  decideNoteDeletionConsolidation,
  decideLwwRowConsolidation,
} = require('./lib/personalConsolidation.js')
const { TOMBSTONE_MS: PERSONAL_TOMBSTONE_MS } = require('./lib/personalKeyring.js')
const { groupCoverage, summarise: summariseCoverage } = require('./lib/seederCoverage.js')
const {
  webCalendarAlerts, defaultReminders, computeReminderFireTime,
  alertLimit, webAlertLimit, planAlerts,
  computeStartFireTime,
  buildReminderBody,
  buildStartBody,
} = require('./lib/reminders.js')
const {
  markerKey: migrationMarkerKey,
  buildMarker: buildMigrationMarker,
  verifyMarker: verifyMigrationMarker,
  readMarker: readMigrationMarker,
} = require('./lib/migration.js')

// Hyperswarm can swap a working connection for a dead one; see src/lib/hyperswarmDupPatch.js.
require('./lib/hyperswarmDupPatch.js').applyDupFix(Hyperswarm)

// Mobile shells inject `BareKit.IPC` (a duplex over the worklet bridge).
// Pear's bare worker exposes the same shape via `Pear.worker.pipe()`. Pick once
// at module load — both paths use the JSON-newline envelope identically.
const _isDesktopPear = typeof BareKit === 'undefined' && typeof Pear !== 'undefined'
const ipc = _isDesktopPear ? Pear.worker.pipe() : BareKit.IPC
const send = (msg) => ipc.write(Buffer.from(JSON.stringify(msg) + '\n'))

// Per-groupId debounce so clustered apply()/mirror emits (one peer reconnect
// can linearise dozens of blocks) collapse into a single UI refetch instead
// of paying serialize → IPC bridge → deserialize → re-render per block.
// A delta ({ changedEvents, removedIds, groupChanged, rsvpsChanged, fullReload })
// may be supplied so the UI patches local state instead of re-running listEvents().
// Omitting the second arg defaults to { fullReload: true } — lets unmigrated sites
// keep working while the delta path is being rolled out.
const SYNC_EMIT_DEBOUNCE_MS = 50
const _syncEmitTimers = new Map()
const _syncEmitPending = new Map()
function emitSync (groupId, delta) {
  const key = groupId == null ? '__global__' : groupId
  const incoming = delta ?? { fullReload: true }
  _syncEmitPending.set(key, mergeSyncDelta(_syncEmitPending.get(key), incoming))
  const existing = _syncEmitTimers.get(key)
  if (existing) clearTimeout(existing)
  _syncEmitTimers.set(key, setTimeout(() => {
    _syncEmitTimers.delete(key)
    const merged = _syncEmitPending.get(key)
    _syncEmitPending.delete(key)
    send({ type: 'event', event: 'sync', data: { groupId, delta: merged } })
  }, SYNC_EMIT_DEBOUNCE_MS))
}

let db      = null   // main Hyperbee (local profile/events/groups)
let store   = null   // Corestore for Autobase
let swarm   = null   // Hyperswarm
let dataDir = null

const bases = new Map()   // groupId → Autobase
// Groups whose Autobase view contains a verified groupMigration: marker.
// Apply-level gate: once a group is migrated, further put/del/addWriter nodes
// against its OLD base become local no-ops so late writers can't create ghost
// state. Populated on joinGroup (from view) and on marker apply (live).
const migratedGroups = new Set()

// Personal (multi-device) Autobase — TODO #11 Phase 3. One per user, shared
// across a user's devices. Stays null for single-device users who never enable
// multi-device (most installs today). Created/opened by ensurePersonalBase()
// when personalMeta:bootstrap is set in local DB.
let personalBase = null
let _openingPersonalBase = null
let oldPersonalBase = null // the store this device moved off, see checkMove
// Platform string ('ios' | 'android' | …) supplied by the RN shell on init.
// Used to seed deviceMeta:{writerKey}.platform for the linked-devices list.
let _platform = null
let _deviceName = '' // what the shell calls this device, shown on the other one while linking
let _logRing = null   // phone log file (TODO #152), started once in _doInit
let buf = ''
// TODO #130 — the off-LAN blind-relay privacy toggle, held in memory because the
// swarm's relayThrough fn is called on EVERY outbound connect and cannot await a
// DB read. Loaded from 'deviceSetting:useRelay' at init and updated by setUseRelay,
// so a change applies to the next dial with no reconnect. Default on: the relay is
// the reliability backstop and a phone-to-phone app needs it most.
let _useRelay = true
// How many times our policy actually offered the relay for a dial (i.e. a direct
// punch had already failed, or this NAT can never punch). Local, process-lifetime
// only — hyperdht's own stats.relaying counters are bumped on the ACCEPTING side,
// so on the dialling device they stay 0 and tell you nothing.
let _relayOffers = 0
let _dbReady = false
let _dbReadyResolve = null
// `let`, not `const`: resetAppData tears the DB down and rebuilds it, and every
// dispatch gates on this promise. Re-arming it makes calls that land mid-reset
// WAIT for the fresh DB instead of hitting `db === null` and throwing.
let _dbReadyPromise = new Promise(r => { _dbReadyResolve = r })
function armDbReadyGate () {
  _dbReady = false
  _dbReadyPromise = new Promise(r => { _dbReadyResolve = r })
}

// ── Reliability helpers (proposal 2026-07-11-reliability-helpers) ─────────────
// safeAppend bounds every append so a wedged/forked base can't freeze the serial
// IPC dispatcher; the conflict seatbelt keeps a fork from crash-looping the
// worklet; the own-log guard saves every write to disk and fetches this device's
// own missing entries before the next one; the store flusher bounds the RocksDB
// WAL. Logic lives in src/lib/{appendTimeout,conflictSeatbelt,ownLog,storeFlush}.js.
let _lastConflictAt = 0                 // ts of the most recent hypercore 'conflict'; gates the seatbelt
let _faultHandlersInstalled = false
const _degradedBases = new WeakSet()    // bases whose append timed out or forked -> skip further appends

const STORE_FLUSH_INTERVAL_MS = 5 * 60 * 1000
let _storeFlushTimer = null
const flushStore = createStoreFlusher({ getStore: () => store, warn: console.warn })

// Below APPEND_TIMEOUT_MS, so a write that waits for missing entries fails
// instead of marking the base as broken.
const OWN_LOG_WAIT_MS = 5000
function newGuardedBase (...args) {
  const base = wakeKnownWritersOnly(guardOwnLog(new Autobase(...args), { waitMs: OWN_LOG_WAIT_MS }))
  readSavedEntries(base).catch((e) => { if (!base.closing) console.warn('[saved] check:', e?.message) })
  return base
}

// The local database has a store of its own. Save it just as soon as the groups'
// store, or a crash leaves an event that others have but this device never shows.
const flushLocalDb = createStoreFlusher({ getStore: () => db?.core?.core, warn: console.warn })
function saveLocalDbOnWrite (core) {
  let timer = null
  core.on('append', () => {
    if (timer) return
    timer = setTimeout(() => { timer = null; flushLocalDb('local-write').catch(() => {}) }, 200)
  })
}

// Interval flush so a busy device's first-ever flush is never the giant 64 MB
// one whose cold-start replay trips Android's ANR watchdog. Unref'd.
function startStoreFlushCadence () {
  if (_storeFlushTimer) return
  _storeFlushTimer = setInterval(() => { flushStore('interval').catch(() => {}) }, STORE_FLUSH_INTERVAL_MS)
  if (_storeFlushTimer && _storeFlushTimer.unref) _storeFlushTimer.unref()
}

// Drop-in for `await base.append(op)`. Bounds the append (raceAppend) so it can
// never wedge the dispatcher: on timeout it flags the base and skips further
// appends to it, returning false. A normal rejection returns false too. Returns
// true iff the row appended. Callers that ignored append's (void) return are
// unaffected on the happy path and simply no longer hang on a corrupt base.
// Autobase closes a writer it has caught up with and relies on peers announcing
// when that writer has something new. Every base shares this instance and every
// swarm connection is added to it, or an event from a device that had been
// quiet waits for the next reconnect (TODO #211).
const _wakeup = new Wakeup()

async function safeAppend (base, op, label) {
  if (!base) return false
  if (_degradedBases.has(base)) return false
  const groupId = _groupIdOf.get(base)
  if (groupId) op = await signed(groupId, base, op)
  const { ok, timedOut } = await raceAppend(base.append(op), APPEND_TIMEOUT_MS)
  if (ok && op?.who) _introduced.add(groupId)
  if (timedOut) {
    _degradedBases.add(base)
    console.warn('[bare] append timed out (' + (label || '') + '); base flagged, skipping further appends')
  }
  return ok
}

// Post-conflict seatbelt. A hypercore fork tears down sessions and leaks a
// 'Closed' rejection through the replicator; with no handler Bare aborts the
// whole worklet (the 17x crash loop). Swallow ONLY a conflict's fallout inside
// the grace window; fail fast on everything else so real bugs keep their stack.
function onWorkletFault (err, kind) {
  if (shouldSwallowFault(err, _lastConflictAt, Date.now())) {
    console.warn('[bare] swallowed post-conflict ' + kind + ': ' + ((err && err.message) || err))
    return
  }
  console.error('[bare] fatal ' + kind + ': ' + ((err && err.stack) || (err && err.message) || err))
  if (typeof Bare !== 'undefined' && Bare.exit) { try { Bare.exit(1); return } catch (e) {} }
  throw err
}

// Attach 'conflict' listeners to a base's writer + view Hypercore sessions so a
// fork stamps _lastConflictAt (arming the seatbelt) and flags the base. Safe to
// call repeatedly; fully defensive so a fork can't break the mount.
function attachConflictListeners (base) {
  if (!base) return
  for (const core of [base.local, base.view]) {
    try {
      if (core && typeof core.on === 'function') {
        core.on('conflict', () => { _lastConflictAt = Date.now(); _degradedBases.add(base) })
      }
    } catch (e) { /* never let listener wiring break a mount */ }
  }
}

// Install the global seatbelt once. Bare.on catches the leaked rejection;
// overriding console.log taps hypercore's '[hypercore] conflict detected in ...'
// line so a REMOTE member's fork (which per-core listeners never see) also arms
// the seatbelt. Guarded for the desktop Pear runtime where Bare is absent.
function installFaultHandlers () {
  if (_faultHandlersInstalled) return
  _faultHandlersInstalled = true
  if (typeof Bare !== 'undefined' && Bare.on) {
    Bare.on('uncaughtException', (err) => onWorkletFault(err, 'uncaughtException'))
    Bare.on('unhandledRejection', (err) => onWorkletFault(err, 'unhandledRejection'))
  }
  const _origConsoleLog = console.log.bind(console)
  console.log = function (...consoleArgs) {
    try { if (parseConflictLog(consoleArgs[0])) _lastConflictAt = Date.now() } catch (e) { /* logging must never throw */ }
    return _origConsoleLog(...consoleArgs)
  }
}

// ── Blind peering ────────────────────────────────────────────────────────────
// Blind peer key is now user-configurable via Settings → Seed Peer.
// Stored in local Hyperbee under 'blindPeerKey'.
let blind = null                     // BlindPeering instance

// ── Identity (seed-word-derived) ─────────────────────────────────────────────
// Cached IdentityKey instance for the life of the worklet. Derived from the
// device mnemonic via SLIP-48; identityPublicKey survives wipes.
let _identity = null                 // IdentityKey instance

// ── IPC ──────────────────────────────────────────────────────────────────────

// Bare→RN request/response: Bare sends {type:'nativeRequest', nativeId, method, args},
// RN replies with {type:'nativeResponse', nativeId, result|error}.
let _nativeNextId = 1
const _nativePending = new Map()
function nativeRequest (method, args = []) {
  return new Promise((resolve, reject) => {
    const nativeId = _nativeNextId++
    _nativePending.set(nativeId, { resolve, reject })
    send({ type: 'nativeRequest', nativeId, method, args })
  })
}

ipc.on('data', chunk => {
  buf += chunk.toString()
  const lines = buf.split('\n')
  buf = lines.pop()
  for (const line of lines) {
    if (!line.trim()) continue
    try {
      const msg = JSON.parse(line)
      if (msg.type === 'nativeResponse') {
        const pending = _nativePending.get(msg.nativeId)
        if (pending) {
          _nativePending.delete(msg.nativeId)
          if (msg.error) pending.reject(new Error(msg.error))
          else pending.resolve(msg.result)
        }
        continue
      }
      if (msg.method === 'init') init(msg.dataDir, { platform: msg.platform, deviceName: msg.deviceName })
      else dispatch(msg.method, msg.args ?? [], msg.id)
    } catch(e) { console.error('IPC parse error:', e.message) }
  }
})

async function dispatch (method, args, id) {
  try {
    if (!_dbReady) await _dbReadyPromise
    const result = await handle(method, args)
    send({ type: 'response', id, result })
  } catch(e) {
    console.error('dispatch error:', method, e.message)
    send({ type: 'response', id, error: e.message })
  }
}

async function handle (method, args) {
  switch (method) {
    case 'ping':             return 'pong'
    case 'getProfile':       return getProfile()
    case 'updateProfile':    return updateProfile(args[0])
    case 'listEvents':       return listEvents(args[0])
    case 'putEvent':         return putEvent(args[0])
    case 'deleteEvent':      return deleteEvent(args[0], args[1])
    case 'deleteEventSeries': return deleteEventSeries(args[0])
    case 'localDeleteEvent': return localDeleteEvent(args[0], args[1])
    case 'addHolidays':      return addHolidays(args[0])
    case 'getGroup':         return getGroup(args[0])
    case 'listGroups':       return listGroups()
    case 'putGroup':         return putGroup(args[0])
    // The person's own leave or delete (App.jsx deleteGroup): turn off their
    // seeder rows first, while the base is open.
    case 'deleteGroup':      return plsLeaveRows(args[0]).catch(() => 0).then(() => deleteGroup(args[0]))
    case 'removeBrokenGroup': return removeBrokenGroup(args[0])
    case 'getGroupHealth':    return getGroupHealth(args[0])
    case 'rebuildLocalGroup': return rebuildLocalGroup(args[0])
    case 'resetBrokenGroup':  return resetBrokenGroup(args[0])
    case 'keylessGroupStatus':      return keylessGroupStatus(args[0])
    case 'repairKeylessGroup':      return repairKeylessGroupFromInvite(args[0], args[1])
    case 'isBlockedFromGroup': return db.get('blockedFromGroup:' + args[0]).then(n => !!n).catch(() => false)
    case 'clearBlockedFromGroup': return clearBlockedFromGroup(args[0])
    case 'buildInvite':      return buildInviteFor(args[0], { reinvite: false })
    case 'buildReinvite':    return buildInviteFor(args[0], { reinvite: true })
    case 'reinviteMember':   return reinviteMember(args[0], args[1])
    case 'debugGroup':       return debugGroup(args[0])
    // Diagnostic: ask Autobase to ack now, for a signer that has stopped acking.
    case 'debugGroupAck':    return bases.get(args[0])?.ack().then(() => true)
    case 'listMembers':      return listMembers(args[0])
    case 'putMember':        return putMember(args[0], args[1])
    case 'removeMember':     return removeMember(args[0], args[1])
    case 'joinGroup':        return joinGroup(args[0])
    case 'createGroup':      return createGroup(args[0], args[1])
    case 'leaveGroup':       return leaveGroup(args[0])
    case 'qrScan': send({ type: 'event', event: 'qrScan', data: {} }); break
    case 'takePhoto': send({ type: 'event', event: 'takePhoto', data: {} }); break
    case 'haptic': ipc.emit('haptic', args[0]); break
    case 'openURL': ipc.emit('openURL', args[0]); break
    case 'canOpenLightning': ipc.emit('canOpenLightning'); return null
    case 'openLightning': ipc.emit('openLightning', args[0]); break
    case 'nativeShare':      return send({ type: 'event', event: 'nativeShare', data: { title: args[0], text: args[1] } })
    case 'putEvent:sync':    return syncPutEvent(args[0], args[1])
    case 'deleteEvent:sync': return syncDeleteEvent(args[0], args[1], args[2], args[3], args[4], args[5], args[6], args[7])
    case 'putGroup:sync':    return syncPutGroup(args[0])
    case 'deleteGroup:sync':  return syncDeleteGroup(args[0])
    case 'memberLeft:sync':   return syncMemberLeft(args[0], args[1])
    case 'purgeMember:sync':      return syncPurgeMember(args[0], args[1])
    case 'reinviteMember:sync':   return syncReinviteMember(args[0], args[1])
    case 'resyncGroup':        return resyncGroup(args[0])
    case 'resyncAll':          return resyncAll()
    case 'sync':               return bgSync()
    case 'foregroundSync':     return foregroundSync(args[0])
    case 'getReminders':     return getReminders(args[0])
    case 'putReminders':     return putReminders(args[0], args[1])
    case 'computeUpcomingReminders': return computeUpcomingReminders(args[0], args[1])
    case 'refreshReminders': return refreshReminders(args[0])
    case 'getRemindersUntil': return getRemindersUntil()
    case 'getRsvp':          return getRsvp(args[0], args[1])
    case 'listRsvps':        return listRsvps(args[0])
    case 'listMyRsvps':      return listMyRsvps()
    case 'putRsvp':          return putRsvp(args[0], args[1], args[2], args[3])
    case 'getPrivateNote':   return getPrivateNote(args[0])
    case 'putPrivateNote':   return putPrivateNote(args[0], args[1])
    case 'listPersonalCalendars': return listPersonalCalendars()
    case 'putPersonalCalendar':   return putPersonalCalendar(args[0])
    case 'deletePersonalCalendar': return deletePersonalCalendar(args[0])
    case 'getCalendarVisibility': return getCalendarVisibility()
    case 'setCalendarVisibility': return setCalendarVisibility(args[0])
    case 'listSubscriptions':     return listSubscriptions()
    case 'putSubscription':       return putSubscription(args[0])
    case 'deleteSubscription':    return deleteSubscription(args[0])
    case 'getSubscriptionFeeds':  return getSubscriptionFeeds()
    case 'putSubscriptionFeed':   return putSubscriptionFeed(args[0], args[1])
    case 'encryptBackup':         return encryptBackupText(args[0], args[1])
    case 'decryptBackup':         return decryptBackupText(args[0], args[1])
    case 'refreshWidgetCache': return refreshWidgetCache()
    case 'scheduleMorningDigest': return scheduleMorningDigest()
    // Notifications handled on RN side
    case 'scheduleForEvent': return null
    case 'cancelForEvent':   return null
    case 'restoreAll':       return null
    case 'setMemberNickname': return setMemberNickname(args[0], args[1])
    case 'getRelayStatus':   return getRelayStatus()
    case 'getLogTail':       return dataDir ? readLogTail(typeof Bare !== 'undefined' ? require('bare-fs') : require('fs'), dataDir + '/logs') : ''
    case 'setUseRelay':      return setUseRelay(args[0])
    case 'getBlindPeerKey':  return getBlindPeerKey()
    case 'setBlindPeerKey':  return setBlindPeerKey(args[0])
    case 'removeBlindPeerKey': return removeBlindPeerKey()
    case 'mintSeedBundle':   return mintSeedBundle()
    case 'mintSeedInvite':   return mintSeedInvite(args[0])
    case 'seederPairScan':   return seederPairScan(args[0])
    case 'cancelSeederPairScan': return cancelSeederPairScan()
    case 'listBlindPeers':   return listBlindPeers()
    case 'removeBlindPeer':  return removeBlindPeer(args[0])
    case 'renameBlindPeer':  return renameBlindPeer(args[0], args[1])
    case 'setSeederAutoFollow': return setSeederAutoFollow(args[0], args[1])
    case 'listPeerloomSeeders': return listPeerloomSeeders()
    case 'keyringStatus':    return keyringStatus()
    case 'restoreFromPhrase': return restoreFromPhrase(args[0])
    case 'restoreStatus':    return restoreStatus()
    case 'recoverCopy':      return recoverCopy(args[0])
    case 'keyringCheck':     return keyringCheck()
    // Diagnostic: back the calendar list up now, even if nothing changed.
    case 'keyringBackupNow': return _keyringSync ? _keyringSync.run({ force: true }) : { written: false }
    case 'personalBackupNow': return _personalBackup ? _personalBackup.run({ force: true }) : { written: false }
    case 'pairPeerloomSeeder': return pairPeerloomSeeder(args[0])
    case 'setPeerloomSeederGroup': return setPeerloomSeederGroup(args[0], args[1], args[2])
    case 'forgetPeerloomSeeder': return forgetPeerloomSeeder(args[0])
    case 'listLinkedDevices': return listLinkedDevices()
    case 'setDeviceNickname': return setDeviceNickname(args[0])
    case 'removeDeviceFromList': return removeDeviceFromList(args[0])
    case 'rekeyGroup':       return rekeyGroup(args[0])
    case 'commitRekey':      return commitRekey(args[0])
    case 'purgeMigratedGroup':    return purgeMigratedGroup(args[0], args[1] ?? {})
    case 'purgeAllMigratedGroups': return purgeAllMigratedGroups(args[0] ?? {})
    case 'auditStorage':     return auditStorage(args[0] ?? {})
    case 'purgeOrphanDataRanges': return purgeOrphanDataRanges(args[0] ?? {})
    case 'reclaimStorage': return reclaimStorage()
    case 'storageBreakdown': return storageBreakdown()
    case 'getAvatar':        return getAvatar(args[0])
    case 'listAvatarHashes': return listAvatarHashes()
    case 'analyzeStorage': return analyzeStorage(args[0])
    case 'rebuildLocalDb': return rebuildLocalDb()
    // The seed phrase is never revealed or backed up - it is an internal
    // identity seed, not a user-facing recovery feature (removed 2026-07-27).
    // restoreMnemonic stays: it is the only re-entry path for an identity and
    // TODO #86's owner recovery is built on it.
    case 'restoreMnemonic':  return restoreMnemonic(args[0])
    case 'listPendingRejoins': return listPendingRejoins()
    case 'approveRejoin':    return approveRejoin(args[0], args[1])
    case 'denyRejoin':       return denyRejoin(args[0], args[1])
    case 'listPendingApprovals': return listPendingApprovals()
    case 'transferOwnership': return transferOwnership(args[0], args[1])
    case 'claimOwnership':   return claimOwnership(args[0])
    case 'enablePersonalSync':   return enablePersonalSync()
    case 'startLinkingOver':     return startLinkingOver()
    case 'getPersonalSyncStatus': return getPersonalSyncStatus()
    case 'startPairing':      return startPairing()
    case 'cancelPairing':     return cancelPairing()
    case 'answerPairing':     return answerPairing(args[0], args[1] === true)
    case 'consumePairLink':   return consumePairLink(args[0])
    case 'getPairingStatus':  return getPairingStatus()
    case 'resetAppData':   return resetAppData(args[0] ?? {})
    case 'shutdown':       return stopAfterInit()
    default: throw new Error('Unknown method: ' + method)
  }
}

// ── DB helpers ────────────────────────────────────────────────────────────────

const NS = {
  profile: 'profile',
  events:  'events:',
  groups:  'groups:',
  groupMembers: 'groupMembers:',
  members: 'members:',
  rsvp:    'rsvp:',
  privateNotes: 'privateNotes:',
  avatars: 'avatars:',
  deleted: 'deleted:',
}

// Strip occurrence + version suffixes to derive the series-root id from any
// occurrence id. For one-off events and the series root itself this is a
// no-op. Reminders are stored under the series-root key so all occurrences
// share one reminders record — see TODO #82 Phase 1.
//
// Suffix shapes:
//   `{rid}`             one-off / series root        -> `{rid}`
//   `{rid}_r{N}`        original-cadence occurrence  -> `{rid}`
//   `{rid}_v{V}`        regen series root (TODO #80) -> `{rid}`
//   `{rid}_v{V}_r{N}`   regen-cadence occurrence     -> `{rid}`
function reminderKeyId (eventId) {
  if (typeof eventId !== 'string') return eventId
  return eventId.replace(/(_v\d+)?(_r\d+)?$/, '')
}

// Tombstones (`deleted:{eventId}`) guard against sync-replay resurrection and
// duplicate delete notifications. After this window the originating delete op
// will have linearized on every peer's Autobase, so the guard is no longer
// load-bearing and the record is safe to drop.
const TOMBSTONE_TTL_MS = 180 * 24 * 60 * 60 * 1000

// Ownership-transfer: a non-owner can claim ownership only after the current
// owner has gone this long without authoring an Autobase write. Drop to a
// small number (e.g. 30e3) for manual E2E testing of the claim path.
const CLAIM_OWNERSHIP_INACTIVITY_MS = 30 * 24 * 60 * 60 * 1000

// Upper bound on how many `promoteOwner` entries we retain on the group
// record. Cap is defensive: a compromised or malicious client could otherwise
// ping-pong promotions and grow every peer's group blob without limit. Oldest
// entries are pruned first; UI shows most-recent-first anyway.
const PROMOTION_LOG_MAX = 20

async function getAvatar (hash) {
  if (!hash) return null
  const node = await db.get(NS.avatars + hash).catch(() => null)
  return node?.value?.data ?? null
}

async function listAvatarHashes () {
  const hashes = []
  for await (const { key } of db.createReadStream({ gt: NS.avatars, lt: NS.avatars + '\xff' })) {
    hashes.push(key.slice(NS.avatars.length))
  }
  return hashes
}

// Hash an avatar data URI deterministically. Returns null for anything that
// isn't a data: URI (initials fallback, empty, etc.). Uses blake2b-128 (16
// bytes, 32-char hex) — collision probability is negligible at this scale.
function hashAvatar (data) {
  if (typeof data !== 'string' || !data.startsWith('data:')) return null
  const out = b4a.alloc(16)
  sodium.crypto_generichash(out, b4a.from(data))
  return b4a.toString(out, 'hex')
}

// Store an avatar data URI in the local avatars: keyspace (put-if-absent)
// and return its hash, or null if `data` is not a data: URI.
async function storeAvatarLocal (data) {
  const hash = hashAvatar(data)
  if (!hash) return null
  const existing = await db.get(NS.avatars + hash).catch(() => null)
  if (!existing) {
    const mimeMatch = /^data:([^;]+);/.exec(data)
    await db.put(NS.avatars + hash, {
      data,
      mime: mimeMatch ? mimeMatch[1] : 'image/jpeg',
      bytes: data.length,
      updatedAt: Date.now(),
    })
  }
  return hash
}

// Rewrite a list of members so inline avatars become avatarHash refs. Returns
// { members, newHashes } — newHashes contains hashes NOT yet in the given
// dedup set (caller can use to decide what avatar ops to append to Autobase).
async function splitMembersInline (members, seenHashes) {
  if (!Array.isArray(members) || members.length === 0) return { members, newHashes: [] }
  const out = []
  const newHashes = []
  for (const m of members) {
    if (!m) continue
    const inline = m.avatar
    if (typeof inline === 'string' && inline.startsWith('data:')) {
      const hash = await storeAvatarLocal(inline)
      if (hash) {
        if (seenHashes && !seenHashes.has(hash)) {
          seenHashes.add(hash)
          newHashes.push({ hash, data: inline })
        }
        // Keep avatar field omitted (hash-only on the wire)
        const { avatar, ...rest } = m
        out.push({ ...rest, avatarHash: hash })
        continue
      }
    }
    out.push(m)
  }
  return { members: out, newHashes }
}

// Append a group op to the Autobase, splitting any inline avatars in
// members[] into separate avatar ops first so each unique avatar is written
// at most once across the group's history. `baseView` lets us check whether
// a hash is already present in the Autobase view to avoid re-appending.
async function appendGroupWithAvatarSplit (base, groupValue) {
  const seen = new Set()
  // Pre-seed with hashes already in this Autobase view so we don't re-append.
  try {
    const view = base.view
    for await (const { key } of view.createReadStream({
      gt: NS.avatars, lt: NS.avatars + '\xff',
    })) {
      seen.add(key.slice(NS.avatars.length))
    }
  } catch (e) { /* view may not be ready on first append */ }
  const { members, newHashes } = await splitMembersInline(groupValue.members, seen)
  for (const { hash, data } of newHashes) {
    const mimeMatch = /^data:([^;]+);/.exec(data)
    await safeAppend(base, {
      op: 'put',
      type: 'avatar',
      key: NS.avatars + hash,
      value: {
        data,
        mime: mimeMatch ? mimeMatch[1] : 'image/jpeg',
        bytes: data.length,
        updatedAt: Date.now(),
      },
    })
  }
  // Strip the local-only block-encryption key — it must never be written into
  // the (encrypted) view. Members receive it via the invite; the local group
  // record + personal-base fan-out carry it across restarts, and mirrorToLocal
  // preserves it when this view record replays back into the local mirror.
  //
  // TODO #147 - `encrypted` is stripped for the same reason and was not. The
  // latch is documented in src/lib/groupRecord.js as "Non-secret, and
  // deliberately LOCAL-only, never appended to a view", with a good argument:
  // the view of an encrypted group is itself encrypted, so the one device that
  // needs to read the flag is the one device that cannot. Only the code did not
  // do it - `encrypted` rode along in `...rest` on every append. No live
  // consequence was found (a keyless device cannot decrypt a keyed group's view
  // to receive it, and a legitimately unencrypted group has no keyed peer to
  // originate one), so classifyKeylessGroup's `certain` verdict was sound - but
  // sound by accident rather than by the stated invariant, and that verdict is
  // load-bearing: it is what tells a device it is the broken one.
  const { encryptionKey: _ek, encrypted: _enc, ...rest } = groupValue
  const value = { ...rest, members, updatedAt: groupValue.updatedAt || Date.now() }
  await safeAppend(base, { op: 'put', type: 'group', key: NS.groups + groupValue.id, value })
}

async function getPrivateNote (eventId) {
  const node = await db.get(NS.privateNotes + eventId).catch(() => null)
  return node?.value?.text ?? ''
}

// ── Personal calendars (TODO #189) ──────────────────────────────────────────
// Rows at personalCalendar:{id}, synced to linked devices through the personal
// base (type 'personalCalendar', LWW by updatedAt). Deletes are soft
// (`deleted: true`) so a stale put cannot resurrect a calendar. See
// src/lib/calendars.js and proposals/2026-11-04-personal-calendars.md.
async function readPersonalCalendarRows () {
  const rows = []
  const p = calendarsLib.CALENDAR_KEY_PREFIX
  for await (const { value } of db.createReadStream({ gt: p, lt: p + '\xff' })) {
    if (value?.id) rows.push(value)
  }
  return rows
}

async function listPersonalCalendars () {
  return calendarsLib.listCalendars(await readPersonalCalendarRows())
}

async function writePersonalCalendar (input) {
  const key = calendarsLib.calendarKey(input.id)
  const prev = (await db.get(key).catch(() => null))?.value ?? null
  const rec = calendarsLib.makeCalendarRecord(input, prev)
  await db.put(key, rec)
  // The marker means "this version is in the personal base". With no writable
  // base yet the append is a no-op, so leave it unset for consolidation.
  if (await personalBaseAppendCalendar(rec).catch(() => false)) {
    await db.put('cons:cal:' + rec.id, { updatedAt: rec.updatedAt }).catch(() => {})
  }
  pokePersonal()
  scheduleWidgetCacheRefresh()
  return rec
}

async function putPersonalCalendar (input) {
  if (!input || typeof input !== 'object') throw new Error('putPersonalCalendar: object required')
  const id = input.id || calendarsLib.newCalendarId()
  const { deleted, ...rest } = input
  return writePersonalCalendar({ ...rest, id })
}

// Only the row. Moving or deleting the calendar's events is the caller's job,
// through putEvent / deleteEvent, so those changes sync the usual way.
async function deletePersonalCalendar (id) {
  return writePersonalCalendar({ id, deleted: true })
}

async function getCalendarVisibility () {
  const v = (await db.get(calendarsLib.VISIBILITY_KEY).catch(() => null))?.value
  return calendarsLib.normalizeVisibility(v)
}

// Per device. Never appended to the personal base.
async function setCalendarVisibility (v) {
  const value = calendarsLib.normalizeVisibility(v)
  await db.put(calendarsLib.VISIBILITY_KEY, value)
  scheduleWidgetCacheRefresh()
  return value
}

async function personalBaseAppendCalendar (rec) {
  if (!personalBase?.writable) return false
  try { return await safeAppend(personalBase, { op: 'put', type: 'personalCalendar', key: calendarsLib.calendarKey(rec.id), value: rec }, 'personal:calendar') }
  catch (e) { console.warn('[personal] append calendar failed:', e.message); return false }
}

// ── Web calendar subscriptions (TODO #189 phase 2) ──────────────────────────
// The subscription list syncs like personal calendars (type 'subscription').
// The downloaded feed (subFeed:{id}) is per device and never leaves it. See
// src/lib/webCalendars.js.
async function readSubscriptionRows () {
  const rows = []
  const p = webCalLib.SUBSCRIPTION_KEY_PREFIX
  for await (const { value } of db.createReadStream({ gt: p, lt: p + '\xff' })) {
    if (value?.id) rows.push(value)
  }
  return rows
}

async function listSubscriptions () {
  return webCalLib.listSubscriptions(await readSubscriptionRows())
}

async function writeSubscription (input) {
  const key = webCalLib.subscriptionKey(input.id)
  const prev = (await db.get(key).catch(() => null))?.value ?? null
  const rec = webCalLib.makeSubscriptionRecord(input, prev)
  await db.put(key, rec)
  if (rec.deleted) await dropFeed(rec.id)
  if (await personalBaseAppendSubscription(rec).catch(() => false)) {
    await db.put('cons:sub:' + rec.id, { updatedAt: rec.updatedAt }).catch(() => {})
  }
  pokePersonal()
  scheduleWidgetCacheRefresh()
  return rec
}

async function putSubscription (input) {
  if (!input || typeof input !== 'object') throw new Error('putSubscription: object required')
  const id = input.id || webCalLib.newSubscriptionId()
  const { deleted, ...rest } = input
  return writeSubscription({ ...rest, id })
}

async function deleteSubscription (id) {
  return writeSubscription({ id, deleted: true })
}

async function dropFeed (id) {
  await db.del(webCalLib.feedKey(id)).catch(() => {})
  await db.del(webCalLib.feedCheckedKey(id)).catch(() => {})
}

async function getSubscriptionFeeds () {
  const out = {}
  const p = webCalLib.FEED_KEY_PREFIX
  for await (const { key, value } of db.createReadStream({ gt: p, lt: p + '\xff' })) {
    const id = key.slice(p.length)
    out[id] = webCalLib.withLastCheck(value, (await db.get(webCalLib.feedCheckedKey(id)).catch(() => null))?.value)
  }
  return out
}

// Written by the UI after the shell downloads a feed (or fails to). Local only.
// The text goes to disk only when it changed: the storage keeps every version, so
// saving the same calendar twice a day would make it grow (TODO #290). Otherwise
// just the time goes into a small row of its own.
async function putSubscriptionFeed (id, feed) {
  if (!id || typeof id !== 'string') throw new Error('putSubscriptionFeed: id required')
  const sub = (await db.get(webCalLib.subscriptionKey(id)).catch(() => null))?.value
  if (!sub || sub.deleted) return null
  const value = {
    url: String(feed?.url ?? sub.url),
    attemptedAt: Number(feed?.attemptedAt ?? Date.now()),
  }
  const checkedKey = webCalLib.feedCheckedKey(id)
  const checked = (await db.get(checkedKey).catch(() => null))?.value
  const prev = webCalLib.withLastCheck((await db.get(webCalLib.feedKey(id)).catch(() => null))?.value, checked)
  const kept = prev?.text && prev.url === value.url ? prev : null
  if (typeof feed?.text === 'string') {
    if (feed.text.length > webCalLib.MAX_FEED_BYTES) throw new Error('feed too large')
    value.fetchedAt = value.attemptedAt
  } else {
    // A failed refresh keeps the last good copy so the events stay visible.
    if (kept) value.fetchedAt = kept.fetchedAt
    value.error = String(feed?.error ?? 'Download failed')
  }
  if (kept && (value.error || webCalLib.sameFeedText(kept.text, feed.text))) {
    await db.put(checkedKey, value)
  } else {
    await db.put(webCalLib.feedKey(id), value.error ? value : { ...value, text: feed.text })
    if (checked) await db.del(checkedKey)
  }
  scheduleWidgetCacheRefresh()
  return value
}

// The web calendars' events for the widget and the alerts, read from the
// downloaded feeds. A feed is only read again when it, its color, the day or the
// time zone changed.
const _feedEventsCache = new Map() // subscription id -> { key, events }
let _uiTimeZone // the last zone the UI passed to computeUpcomingReminders
async function listWebEvents ({ withReminders = false } = {}) {
  const subs = (await listSubscriptions()).filter(s => !withReminders || s.reminders)
  if (!subs.length) return []
  const { feedEvents } = await import('./ui-shared/lib/feedEvents.js')
  const feeds = await getSubscriptionFeeds()
  const today = new Date()
  const out = []
  for (const sub of subs) {
    const feed = feeds[sub.id]
    if (!feed?.text) continue
    const key = [feed.fetchedAt, sub.color, today.toDateString(), _uiTimeZone].join('|')
    if (_feedEventsCache.get(sub.id)?.key !== key) _feedEventsCache.set(sub.id, { key, events: feedEvents(sub, feed.text, today, _uiTimeZone) })
    out.push(..._feedEventsCache.get(sub.id).events)
  }
  return out
}

async function personalBaseAppendSubscription (rec) {
  if (!personalBase?.writable) return false
  try { return await safeAppend(personalBase, { op: 'put', type: 'subscription', key: webCalLib.subscriptionKey(rec.id), value: rec }, 'personal:subscription') }
  catch (e) { console.warn('[personal] append subscription failed:', e.message); return false }
}

async function putPrivateNote (eventId, text) {
  pokePersonal()
  if (!text) {
    const prev = await db.get(NS.privateNotes + eventId).catch(() => null)
    await db.del(NS.privateNotes + eventId).catch(() => {})
    // Empty text = delete. The helper turns null into a del op.
    const appended = await personalBaseAppendNote(eventId, null).catch(() => false)
    if (appended) {
      // Clear the consolidation marker: the del is in our own core now, so the
      // orphaned-marker sweep needn't re-push it.
      await db.del('cons:note:' + eventId).catch(() => {})
    } else if (prev?.value) {
      // Append was a no-op (for example a newly linked secondary not writable
      // yet). Keep a marker with no live note so consolidation pushes the del
      // once the base becomes writable.
      await db.put('cons:note:' + eventId, { updatedAt: prev.value.updatedAt ?? 0 }).catch(() => {})
    }
  } else {
    const value = { text, updatedAt: Date.now() }
    await db.put(NS.privateNotes + eventId, value)
    const appended = await personalBaseAppendNote(eventId, value).catch(() => false)
    // Consolidation marker (backup-integrity): only set when the append
    // actually landed in our core, otherwise consolidation must publish it
    // later once writable (TODO #191).
    if (appended) {
      await db.put('cons:note:' + eventId, { updatedAt: value.updatedAt }).catch(() => {})
    }
  }
}

async function getProfile () {
  const node = await db.get(NS.profile)
  return node?.value ?? null
}

async function updateProfile (updates) {
  const current = await getProfile()
  const updatedAt = Date.now()
  const next = { ...current, ...updates, updatedAt }
  await db.put(NS.profile, next)
  if ('digestEnabled' in updates || 'digestHour' in updates || 'digestMinute' in updates) {
    scheduleMorningDigest().catch(e => console.warn('morning digest reschedule:', e.message))
  }
  // Identity-scoped fields (name/avatar) sync across paired devices via
  // personal base. No-op when personal base is closed or not writable.
  if ('name' in updates || 'avatar' in updates) {
    personalBaseAppendIdentityProfile({
      name: next.name,
      avatar: next.avatar,
      updatedAt,
    }).catch(() => {})
  }
}

// Ensure a device mnemonic exists in RN secure storage. Generates one on first
// boot, otherwise returns the existing one. 16 bytes entropy → 12 BIP39 words;
// 128 bits is already beyond any practical brute-force threshold for an
// Ed25519-derived identity.
async function ensureMnemonic () {
  const has = await nativeRequest('hasMnemonic')
  if (!has) {
    const fresh = bip39.generateMnemonic({ entropy: bip39.generateEntropy(16) })
    await nativeRequest('setMnemonic', [fresh])
    console.log('[identity] generated fresh mnemonic (' + fresh.split(' ').length + ' words)')
    return fresh
  }
  const existing = await nativeRequest('getMnemonic')
  console.log('[identity] loaded existing mnemonic (' + (existing?.split(' ').length ?? 0) + ' words)')
  return existing
}

// Derive the device IdentityKey from the persisted mnemonic and cache it in
// memory. Idempotent — safe to call multiple times.
async function ensureIdentity () {
  if (_identity) return _identity
  const mnemonic = await ensureMnemonic()
  _identity = await IdentityKey.from({ mnemonic })
  console.log('[identity] derived identityPublicKey:',
    b4a.toString(_identity.identityPublicKey, 'hex').slice(0, 16) + '…')
  return _identity
}

// Validate a user-typed 12-word phrase, persist it to native storage, and
// re-derive the in-memory identity. Called by the onboarding "I already use
// PearCal → Enter recovery phrase" path.
//
// Also rewrites the local profile's id + identityPublicKey to the
// mnemonic-derived values so the restored user can be recognised by groups
// they originally owned (group.ownerId is the mnemonic-derived id).
// Safe in onboarding because no groups exist yet under the fresh profile.
async function restoreMnemonic (mnemonic) {
  if (typeof mnemonic !== 'string') throw new Error('restoreMnemonic: not a string')
  const normalised = mnemonic.trim().replace(/\s+/g, ' ').toLowerCase()
  if (!bip39.validateMnemonic(normalised)) {
    throw new Error('restoreMnemonic: invalid BIP39 phrase')
  }
  const restored = await IdentityKey.from({ mnemonic: normalised })
  await refuseOtherIdentity(restored.identityPublicKey)
  await nativeRequest('setMnemonic', [normalised])
  _identity = null
  _writerProofs.clear()
  await ensureIdentity()

  // Propagate the restored identity into the profile record. Without this the
  // local profile.id stays tied to whatever fresh random mnemonic ensureIdentity
  // minted at first boot — so every owner-recovery check that compares
  // profile.id against group.ownerId silently fails.
  const idHex  = b4a.toString(_identity.identityPublicKey, 'hex')
  const newId  = deriveProfileIdFromIdentity(_identity.identityPublicKey)
  const existing = await db.get(NS.profile).catch(() => null)
  if (existing?.value) {
    await db.put(NS.profile, {
      ...existing.value,
      id: newId,
      identityPublicKey: idHex,
      updatedAt: Date.now(),
    })
  }

  return { identityPublicKey: idHex }
}

// Taking over another identity rewrites profile.id, which would orphan every
// member, invitee and RSVP entry of the calendars already here. Call this before
// anything is saved: the old phrase cannot be brought back.
async function refuseOtherIdentity (identityPublicKey) {
  const profile = (await db.get(NS.profile).catch(() => null))?.value
  if (!profile || profile.id === deriveProfileIdFromIdentity(identityPublicKey)) return
  for await (const _ of db.createReadStream({ gt: NS.groups, lt: NS.groups + 'ÿ', limit: 1 })) {
    throw new Error('this device already has calendars under a different id')
  }
}

// Deterministic profile.id derived from identityPublicKey so the same seed
// phrase yields the same id across reinstalls. 16-byte blake2b → 32 hex chars,
// matching the width of the legacy hex(ed25519 pub) format.
function deriveProfileIdFromIdentity (identityPublicKey) {
  const out = b4a.alloc(16)
  sodium.crypto_generichash(out, identityPublicKey)
  return b4a.toString(out, 'hex')
}

// Per-groupId cache of the proof binding this device's Autobase writer key
// (base.local.key) to the mnemonic-derived identity. Persisted under
// 'writerProof:{groupId}' so epoch stays stable across restarts; invalidated
// automatically if the writerKey or identityPublicKey stored alongside no
// longer match the current ones. Receivers recover identityPublicKey via
// IdentityKey.verify(proof, writerKey).
const _writerProofs = new Map()

async function getOrCreateWriterProof (groupId, writerKey) {
  const cached = _writerProofs.get(groupId)
  if (cached) return cached
  if (!_identity) return null

  const currentIdentityHex = b4a.toString(_identity.identityPublicKey, 'hex')
  const persisted = await db.get('writerProof:' + groupId).catch(() => null)
  if (
    persisted?.value?.proofHex &&
    persisted.value.writerKey === writerKey &&
    persisted.value.identityPublicKey === currentIdentityHex
  ) {
    const buf = b4a.from(persisted.value.proofHex, 'hex')
    _writerProofs.set(groupId, buf)
    await saveOwnAuthor(groupId, writerKey)
    return buf
  }

  const proof = await IdentityKey.bootstrap(
    { identity: _identity.identityKeyPair },
    b4a.from(writerKey, 'hex')
  )
  _writerProofs.set(groupId, proof)
  await db.put('writerProof:' + groupId, {
    proofHex: b4a.toString(proof, 'hex'),
    writerKey,
    identityPublicKey: currentIdentityHex,
    createdAt: Date.now(),
  }).catch(e => console.warn('[identity] writerProof persist failed:', e.message))
  console.log('[identity] minted writerProof for', groupId, '(' + writerKey.slice(0, 12) + '…)')
  await saveOwnAuthor(groupId, writerKey)
  return proof
}

async function saveOwnAuthor (groupId, writerKey) {
  const old = oldIdProof(await getProfile())
  await saveAuthor(groupId, writerKey, { ids: [myIdentityHex()], sure: true, ...(old && { old: old.id }) })
}

// Multi-device self-authorship check (TODO #11 Phase 4). Returns true iff the
// given `nodeWriterKey` belongs to any device of MY identity — meaning the
// op authored by that writer is a self-initiated action, not a remote peer's.
// Callers suppress their own notifications when this returns true.
//
// Uses the `writerIdentity:{groupId}:{writerKey}` index populated by every
// verified writer-announce, so a paired-sibling device's writerKey resolves
// to the shared identity within a few seconds of first connection.
async function isSelfAuthoredOp (groupId, nodeWriterKey) {
  if (!_identity || !nodeWriterKey) return false
  const myIdentityHex = b4a.toString(_identity.identityPublicKey, 'hex')
  const wi = await db.get('writerIdentity:' + groupId + ':' + nodeWriterKey).catch(() => null)
  return wi?.value?.identityPublicKey === myIdentityHex
}

// Rollout gate for the indexer-model change (TODO #159, proposal
// 2026-08-07-non-indexer-writers). Bumped when a peer gains the ability to READ
// an explicit `indexer` field on an addWriter op — which this release does.
//
// Why a version at all. apply() runs independently on every peer, so if one
// peer reads that field and another ignores it they build different system
// state from the same op. Measured in test/harness/indexer-rollout.js case C:
// the old peer counts three indexers and needs any two, the new peer counts two
// and needs both. Two quorums on one calendar, and no way back.
//
// The alternative was to ship the reader, wait "a while", and hope everyone had
// updated. That is a guess about other people's phones. This makes it a check:
// a peer records what version each member announces, and a later release will
// refuse to WRITE the field for a group until every member has been seen at
// this version or higher. A member who never updates leaves their calendar on
// today's behaviour — degraded, but never split.
//
// Single source: what we ANNOUNCE and what the gate REQUIRES are the same
// number by construction. Two constants that must agree is a drift waiting to
// happen, and drifting them apart would either open the gate early or wedge it
// shut forever.
const PROTOCOL_VERSION = REQUIRED_VERSION

// Build a writer-announce payload Buffer. If identity is available, attaches
// identityPublicKey + proof so the receiver can bind this writerKey to the
// identity (and recognise wipe+rejoin of an existing member in Phase 2).
// Falls back to the legacy shape when identity hasn't derived yet — receivers
// tolerate missing fields in Phase 1.
async function buildWriterAnnounce (groupId, writerKey, memberId) {
  const payload = { groupId, writerKey, memberId: memberId ?? null, v: PROTOCOL_VERSION }
  // Record OUR OWN version alongside the peers we hear from. A device only ever
  // learns versions from announces it RECEIVES, and it never receives its own —
  // so without this every device sat waiting on itself and the gate could never
  // open. Caught by reading the live gate on the TCL and the emulator, where
  // each was listed as waiting on its own member; the classifier was right and
  // the caller was simply never told about the local device. Written here rather
  // than at init because this is the one place that already knows the group, the
  // writerKey and the memberId together, and it re-runs on every announce so it
  // self-heals for groups joined before this shipped.
  if (groupId && writerKey && memberId) {
    await db.put('deviceVersion:' + groupId + ':' + writerKey, {
      v: PROTOCOL_VERSION, memberId, ts: Date.now()
    }).catch(() => {})
  }
  try {
    const prof = await getProfile().catch(() => null)
    if (prof?.name) payload.name = prof.name
  } catch (e) {}
  try {
    const proof = await getOrCreateWriterProof(groupId, writerKey)
    if (proof && _identity) {
      payload.identityPublicKey = b4a.toString(_identity.identityPublicKey, 'hex')
      payload.proof = b4a.toString(proof, 'hex')
      const old = oldIdProof(await getProfile())
      if (old) payload.old = old
    }
  } catch (e) {
    console.warn('[identity] buildWriterAnnounce: proof unavailable for', groupId, e.message)
  }
  return Buffer.from(JSON.stringify(payload))
}

// ── Off-LAN blind relay (TODO #130) ──────────────────────────────────────────

// Load the persisted privacy toggle into memory. Device-local and never mirrored
// to any Autobase: whether THIS phone is willing to use the relay is a property of
// this phone's network and this user's preference, not of any group.
async function loadUseRelaySetting () {
  try {
    const node = await db.get('deviceSetting:useRelay').catch(() => null)
    // Absent means never set, which is the default-on case.
    _useRelay = node?.value?.on !== false
  } catch {
    _useRelay = true
  }
  console.log('[relay] backstop', _useRelay ? 'enabled' : 'disabled',
    RELAY_PUBLIC_KEY ? '(relay configured)' : '(no relay configured)')
  return _useRelay
}

// Flip the toggle. Persisted AND applied in memory, so the next dial honours it
// without a reconnect — the swarm's relayThrough fn reads _useRelay live.
async function setUseRelay (on) {
  _useRelay = on !== false
  await db.put('deviceSetting:useRelay', { on: _useRelay, updatedAt: Date.now() }).catch(() => {})
  console.log('[relay] backstop', _useRelay ? 'enabled' : 'disabled', 'by user')
  return { useRelay: _useRelay }
}

// What the UI shows under the toggle. `offers` is our own count of dials where the
// policy escalated; `relaying` is hyperdht's, which only moves on the ACCEPTING
// side of a relayed connection — so a phone that relays outbound sees offers climb
// while relaying stays 0, and both are worth showing.
function getRelayStatus () {
  const relaying = swarm?.dht?.stats?.relaying ?? null
  return {
    useRelay: _useRelay,
    configured: !!RELAY_PUBLIC_KEY,
    relayKey: RELAY_PUBLIC_KEY_Z,
    offers: _relayOffers,
    relaying: relaying ? { ...relaying } : null,
    // Dials this device sent through the relay, and the newest direct dial that
    // failed ({ code, at } or null). See src/lib/relay.js.
    relayDials: relayDialCount(),
    lastDirectFailure: lastDirectFailure()
  }
}

// ── Blind peer key management ────────────────────────────────────────────────

async function getBlindPeerKey () {
  const node = await db.get('blindPeerKey')
  return node?.value?.key ?? null
}

async function setBlindPeerKey (key) {
  if (!key || typeof key !== 'string' || key.length !== 52) {
    throw new Error('Invalid seed peer key: must be a 52-character z32 string')
  }
  await db.put('blindPeerKey', { key, updatedAt: Date.now() })
  await initBlindPeering(key)
  return true
}

async function removeBlindPeerKey () {
  await db.del('blindPeerKey')
  if (blind) {
    blind.close?.()
    blind = null
    console.log('Blind peering disabled')
  }
  return true
}

// ── Blind-seeder admission (member side) ─────────────────────────────────────
// Mint /seed invites so the user can admit an always-on blind seeder to their
// groups (proposal 2026-07-15-pearcal-seeder-port, Phase 4/5). The invite
// carries the groupKey (swarm topic + Autobase bootstrap) but NEVER the block
// encryption key — a seeder admitted this way replicates ciphertext it can't
// read. `seedInvite.js` is the single shared build/parse definition; the seed
// worklet parses what we build here.

// The provenance field on a /seed invite must be a hex key (parseSeedInvite
// requires ≥16 hex chars). Prefer publicKey, then identityPublicKey.
function _seedInviterId (profile) {
  const cand = profile?.publicKey || profile?.identityPublicKey
  return (typeof cand === 'string' && /^[0-9a-f]{16,}$/i.test(cand)) ? cand : null
}

// All-groups seed bundle: one admit enrolls the seeder in every group the user
// is in. Returns per-group flags so the UI can show what's covered and which
// groups are encrypted (blind) vs legacy (seeder would hold plaintext).
async function mintSeedBundle () {
  const profile = await getProfile()
  const inviterId = _seedInviterId(profile)
  if (!inviterId) throw new Error('mintSeedBundle: no hex identity key on profile')
  const groups = (await listGroups()).filter(g => g && g.id && g.groupKey)
  return {
    ok: true,
    bundle: buildSeedBundle(groups, inviterId),
    count: groups.length,
    groups: groups.map(g => ({ id: g.id, name: g.name, encrypted: !!g.encryptionKey })),
  }
}

// Single-group /seed invite (for admitting a seeder to just one group).
async function mintSeedInvite (groupId) {
  const profile = await getProfile()
  const inviterId = _seedInviterId(profile)
  if (!inviterId) throw new Error('mintSeedInvite: no hex identity key on profile')
  const group = await getGroup(groupId)
  if (!group || !group.groupKey) throw new Error('mintSeedInvite: group not found or missing key')
  return { ok: true, invite: buildSeedInvite(group, inviterId), name: group.name, encrypted: !!group.encryptionKey }
}

// ── Live seeder auto-follow (#116 facet #3) ──────────────────────────────────
// An admitted seeder only holds the groups it was given at admit time (the
// one-shot QR/paste bundle). When we later create a group, we push its /seed
// invite over the live pearcal/seed-enroll channel so the seeder mounts it over
// the already-open connection. GATED on autoFollow: pushing a group's groupKey
// lets the recipient replicate that group's ciphertext, so we only push to
// seeders the user explicitly trusts (QR-paired → autoFollow set at pair time;
// paste-admitted → the user opted in via the Blind Peer list toggle). A peer
// that merely sent a seeder-hello (recorded for visibility) is NOT auto-pushed:
// it could be a co-member spoofing the hello to harvest other groups' keys.
async function _isAutoFollowSeeder (pubkeyHex) {
  if (!pubkeyHex) return false
  const row = await db.get('seederFollow:' + pubkeyHex).catch(() => null)
  return autoFollowEligible(row?.value)
}

function _sendSeedInvites (msg, invites) {
  if (!msg || !invites || !invites.length) return
  try { msg.send(buildSeedEnrollBatch(invites)) } catch (e) {}
}

// Group-wide revocation (seeder-record Phase 2). The set of groupIds for which
// THIS seeder has a `revoked` group-shared record locally mirrored — used to (a)
// exclude a just-revoked group from the auto-follow re-push (else it would
// resurrect it) and (b) drive the leave-signal replay on channel open.
async function _revokedGroupIdsForSeeder (pubkeyHex) {
  const revoked = new Set()
  if (!pubkeyHex) return revoked
  try {
    for await (const { value } of db.createReadStream({ gt: 'groupSeeder:', lt: 'groupSeeder:\xff' })) {
      if (value?.pubkey === pubkeyHex && value.revoked === true && value.groupId) revoked.add(value.groupId)
    }
  } catch (e) { /* best-effort */ }
  return revoked
}

// Durable group-DELETION tombstones (`deletedGroup:{id}`). Unlike revocation there
// is no group-shared record to drive a replay — the whole group is wiped — so a
// delete issued while a seeder was offline (or over a dropped connection) would
// never reach it, stranding the group on the seeder forever. This local tombstone
// (written by the deleting owner in syncDeleteGroup) makes the leave durable: on
// the NEXT seed-enroll connect to any seeder we replay a leave for every deleted
// group. Idempotent (the seeder no-ops if it isn't seeding the group) and
// self-healing. Bounded by a TTL so tombstones can't accumulate unboundedly;
// stale ones are pruned lazily on read.
const DELETED_GROUP_TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000 // 90 days
async function _deletedGroupIds () {
  const ids = new Set()
  const now = Date.now()
  const stale = []
  try {
    for await (const { key, value } of db.createReadStream({ gt: 'deletedGroup:', lt: 'deletedGroup:\xff' })) {
      const id = typeof key === 'string' ? key.slice('deletedGroup:'.length) : null
      if (!id) continue
      if (value?.deletedAt && (now - value.deletedAt) > DELETED_GROUP_TOMBSTONE_TTL_MS) { stale.push(key); continue }
      ids.add(id)
    }
  } catch (e) { /* best-effort */ }
  for (const k of stale) await db.del(k).catch(() => {})
  return ids
}

// Tell a connected seeder to leave groups it was revoked from. Immediate when
// the channel is open; otherwise a no-op here — the durable path is the replay
// on the next channel open (_replaySeederLeaves), driven by the replicated
// tombstone.
function _sendSeedLeave (pubkeyHex, groupIds) {
  const list = [...groupIds].filter(Boolean)
  if (!list.length) return
  const msg = seedEnrollChannels.get(pubkeyHex)
  if (!msg) return
  try { msg.send(buildSeedLeave(list)) } catch (e) {}
}

// On a fresh seed-enroll channel, push a leave for every group this seeder is
// currently revoked from. Any trusted member enforces — this is what makes the
// seeder eventually leave even if the revoker is offline.
// Deleted calendars only go to a seeder that has them.
async function _replaySeederLeaves (pubkeyHex, mux) {
  const revoked = await _revokedGroupIdsForSeeder(pubkeyHex)
  const trusted = await _isAutoFollowSeeder(pubkeyHex)
  const deleted = [...await _deletedGroupIds()].filter(id => trusted || sharedCalendars.has(mux, id))
  const all = new Set([...revoked, ...deleted])
  if (all.size) _sendSeedLeave(pubkeyHex, all)
}

// Owner deleted a group → tell trusted (auto-follow) seeders connected right now
// to drop it too. A group delete is broadcast to every member (they delete+leave),
// so the blind seeder should stop holding it rather than seed a dead group forever.
// Best-effort over the trusted seed-enroll channel: the group record is being
// wiped, so unlike revocation there's NO durable tombstone to replay — a seeder
// offline at delete time (or reached only via a member not connected now) keeps
// the group until re-checked. See TODO (seeder-leave-on-delete durability).
async function _tellSeedersGroupDeleted (groupId) {
  if (!groupId || seedEnrollChannels.size === 0) return
  for (const [pubkeyHex] of seedEnrollChannels) {
    try { if (await _isAutoFollowSeeder(pubkeyHex)) _sendSeedLeave(pubkeyHex, [groupId]) } catch (e) { /* best-effort */ }
  }
}

// Push every group the user is in to a specific connected seeder (on channel
// open, or when the user just enabled auto-follow). Idempotent on the seeder
// (already-enrolled groups short-circuit).
async function pushAllGroupsToSeeder (pubkeyHex) {
  const msg = seedEnrollChannels.get(pubkeyHex)
  if (!msg) return
  if (!(await _isAutoFollowSeeder(pubkeyHex))) return
  try {
    const profile = await getProfile()
    const inviterId = _seedInviterId(profile)
    if (!inviterId) return
    // Never re-enroll a group this seeder was revoked from (else the re-push
    // resurrects what removeBlindPeer just tombstoned).
    const revoked = await _revokedGroupIdsForSeeder(pubkeyHex)
    const groups = (await listGroups()).filter(g => g && g.id && g.groupKey && !revoked.has(g.id))
    _sendSeedInvites(msg, groups.map(g => buildSeedInvite(g, inviterId)))
  } catch (e) { /* best-effort */ }
}

// Push one newly-created/joined group to every connected auto-follow seeder.
async function pushGroupToAutoFollowSeeders (groupId) {
  if (seedEnrollChannels.size === 0) return
  let invite = null
  for (const [pubkeyHex, msg] of seedEnrollChannels) {
    if (!(await _isAutoFollowSeeder(pubkeyHex))) continue
    // Don't push a group this seeder was revoked from (rare — a revoked+re-created
    // group id collision — but keeps the invariant that revoked never re-enrolls).
    const revoked = await _revokedGroupIdsForSeeder(pubkeyHex)
    if (revoked.has(groupId)) continue
    if (invite === null) {
      try { invite = (await mintSeedInvite(groupId)).invite } catch (e) { return }
    }
    _sendSeedInvites(msg, [invite])
  }
}

// Group-shared seeder record (proposal 2026-07-17): write `seeder:{pubkey}` into
// each group's Autobase view (that this device can write) so the seeder shows in
// EVERY member's Blind Peer list, not just this admitter's. Gated on the seeder
// being explicitly trusted (an autoFollow row) — the same gate as the enroll push,
// so a spoofed hello can't broadcast a bogus seeder to the group. Idempotent + LWW.
// Pass a single groupId to target one group (e.g. a freshly created one).
async function writeGroupSeederRecord (pubkeyHex, oneGroupId = null) {
  if (typeof pubkeyHex !== 'string' || !pubkeyHex) return
  const row = await db.get('seederFollow:' + pubkeyHex).catch(() => null)
  // The group-shared record carries the seeder's OWN advertised name (self-name),
  // not this member's local override — renames are per-device. Fall back to the
  // legacy single `nickname` field for rows written before the split.
  const nickname = row?.value?.seederName ?? row?.value?.nickname ?? null
  const profile = await getProfile().catch(() => null)
  const addedBy = (profile?.identityPublicKey || profile?.publicKey || null)
  for (const [groupId, base] of bases) {
    if (oneGroupId && groupId !== oneGroupId) continue
    if (!base?.writable) continue
    try {
      const key = seederRecordKey(pubkeyHex)
      const existingNode = await base.view.get(key).catch(() => null)
      const value = buildSeederRecord({ pubkey: pubkeyHex, nickname, addedBy, existing: existingNode?.value, now: Date.now() })
      await safeAppend(base, { op: 'put', type: 'seeder', key, value })
      // Mirror immediately (not just via apply→mirrorToLocal) so a re-admit clears
      // a prior local `revoked` groupSeeder mirror synchronously — otherwise the
      // revoked-filter in pushAllGroupsToSeeder would skip re-enrolling this group.
      await db.put('groupSeeder:' + groupId + ':' + pubkeyHex, { ...value, groupId }).catch(() => {})
    } catch (e) { /* per-group best-effort */ }
  }
}

// Group-wide revocation (seeder-record Phase 2, proposal 2026-07-17): tombstone
// the `seeder:{pubkey}` record in every group it was recorded in. Writes a
// `revoked` record (LWW-newer) to each group base this device can write →
// replicates → every member drops it from listBlindPeers + stops pushing to it.
// Mirrors the tombstone locally immediately so this device's UI + the leave-
// signal replay react without waiting for the apply round-trip. Returns the set
// of groupIds revoked (for the immediate leave signal).
async function revokeGroupSeederRecord (pubkeyHex) {
  const revokedGroups = new Set()
  if (typeof pubkeyHex !== 'string' || !pubkeyHex) return revokedGroups
  const profile = await getProfile().catch(() => null)
  const revokedBy = (profile?.identityPublicKey || profile?.publicKey || null)
  const key = seederRecordKey(pubkeyHex)

  // Source the groups to revoke from the LOCAL `groupSeeder:*` mirror, NOT from
  // each base's Autobase view. The mirror is written synchronously when the
  // seeder is recorded (writeGroupSeederRecord + mirrorToLocal), but the view
  // applies asynchronously — so a quiet single-member group can be recorded in
  // the mirror while its view lookup still returns null. Reading the view here
  // would silently skip revoking that group: no leave is sent (the seeder keeps
  // seeding it) and its un-revoked mirror row makes the seeder reappear in
  // listBlindPeers. Map groupId → the freshest known record for the revoke base.
  const recorded = new Map()
  for await (const { value } of db.createReadStream({ gt: 'groupSeeder:', lt: 'groupSeeder:\xff' })) {
    if (value?.pubkey === pubkeyHex && value.groupId) recorded.set(value.groupId, value)
  }

  for (const [groupId, mirrorValue] of recorded) {
    if (mirrorValue?.revoked === true) { revokedGroups.add(groupId); continue }
    const base = bases.get(groupId)
    if (!base) {
      // The group no longer exists locally (deleted/forgotten): there's no base
      // to write a group-wide tombstone to, so just drop the orphaned local
      // mirror — otherwise it keeps surfacing the seeder in listBlindPeers even
      // after removal (a group deletion doesn't clean these up).
      await db.del('groupSeeder:' + groupId + ':' + pubkeyHex).catch(() => {})
      continue
    }
    if (!base.writable) continue // read-only member: can't revoke; leave the shared record visible
    try {
      // Prefer the view row's fields (freshest addedBy/addedAt) but fall back to
      // the mirror when the view hasn't applied the record yet — the whole point.
      const viewNode = await base.view.get(key).catch(() => null)
      const existing = viewNode?.value || mirrorValue
      const value = buildSeederRevocation({ pubkey: pubkeyHex, existing, revokedBy, now: Date.now() })
      await safeAppend(base, { op: 'put', type: 'seeder', key, value })
      await db.put('groupSeeder:' + groupId + ':' + pubkeyHex, { ...value, groupId }).catch(() => {})
      revokedGroups.add(groupId)
    } catch (e) { /* per-group best-effort */ }
  }
  return revokedGroups
}

// List the blind peers this identity knows: local follows (this device admitted /
// opted into) UNIONed with group-shared records (admitted by any member of a shared
// group), de-duped by pubkey. Group-only entries are marked `shared`.
async function listBlindPeers () {
  const byPubkey = new Map()
  // TODO #125 - which of THIS DEVICE'S current groups each seeder serves, counted
  // fresh on every read. The `groupCount` stored on a seederFollow row is written
  // once at pair time and never revisited, so rendering it was reporting a fossil:
  // the TCL showed "Seeding 2 groups" for a seeder serving one group it was not
  // in. Derived state cannot go stale, so derive it.
  const servedByPubkey = new Map()
  for await (const { value } of db.createReadStream({ gt: 'groupSeeder:', lt: 'groupSeeder:\xff' })) {
    if (!value?.pubkey || value.revoked === true || !value.groupId) continue
    if (!servedByPubkey.has(value.pubkey)) servedByPubkey.set(value.pubkey, new Set())
    servedByPubkey.get(value.pubkey).add(value.groupId)
  }
  const liveGroupIds = new Set(bases.keys())
  for await (const { value } of db.createReadStream({ gt: 'seederFollow:', lt: 'seederFollow:\xff' })) {
    if (!value?.pubkey) continue
    // `nickname` = this device's local rename override; `seederName` = the seeder's
    // own advertised name (from hello / QR ack). The list shows the override, else
    // the self-name (that's why clearing an override reveals the self-name), and
    // exposes both so the rename input can pre-fill the raw override + placeholder.
    const override = value.nickname ?? null
    const seederName = value.seederName ?? null
    const coverage = summariseSeederCoverage({
      servedGroupIds: servedByPubkey.get(value.pubkey) ?? [],
      liveGroupIds,
    })
    byPubkey.set(value.pubkey, {
      ...value,
      override,
      seederName,
      nickname: resolveSeederDisplayName({ override, seederName }),
      // Live coverage, plus the label so the two UIs cannot word it differently.
      // `groupCount` is left on the record for compatibility but must not be
      // displayed - it is the pair-time fossil this replaces.
      ...coverage,
      coverageLabel: seederCoverageLabel(coverage),
    })
  }
  for await (const { value } of db.createReadStream({ gt: 'groupSeeder:', lt: 'groupSeeder:\xff' })) {
    if (!value?.pubkey || value.revoked === true) continue
    // Skip records for groups that no longer exist locally (deleted/forgotten) —
    // otherwise a leftover mirror row surfaces a seeder for a group the user no
    // longer has (the "reappears seeding 0 groups" orphan).
    if (value.groupId && !bases.has(value.groupId)) continue
    const groupName = value.nickname ?? null // the seeder's self-name on the record
    const local = byPubkey.get(value.pubkey)
    if (local) {
      if (!local.seederName && groupName) local.seederName = groupName
      local.nickname = resolveSeederDisplayName({ override: local.override, seederName: local.seederName, groupName })
      local.shared = true
    } else {
      // Known only via a group-shared record. Its coverage comes from the same
      // live rows (TODO #125), so this path reports a real count too.
      const coverage = summariseSeederCoverage({
        servedGroupIds: servedByPubkey.get(value.pubkey) ?? [],
        liveGroupIds,
      })
      byPubkey.set(value.pubkey, {
        pubkey: value.pubkey,
        override: null,
        seederName: groupName,
        nickname: groupName,
        groupCount: null,
        autoFollow: false,
        shared: true,
        via: 'group-record',
        ...coverage,
        coverageLabel: seederCoverageLabel(coverage),
      })
    }
  }
  return [...byPubkey.values()]
}

// Nudge the WebView to reload the blind-peer list (#116 facet #2). Emitted
// whenever a seederFollow row is added/updated/removed so the count + nicknames
// refresh in place instead of only on the next section reopen.
function _emitBlindPeersChanged () {
  try { send({ type: 'event', event: 'blindPeersChanged', data: null }) } catch (e) {}
}

// Remove a blind peer — group-wide (seeder-record Phase 2). Drops the local
// follow AND tombstones the seeder's group-shared record in every group it was
// recorded in, so every member drops it and the seeder is told to leave (now if
// connected, else replayed on the next connect by any trusted member). This is
// availability/hygiene revocation, NOT cryptographic erasure — the seeder only
// ever held blind ciphertext it could never read; it stops receiving future
// updates. Re-admitting the same seeder un-revokes it (LWW-newer plain record).
async function removeBlindPeer (pubkey) {
  if (typeof pubkey !== 'string' || !pubkey) throw new Error('removeBlindPeer: pubkey required')
  await db.del('seederFollow:' + pubkey).catch(() => {})
  // Local removal tombstone: the seeder-hello handler upserts a seederFollow row
  // on every connection, so without this a hello arriving right after removal (the
  // connection is still live for a beat) would resurrect the just-removed seeder in
  // the list with auto-follow off. The tombstone tells the hello handler not to
  // re-add it; any explicit re-admit (QR pair / auto-follow opt-in) clears it.
  await db.put('seederRemoved:' + pubkey, { ts: Date.now() }).catch(() => {})
  const revokedGroups = await revokeGroupSeederRecord(pubkey)
  if (revokedGroups.size) _sendSeedLeave(pubkey, revokedGroups)
  _emitBlindPeersChanged()
  return { ok: true, pubkey, revoked: [...revokedGroups] }
}

// Rename a blind peer (member-side, LOCAL-ONLY). Sets a per-device `nickname`
// override on the local follow row; the seeder's own advertised name lives in a
// separate `seederName` field (from its hello / QR ack) and is never touched here,
// so a rename can't be clobbered by a trailing hello and clearing the override
// (blank) reveals the seeder's self-name again. Trimmed to 32 chars. Does NOT
// write the group-shared record — each member names the seeder for themselves.
// For a seeder known only via a group-shared record (no local follow yet), a
// local override row is created so the rename sticks on this device.
async function renameBlindPeer (pubkey, nickname) {
  if (typeof pubkey !== 'string' || !pubkey) throw new Error('renameBlindPeer: pubkey required')
  const trimmed = typeof nickname === 'string' ? nickname.trim().slice(0, 32) : ''
  const name = trimmed || null
  const existing = await db.get('seederFollow:' + pubkey).catch(() => null)
  if (existing?.value) {
    await db.put('seederFollow:' + pubkey, { ...existing.value, nickname: name }).catch(() => {})
  } else {
    // Known only via a group-shared record — seed a local override row, carrying
    // the seeder's self-name (recorded on the group record) as the fallback.
    let seederName = null
    for await (const { value } of db.createReadStream({ gt: 'groupSeeder:', lt: 'groupSeeder:\xff' })) {
      if (value?.pubkey === pubkey) { seederName = value.nickname ?? null; break }
    }
    await db.put('seederFollow:' + pubkey, {
      pubkey, nickname: name, seederName, groupCount: 0, since: Date.now(), via: 'group-record',
    }).catch(() => {})
  }
  _emitBlindPeersChanged()
  return { ok: true, pubkey, nickname: name }
}

// Toggle live auto-follow (#116 facet #3) for a blind peer. Enabling shares this
// peer the topic keys of your groups — present AND future — so it seeds groups
// you create later automatically; it still can't read event contents (it never
// gets the encryptionKey). Enabling a currently-connected seeder pushes every
// group immediately; otherwise it takes effect on the next connection.
async function setSeederAutoFollow (pubkey, enabled) {
  if (typeof pubkey !== 'string' || !pubkey) throw new Error('setSeederAutoFollow: pubkey required')
  const existing = await db.get('seederFollow:' + pubkey).catch(() => null)
  let base = existing?.value
  if (!base) {
    // No local follow yet — this seeder is known only via a group-shared record
    // (admitted by another member). Opting into auto-follow creates the local row
    // from that record so the user can push their own groups to it too.
    let shared = null
    for await (const { value } of db.createReadStream({ gt: 'groupSeeder:', lt: 'groupSeeder:\xff' })) {
      if (value?.pubkey === pubkey) { shared = value; break }
    }
    if (!shared) throw new Error('setSeederAutoFollow: unknown blind peer')
    // The group record carries the seeder's self-name → seed it as `seederName`,
    // leaving `nickname` (the local override) unset.
    base = { pubkey, nickname: null, seederName: shared.nickname ?? null, groupCount: 0, since: Date.now(), via: 'group-record' }
  }
  await db.put('seederFollow:' + pubkey, { ...base, autoFollow: !!enabled })
  _emitBlindPeersChanged()
  if (enabled) {
    // Opting back in is an explicit re-admit — clear any removal tombstone so the
    // hello handler lists it again (Phase 2).
    await db.del('seederRemoved:' + pubkey).catch(() => {})
    // Un-revoke FIRST (writes a newer plain record + clears the local revoked
    // mirror) so the subsequent push doesn't skip these groups as still-revoked.
    await writeGroupSeederRecord(pubkey).catch(() => {})
    await pushAllGroupsToSeeder(pubkey).catch(() => {})
  }
  return { ok: true, pubkey, autoFollow: !!enabled }
}

// ── Seeder QR pairing (member side) ──────────────────────────────────────────
// The seeder shows a QR = a one-time rendezvous topic + its pubkey; we scan it,
// join the rendezvous, and — ONLY on the connection whose authenticated remote
// pubkey equals the QR's seeder pubkey (the security anchor) — push our seed
// bundle over the one-time pearcal/seeder-pair/1 channel. Resolves when the
// seeder acks the enroll, or after a timeout. Also marks the seeder followed so
// future groups auto-enroll (the steady-state sync already carries them once the
// seeder holds the group topic).
let _pairScan = null // { rv, topic, seederKeyHex, timer, resolve, done }

function _finishPairScan (result) {
  if (!_pairScan) return
  const s = _pairScan; _pairScan = null
  try { clearTimeout(s.timer) } catch {}
  try { if (swarm) swarm.leave(s.topic) } catch {}
  try { s.resolve(result) } catch {}
}

// On a rendezvous connection, push the bundle ONLY if the authenticated remote
// pubkey equals the scanned seeder pubkey. Called from the swarm connection
// handler once the mux is ready.
function _maybeSetupPairScanChannel (mux, remotePubkeyHex) {
  const session = _pairScan
  if (!session || session.done) return
  if (!remotePubkeyHex || remotePubkeyHex !== session.seederKeyHex) return
  const res = setupSeederPairChannel({
    mux,
    role: 'member',
    rv: session.rv,
    getBundle: async () => {
      const { bundle } = await mintSeedBundle()
      return (bundle || '').split(/[\r\n]+/).map(s => s.trim()).filter(Boolean)
    },
    onAck: async ({ enrolled, names, nickname }) => {
      // Record the paired blind peer so the UI can list it and offer removal.
      // Explicit re-admit clears any prior removal tombstone (Phase 2) so the
      // hello handler will list it again.
      await db.del('seederRemoved:' + session.seederKeyHex).catch(() => {})
      const existing = await db.get('seederFollow:' + session.seederKeyHex).catch(() => null)
      await db.put('seederFollow:' + session.seederKeyHex, {
        pubkey: session.seederKeyHex,
        since: existing?.value?.since ?? Date.now(),
        pairedAt: Date.now(),
        groupCount: enrolled,
        // The ack carries the seeder's self-name → `seederName`. A member's local
        // rename (`nickname` override) is preserved across a re-pair.
        nickname: existing?.value?.nickname ?? null,
        seederName: nickname || existing?.value?.seederName || null,
        // QR pairing anchors the seeder's pubkey (we scanned it), so auto-follow
        // future groups by default. A paste-admitted seeder starts off and opts
        // in via the Blind Peer toggle. Preserve an existing opt-out.
        autoFollow: existing?.value?.autoFollow ?? true,
      }).catch(() => {})
      _emitBlindPeersChanged()
      // Share this admission across the group (proposal 2026-07-17) so every member
      // of the seeder's groups sees it, not just this device.
      writeGroupSeederRecord(session.seederKeyHex).catch(() => {})
      _finishPairScan({ ok: true, enrolled, names, seeder: session.seederKeyHex })
    },
  })
  // Only commit to this connection if the channel actually opened. A stale mux
  // from a prior pairing (same rendezvous id already used) returns null here —
  // burning `done` on it would block a fresh connection and hang the scan.
  if (res) session.done = true
}

// Abort an in-flight scan (UI Cancel button, or a fresh scan superseding one).
function cancelSeederPairScan () {
  _finishPairScan({ ok: false, cancelled: true })
  return { ok: true }
}

async function seederPairScan (link) {
  const parsed = parseSeederPairLink(link)
  if (!parsed.ok) throw new Error('invalid pairing QR: ' + (parsed.error ?? 'unknown'))
  if (_pairScan) throw new Error('a pairing is already in progress')
  if (!swarm) throw new Error('swarm not ready')
  const { rv, seeder } = parsed
  const topic = seederPairTopic(rv)
  try { swarm.join(topic, { server: true, client: true }) } catch (e) {
    throw new Error('rendezvous join failed: ' + (e?.message ?? String(e)))
  }
  swarm.flush().catch(() => {})
  return await new Promise((resolve) => {
    const timer = setTimeout(() => _finishPairScan({ ok: false, error: 'timed out waiting for the blind peer' }), SEEDER_PAIR_SCAN_TIMEOUT_MS)
    if (typeof timer.unref === 'function') timer.unref()
    _pairScan = { rv, topic, seederKeyHex: seeder, timer, resolve, done: false }
    // Cover the case where we're already connected to the seeder.
    for (const [mux, pk] of _pairScanMuxes) _maybeSetupPairScanChannel(mux, pk)
  })
}

// Live muxes + their authenticated remote pubkey, so a scan started after a
// connection already exists can still match it.
const _pairScanMuxes = new Map() // mux -> remotePubkeyHex

// ── PeerLoom Seeder (proposals/2026-10-13-peerloom-seeder.md) ────────────────
// The shared seeder for every PeerLoom app. A member pairs this device with one
// from the link its dashboard shows, then adds it to groups with a signed
// `pseeder:{seederKey}` row (src/lib/peerloomSeeder.js). Every member registers
// each group with every seeder its rows name, through blind-peering, which
// follows new writers itself. Ported from @peerloom/core's src/seeding.js. The
// personal base is never registered (it is not encrypted).
//
// The seeder knows a device by the key it dials with. The main swarm's key is
// new on every start, so this keeps its own: `plsSeed` in the local db.
const PLS_LOCAL = 'plSeeder:'
const PLS_SWEEP_MS = 5000
// blind-peering drops its connection to a seeder a few seconds after it last
// uploaded something. Opening the app downloads over the registration
// connection, but a member that stays open hears nothing more from the seeder.
// A pull visits each seeder the groups use, replicates for a while and leaves:
// at start, after registration changes and once a minute. It matters when
// members are open together but cannot reach each other directly.
const PLS_PULL_MS = 60 * 1000
const PLS_PULL_HOLD_MS = 15 * 1000
let _plsPulling = null
let _plsPullTimer = null
let _plsKeyPair = null
let _plsPeering = null
let _plsTimer = null
let _plsSweeping = null
let _plsAgain = null
const _plsRegistered = new Map() // groupId -> sorted seeder keys, joined
const _plsWriterCores = new Map() // groupId -> Map(writer key hex -> core session)

async function plsKeyPair () {
  if (_plsKeyPair) return _plsKeyPair
  let seed = (await db.get('plsSeed').catch(() => null))?.value?.seed
  if (!seed) {
    seed = b4a.toString(require('hypercore-crypto').randomBytes(32), 'hex')
    await db.put('plsSeed', { seed })
  }
  _plsKeyPair = require('hypercore-crypto').keyPair(b4a.from(seed, 'hex'))
  return _plsKeyPair
}

// The non-revoked seeders a group's rows name.
async function plsSeedersOf (base) {
  const out = []
  if (!base?.view) return out
  try {
    for await (const { key, value } of base.view.createReadStream({ gt: plsRecord.PREFIX, lt: plsRecord.PREFIX + '~' })) {
      const k = plsRecord.parseRecordKey(key)
      if (k && value && !value.revoked) out.push(k)
    }
  } catch {}
  return out.sort()
}

// A calendar brought back by the recovery phrase has no data yet, so no rows
// name its seeders: until it does, use the seeders the restore found
// (`recovered:{groupId}`, src/lib/restoring.js).
const _plsHints = new Map() // groupId -> seeder keys
async function plsSeedersFor (groupId, base) {
  const keys = await plsSeedersOf(base)
  if (keys.length) return keys
  return [...(_plsHints.get(groupId) || [])].sort()
}

async function loadPlsHints () {
  for await (const { key, value } of db.createReadStream({ gt: 'recovered:', lt: 'recovered:\xff' })) {
    if (Array.isArray(value?.seeders)) _plsHints.set(key.slice('recovered:'.length), value.seeders)
  }
}

// The swarm's DHT, direct first and through the relay after a failed direct
// dial to that seeder (a Start9 on the same network needs the relay). The main
// swarm's DHT is already wrapped, and relayingDht returns a wrapped DHT as it
// is, so this does not wrap twice.
let _plsDht = null
let _plsDhtBase = null
function plsDht () {
  if (!_plsDht || _plsDhtBase !== swarm.dht) {
    _plsDhtBase = swarm.dht
    _plsDht = relayingDht(swarm.dht, { useRelay: () => _useRelay, relayKey: RELAY_PUBLIC_KEY })
  }
  return _plsDht
}

async function plsMakePeering () {
  _plsPeering = plsClient.createPeering({ dht: plsDht(), store, keyPair: await plsKeyPair() })
}

async function plsSweepAll () {
  if (!_plsPeering || !swarm) return
  let removed = false
  const wanted = new Map()
  for (const [groupId, base] of bases) {
    const keys = await plsSeedersFor(groupId, base)
    wanted.set(groupId, keys)
    const prev = _plsRegistered.get(groupId)
    if (prev && prev.split(',').some((k) => k && !keys.includes(k))) removed = true
  }
  for (const groupId of _plsRegistered.keys()) if (!bases.has(groupId)) removed = true
  if (removed) {
    // blind-peering cannot forget one base, so start over.
    const old = _plsPeering
    await plsMakePeering()
    _plsRegistered.clear()
    await old.close().catch(() => {})
    for (const cores of _plsWriterCores.values()) for (const core of cores.values()) core.close().catch(() => {})
    _plsWriterCores.clear()
  }
  for (const [groupId, keys] of wanted) {
    const id = keys.join(',')
    if (!keys.length || _plsRegistered.get(groupId) === id) continue
    const base = bases.get(groupId)
    if (!base) continue
    try { await base.ready() } catch { continue }
    _plsRegistered.set(groupId, id)
    _plsPeering.addAutobaseBackground(base, { keys: keys.map((k) => b4a.from(k, 'hex')), pick: keys.length })
    console.log('[pls] registered group ' + groupId.slice(0, 8) + ' with ' + keys.length + ' seeder(s)')
    plsPull()
  }
  for (const [groupId, keys] of wanted) {
    const base = bases.get(groupId)
    if (keys.length && base && _plsRegistered.get(groupId) === keys.join(',')) await plsAddWriters(groupId, base, keys)
  }
}

// blind-peering registers a base's own core, its views and the writers it is
// still applying, once. A member whose writes this device applied long ago is
// in none of those, so the seeder never heard of that member's core unless the
// member's own device registered it, and a restore from the seeder could not
// rebuild the calendar (TODO #180, found on the TCL 2026-10-22). So every
// writer the base lists is registered on its own, and new ones on later sweeps.
async function plsAddWriters (groupId, base, keys) {
  let have = _plsWriterCores.get(groupId)
  if (!have) { have = new Map(); _plsWriterCores.set(groupId, have) }
  const target = base.wakeupCapability?.key
  if (!target) return
  const fresh = []
  try {
    // system.list() is not safe inside apply; the sweep runs outside it.
    for await (const { key } of base.system.list()) {
      const hex = b4a.toString(key, 'hex')
      if (!have.has(hex)) fresh.push(key)
    }
  } catch (e) {
    console.warn('[pls] writers of ' + groupId.slice(0, 8) + ':', e?.message)
    return
  }
  for (const key of fresh) {
    const core = store.get({ key })
    have.set(b4a.toString(key, 'hex'), core)
    _plsPeering.addCoreBackground(core, { target, referrer: target, keys: keys.map((k) => b4a.from(k, 'hex')), pick: keys.length })
  }
  if (fresh.length) console.log('[pls] registered ' + fresh.length + ' writer core(s) of group ' + groupId.slice(0, 8))
}

async function plsPullAll () {
  if (!swarm) return
  const bySeeder = new Map()
  for (const [groupId, base] of bases) {
    for (const k of await plsSeedersFor(groupId, base)) {
      if (!bySeeder.has(k)) bySeeder.set(k, [])
      bySeeder.get(k).push([groupId, base])
    }
  }
  const keyPair = await plsKeyPair()
  await Promise.all([...bySeeder].map(async ([seederKey, list]) => {
    const conn = plsDht().connect(b4a.from(seederKey, 'hex'), { keyPair })
    conn.on('error', () => {})
    store.replicate(conn)
    const opened = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(false), PLS_PULL_HOLD_MS)
      conn.once('open', () => { clearTimeout(t); resolve(true) })
      conn.once('close', () => { clearTimeout(t); resolve(false) })
    })
    const end = Date.now() + PLS_PULL_HOLD_MS
    let checked = false
    while (opened && Date.now() < end && !conn.destroyed) {
      for (const [, base] of list) {
        try {
          for (const w of (base.activeWriters || [])) if (w?.core?.update) await w.core.update().catch(() => {})
          await base.update()
        } catch {}
      }
      await new Promise((r) => setTimeout(r, 1000))
      // While the seeder is connected, over this connection or the
      // registration one (it keeps one per device, so this one may close).
      if (!checked) checked = await plsCheckHeld(seederKey, list).catch((e) => { console.warn('[pls] check failed:', e?.message); return false })
    }
    if (!checked) await plsCheckHeld(seederKey, list).catch(() => false)
    conn.destroy()
  }))
}

// TODO #181: while connected to a seeder, how much of each writer core of
// each calendar it holds against what this device has (src/lib/seederCoverage.js),
// kept as `plsHeld:{groupId}` for Settings. Records nothing for a calendar
// when no core has the seeder as a peer right now, since then it cannot tell;
// true when it recorded at least one.
async function plsCheckHeld (seederKey, list) {
  const sk = b4a.from(seederKey, 'hex')
  let recorded = false
  for (const [groupId, base] of list) {
    const cores = []
    try {
      for await (const { key } of base.system.list()) cores.push(store.get({ key }))
    } catch { continue }
    try {
      await Promise.all(cores.map((c) => c.ready()))
      // A core opened just now joins the connection's replication: give the
      // seeder a moment to say what it has of it.
      await new Promise((r) => setTimeout(r, 1500))
      let seen = false
      const writers = cores.map((c) => {
        const theirs = (c.peers || []).filter((p) => p.remotePublicKey && b4a.equals(p.remotePublicKey, sk))
        if (theirs.length) seen = true
        return { localLength: c.length, seederContiguous: theirs.length ? Math.max(...theirs.map((p) => p.remoteContiguousLength || 0)) : null }
      })
      if (!seen) continue
      recorded = true
      const prev = (await db.get('plsHeld:' + groupId).catch(() => null))?.value || {}
      await db.put('plsHeld:' + groupId, { ...prev, [seederKey]: { ...groupCoverage(writers), at: Date.now() } })
    } finally {
      for (const c of cores) await c.close().catch(() => {})
    }
  }
  return recorded
}

// Settings: which of this device's calendars are fully on a paired seeder.
async function seederCoverage () {
  const paired = await pairedSeederKeys()
  const groups = (await keyringEntries()).map((e) => ({ id: e.groupId, name: e.name }))
  const records = {}
  for (const g of groups) records[g.id] = (await db.get('plsHeld:' + g.id).catch(() => null))?.value || {}
  return summariseCoverage(groups, records, paired)
}

function plsPull () {
  if (_plsPulling) return _plsPulling
  _plsPulling = plsPullAll().catch((e) => console.warn('[pls] pull failed:', e?.message)).finally(() => { _plsPulling = null })
  return _plsPulling
}

function plsSweep () {
  if (!_plsSweeping) {
    _plsSweeping = plsSweepAll().catch((e) => console.warn('[pls] sweep failed:', e?.message)).finally(() => { _plsSweeping = null })
    return _plsSweeping
  }
  if (!_plsAgain) _plsAgain = _plsSweeping.then(() => { _plsAgain = null; return plsSweep() })
  return _plsAgain
}

function startPeerloomSeeding () {
  if (_plsTimer || !swarm) return
  loadPlsHints().catch(() => {}).then(() => plsMakePeering()).then(() => {
    _plsTimer = setInterval(() => plsSweep(), PLS_SWEEP_MS)
    _plsPullTimer = setInterval(() => plsPull(), PLS_PULL_MS)
    plsSweep()
    startKeyringBackup()
    startRestoring()
  }).catch((e) => console.warn('[pls] start failed:', e?.message))
}

async function stopPeerloomSeeding () {
  clearInterval(_plsTimer); _plsTimer = null
  clearInterval(_plsPullTimer); _plsPullTimer = null
  _plsRegistered.clear()
  if (_keyringSync) { _keyringSync.close(); _keyringSync = null }
  if (_personalBackup) { _personalBackup.close(); _personalBackup = null }
  if (_restoring) { _restoring.close(); _restoring = null }
  const p = _plsPeering
  _plsPeering = null
  if (p) await p.close().catch(() => {})
}

async function plsGroupRow (base, seederKey) {
  const node = await base.view.get(plsRecord.recordKey(seederKey)).catch(() => null)
  return node?.value || null
}

async function plsGroupRecord (groupId) {
  const base = bases.get(groupId)
  const node = base ? await base.view.get(NS.groups + groupId).catch(() => null) : null
  return node?.value || null
}

// Add (on) or revoke (off) a seeder in one group. Throws when this device may
// not change that row.
async function plsWriteRow (groupId, seederKey, on) {
  const base = bases.get(groupId)
  if (!base?.writable) throw new Error('This device cannot write to that group yet')
  const profile = await getProfile()
  if (!profile?.publicKey || !profile?.secretKey) throw new Error('No profile key')
  const existing = await plsGroupRow(base, seederKey)
  const group = await plsGroupRecord(groupId)
  if (!plsRecord.canChange({ me: profile.publicKey, existing, group })) throw new Error('Only the group owner or whoever added this seeder can change it')
  if (!existing && !on) return
  if (existing && !!existing.revoked === !on) return
  const value = plsRecord.buildRecord({ seederKey, writer: profile.publicKey, secretKey: profile.secretKey, existing, revoked: !on })
  await safeAppend(base, { op: 'put', type: 'pseeder', key: plsRecord.recordKey(seederKey), value }, 'pseeder')
  plsSweep()
}

// Joining a calendar adds this device's paired seeders to it
// (proposals/2026-12-04-new-calendars-via-seeder.md). Runs once this device
// can write, after its member record, and once per calendar
// (`plsJoinAdded:`), so a restart does not undo what the person changed
// since. A seeder the calendar already has a row for, live or turned off, is
// left alone: a turned-off row is someone's choice, and only the owner or
// whoever added it may turn it back on.
async function plsAddOnJoin (groupId) {
  if ((await db.get('plsJoinAdded:' + groupId).catch(() => null))?.value) return
  const base = bases.get(groupId)
  if (!base?.writable) return
  let added = 0
  for (const seederKey of await pairedSeederKeys()) {
    if (await plsGroupRow(base, seederKey)) continue
    try { await plsWriteRow(groupId, seederKey, true); added++ } catch (e) { console.warn('[pls] add on join failed:', e?.message) }
  }
  if (bases.get(groupId) !== base) return
  await db.put('plsJoinAdded:' + groupId, { ts: Date.now(), added })
  if (added) console.log('[pls] joined', groupId, ': added', added, 'seeder(s)')
}

// Leaving or deleting a calendar here: turn off the seeder rows this person
// added, while the base is still open, then ask each of those seeders to drop
// the calendar. Best effort: if this device cannot write, the rows stay and
// the owner can turn them off. Rows someone else added are theirs.
const PLS_LEAVE_FLUSH_MS = 5000
async function plsLeaveRows (groupId) {
  // Just after a start the calendar may still be opening.
  const inflight = _joinInFlight.get(groupId)
  if (inflight) await Promise.race([inflight.catch(() => {}), new Promise((resolve) => setTimeout(resolve, PLS_LEAVE_FLUSH_MS))])
  const base = bases.get(groupId)
  if (!base) return 0
  if (!base.writable) await Promise.race([new Promise((resolve) => base.once('writable', resolve)), new Promise((resolve) => setTimeout(resolve, PLS_LEAVE_FLUSH_MS))])
  if (!base.writable) { console.log('[pls] leave', groupId, ': cannot write, seeder rows stay'); return 0 }
  const me = (await getProfile().catch(() => null))?.publicKey
  if (!me) return 0
  const mine = []
  try {
    for await (const { key, value } of base.view.createReadStream({ gt: plsRecord.PREFIX, lt: plsRecord.PREFIX + '~' })) {
      const k = plsRecord.parseRecordKey(key)
      if (k && value && !value.revoked && value.addedBy === me) mine.push(k)
    }
  } catch {}
  if (!mine.length) { console.log('[pls] leave', groupId, ': no seeder rows of mine'); return 0 }
  for (const k of mine) await plsWriteRow(groupId, k, false).catch((e) => console.warn('[pls] leave: turn off failed:', e?.message))
  // Give the turned-off rows a moment to reach a peer or a seeder before the
  // base closes, so the other members stop backing the calendar up there.
  const end = Date.now() + PLS_LEAVE_FLUSH_MS
  while (Date.now() < end && !(base.local?.peers || []).some((p) => p.remoteLength >= base.local.length)) {
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  const bootstrap = b4a.toString(base.key, 'hex')
  for (const k of mine) {
    plsAsker().ask(k, { t: 'drop', bootstrap, afterMs: PLS_DROP_GRACE_MS }, 10000)
      .catch((e) => console.warn('[pls] leave: drop failed:', e?.message))
  }
  console.log('[pls] left', groupId, ': turned off', mine.length, 'seeder row(s)')
  return mine.length
}

// The owner removed a member: turn off the seeder rows that member added, in
// the same step, since they can no longer change them themselves.
async function plsRemoveMemberRows (groupId, memberId) {
  const base = bases.get(groupId)
  if (!base?.writable) return 0
  const profile = await getProfile().catch(() => null)
  if (!profile?.publicKey || memberId === profile.id) return 0
  const group = await plsGroupRecord(groupId)
  if (!group || group.ownerId !== profile.id) return 0
  const local = await getGroup(groupId).catch(() => null)
  const known = [...(group.members || []), ...(group.removedMembers || []), ...(local?.members || []), ...(local?.removedMembers || [])]
  const pk = known.find((m) => m && m.id === memberId && m.publicKey)?.publicKey
  if (!pk || pk === profile.publicKey) return 0
  const theirs = []
  try {
    for await (const { key, value } of base.view.createReadStream({ gt: plsRecord.PREFIX, lt: plsRecord.PREFIX + '~' })) {
      const k = plsRecord.parseRecordKey(key)
      if (k && value && !value.revoked && value.addedBy === pk) theirs.push(k)
    }
  } catch {}
  for (const k of theirs) await plsWriteRow(groupId, k, false).catch((e) => console.warn('[pls] remove member: turn off failed:', e?.message))
  if (theirs.length) console.log('[pls] removed member from', groupId, ': turned off', theirs.length, 'seeder row(s)')
  return theirs.length
}

async function pairPeerloomSeeder (link) {
  const keyPair = await plsKeyPair()
  // A short-lived swarm with the fixed key, so the seeder trusts that key.
  const temp = new Hyperswarm({
    keyPair,
    relayThrough: (force, s) => relayThroughFor({ force, randomized: s?.dht?.randomized, useRelay: _useRelay, relayKey: RELAY_PUBLIC_KEY })
  })
  // Pairing dials the seeder, which on a Start9 may only be reachable through the
  // relay, so this swarm gets the same failure rule as the main one.
  temp.dht = relayingDht(temp.dht, { useRelay: () => _useRelay, relayKey: RELAY_PUBLIC_KEY })
  try {
    const { seederKey, style } = await plsClient.pair({ swarm: temp, link, app: 'PearCal' })
    await db.put(PLS_LOCAL + seederKey, { seederKey, style, pairedAt: Date.now() })
    pokeKeyring()
    pokePersonal()
    // Back up every group this device is in (answer 2); it can untick them.
    let groups = 0
    for (const groupId of bases.keys()) {
      try { await plsWriteRow(groupId, seederKey, true); groups++ } catch (e) { console.warn('[pls] add to group failed:', e?.message) }
    }
    return { seederKey, groups }
  } finally {
    await temp.destroy().catch(() => {})
  }
}

// Seeders this device paired with plus any a group still uses, each with its
// groups. A seeder every group has removed and this device is not paired with
// is left out.
async function listPeerloomSeeders () {
  const profile = await getProfile().catch(() => null)
  const me = profile?.publicKey || null
  const seeders = new Map()
  const entry = (k) => { if (!seeders.has(k)) seeders.set(k, { seederKey: k, paired: false, pairedAt: null, groups: [] }); return seeders.get(k) }
  for await (const { value } of db.createReadStream({ gt: PLS_LOCAL, lt: PLS_LOCAL + '~' })) {
    if (value?.seederKey) Object.assign(entry(value.seederKey), { paired: true, pairedAt: value.pairedAt })
  }
  const groupRows = []
  for (const [groupId, base] of bases) {
    const rows = new Map()
    try {
      for await (const { key, value } of base.view.createReadStream({ gt: plsRecord.PREFIX, lt: plsRecord.PREFIX + '~' })) {
        const k = plsRecord.parseRecordKey(key)
        if (!k) continue
        rows.set(k, value)
        if (value && !value.revoked) entry(k)
      }
    } catch {}
    groupRows.push({ groupId, rows, group: await plsGroupRecord(groupId) })
  }
  for (const s of seeders.values()) {
    for (const { groupId, rows, group } of groupRows) {
      const row = rows.get(s.seederKey) || null
      s.groups.push({
        groupId,
        name: group?.name || 'Group',
        on: !!row && !row.revoked,
        addedBy: row?.addedBy || null,
        addedByName: (group?.members || []).find((m) => m.publicKey === row?.addedBy)?.name || null,
        canChange: plsRecord.canChange({ me, existing: row, group })
      })
    }
  }
  return [...seeders.values()]
}

async function setPeerloomSeederGroup (seederKey, groupId, on) {
  await plsWriteRow(groupId, seederKey, !!on)
  return true
}

// Stop using a seeder from this device: take it off the groups this device may
// change and forget the pairing, then ask it to drop those groups (after its
// 7-day grace, unless someone else still backs them up there). Returns the
// groups that keep it because someone else added it.
async function forgetPeerloomSeeder (seederKey) {
  const keyPair = await plsKeyPair()
  const profile = await getProfile().catch(() => null)
  const me = profile?.publicKey || null
  const drops = []
  const kept = []
  for (const [groupId, base] of bases) {
    const row = await plsGroupRow(base, seederKey)
    if (!row || row.revoked) continue
    const group = await plsGroupRecord(groupId)
    if (plsRecord.canChange({ me, existing: row, group })) {
      await plsWriteRow(groupId, seederKey, false).catch(() => {})
    } else {
      const addedByName = (group?.members || []).find((m) => m.publicKey === row.addedBy)?.name || null
      kept.push({ groupId, name: group?.name || 'Group', addedByName })
    }
    drops.push(b4a.toString(base.key, 'hex'))
  }
  await db.del(PLS_LOCAL + seederKey)
  plsSweep()
  pokeKeyring()
  // In the background, so an offline seeder does not hold up the screen. One
  // asker, so the requests go one after another over one connection at a
  // time: parallel connections from the same key lost requests (the seeder
  // keeps one connection per peer).
  const asker = plsClient.createAsker({ dht: () => plsDht(), keyPair })
  for (const bootstrap of drops) {
    asker
      .ask(seederKey, { t: 'drop', bootstrap, afterMs: PLS_DROP_GRACE_MS }, 10000)
      .catch((e) => console.warn('[pls] drop failed:', e?.message))
  }
  return { ok: true, kept }
}

// ── Calendar list backup (proposals/2026-10-22-phrase-recovers-calendars.md) ──
// Every device paired with a PeerLoom Seeder keeps an encrypted list of its
// calendars there (src/lib/keyring.js), so the 12 words can bring them back.
// On by default once paired (decided 2026-10-22). src/lib/keyringSync.js does
// the merging and writing; this supplies the app's side.
let _keyringSync = null
let _plsAskerInst = null
const _plsStyles = new Map()   // seederKey -> the names it was paired under

// One asker for keyring requests. Over the blind-peering connection to that
// seeder when one is open: the seeder keeps one connection per device key, and
// a second one from the same key lost requests (see forgetPeerloomSeeder).
function plsAsker () {
  if (!_plsAskerInst) {
    _plsAskerInst = plsClient.createAsker({
      dht: () => plsDht(),
      keyPair: () => _plsKeyPair,
      openSocket: (seederKey) => {
        const bp = _plsPeering?.blindPeers?.get(seederKey)
        return bp && bp.connected && bp.socket
      },
      styleOf: (seederKey) => _plsStyles.get(seederKey) || 'peerloom',
    })
  }
  return _plsAskerInst
}

async function pairedSeederKeys () {
  const out = []
  for await (const { value } of db.createReadStream({ gt: PLS_LOCAL, lt: PLS_LOCAL + '\xff' })) {
    if (!value?.seederKey) continue
    out.push(value.seederKey)
    if (value.style) _plsStyles.set(value.seederKey, value.style)
  }
  return out.sort()
}

async function keyringEntries () {
  const out = []
  for await (const { value } of db.createReadStream({ gt: NS.groups, lt: NS.groups + '\xff' })) {
    if (!value?.id || value.migratedTo || value.deleted) continue
    if (await isForgottenGroup(value.id)) continue
    const e = entryFromGroup(value)
    if (e) out.push(e)
  }
  return out
}

// ── Personal data backup (same proposal, section 4, step 5) ──────────────────
// Events in no shared calendar, private notes and reminders live in the
// personal base, which is not encrypted and so never goes to a seeder. A
// sealed snapshot does (src/lib/personalBackup.js), at most every 10 minutes.
let _personalBackup = null

async function personalSnapshot () {
  const out = { v: 1, events: {}, notes: {}, reminders: {}, deleted: {} }
  for await (const { value } of db.createReadStream({ gt: NS.events, lt: NS.events + '\xff' })) {
    if (!value?.id || (Array.isArray(value.groups) && value.groups.length)) continue
    if (String(value.id).startsWith('holiday-')) continue // regenerated from the holiday settings
    const { privateNote, _prevDate, ...e } = value
    const have = out.events[e.id]
    if (!have || (e.updatedAt || 0) >= (have.updatedAt || 0)) out.events[e.id] = e
  }
  for await (const { key, value } of db.createReadStream({ gt: NS.privateNotes, lt: NS.privateNotes + '\xff' })) {
    if (value?.text) out.notes[key.slice(NS.privateNotes.length)] = { text: value.text, updatedAt: value.updatedAt || 0 }
  }
  for await (const { key, value } of db.createReadStream({ gt: 'reminders:', lt: 'reminders:\xff' })) {
    if (Array.isArray(value)) out.reminders[key.slice('reminders:'.length)] = value
  }
  const since = Date.now() - PERSONAL_TOMBSTONE_MS
  for await (const { key, value } of db.createReadStream({ gt: NS.deleted, lt: NS.deleted + '\xff' })) {
    if (typeof value?.ts === 'number' && value.ts >= since) out.deleted[key.slice(NS.deleted.length)] = value.ts
  }
  return out
}

function startPersonalBackup () {
  if (_personalBackup) return
  _personalBackup = createPersonalBackup({
    getMnemonic: () => nativeRequest('getMnemonic'),
    snapshot: personalSnapshot,
    listSeeders: pairedSeederKeys,
    keyringGet: (seederKey, locator) => plsAsker().ask(seederKey, { t: 'keyring-get', locator }).then((r) => r.rec || null),
    keyringPut: (seederKey, rec) => plsAsker().ask(seederKey, { t: 'keyring-put', rec }),
    store: {
      get: async (k) => (await db.get(k).catch(() => null))?.value,
      put: (k, v) => db.put(k, v),
    },
    log: (m) => console.log('[personal]', m),
  })
  _personalBackup.start()
}

function pokePersonal () {
  if (_personalBackup) _personalBackup.poke()
}

// A restore: write the snapshot the seeders hold into this device. Returns how
// many events it brought back.
async function restorePersonal (keys, seederKeys) {
  const { snapshot, seq } = await fetchPersonal(seederKeys, keys, (s, locator) => plsAsker().ask(s, { t: 'keyring-get', locator }, 15000).then((r) => r.rec || null))
  if (!snapshot) return 0
  let events = 0
  for (const e of Object.values(snapshot.events)) {
    if (await db.get(NS.deleted + e.id).catch(() => null)) continue
    await db.put(NS.events + e.date + ':' + e.id, e)
    await personalBaseAppendEvent(personalAppendValue(e, null)).catch(() => {})
    events++
  }
  for (const [id, n] of Object.entries(snapshot.notes)) {
    await db.put(NS.privateNotes + id, n)
    await personalBaseAppendNote(id, n).catch(() => {})
  }
  for (const [id, r] of Object.entries(snapshot.reminders)) {
    await db.put('reminders:' + id, r)
    await personalBaseAppendReminders(id, r).catch(() => {})
  }
  await db.put('personal:local', { seq, fingerprint: '', held: [], locator: b4a.toString(keys.personalLocator, 'hex'), at: Date.now() })
  scheduleWidgetCacheRefresh()
  return events
}

// Calendars another of your devices made or joined while this one was not
// online with it (proposals/2026-12-04-new-calendars-via-seeder.md). The
// keyring lists them; open each the way a phrase restore does, unless this
// device has it, left it, forgot it, was blocked from it or is joining it, or
// a phrase restore is running (that opens them itself).
const _keyringOpening = new Set()

async function keyringSkipGroup (groupId) {
  if (bases.has(groupId) || _joinInFlight.has(groupId) || _keyringOpening.has(groupId)) return true
  if ((await db.get('restore:pending').catch(() => null))?.value) return true
  for (const k of [NS.groups, 'keyringLeft:', 'forgottenGroup:', 'deletedGroup:', 'blockedFromGroup:']) {
    if ((await db.get(k + groupId).catch(() => null))?.value) return true
  }
  const pending = (await db.get('personalMeta:pendingGroups').catch(() => null))?.value
  if ((pending?.groups || []).some((g) => g?.id === groupId)) return true
  return false
}

// In the background: opening waits on the base, which can take a while with
// only the seeder online, and the keyring check should not wait on it.
async function keyringAddGroup (e, seederKeys) {
  _keyringOpening.add(e.groupId)
  console.log('[keyring] opening', e.groupId, 'from another device, via', seederKeys.length, 'seeder(s)')
  addRecoveredGroup(e, seederKeys, { via: 'keyring' })
    .catch((err) => console.warn('[keyring] open failed:', e.groupId, err?.message))
    .finally(() => _keyringOpening.delete(e.groupId))
}

function startKeyringBackup () {
  startPersonalBackup()
  if (_keyringSync) return
  _keyringSync = createKeyringSync({
    getMnemonic: () => nativeRequest('getMnemonic'),
    listGroups: keyringEntries,
    isGone: async (groupId) => !!(await db.get('keyringLeft:' + groupId).catch(() => null)) || await isForgottenGroup(groupId),
    listSeeders: pairedSeederKeys,
    addGroup: keyringAddGroup,
    skipGroup: keyringSkipGroup,
    keyringGet: (seederKey, locator) => plsAsker().ask(seederKey, { t: 'keyring-get', locator }).then((r) => r.rec || null),
    keyringPut: (seederKey, rec) => plsAsker().ask(seederKey, { t: 'keyring-put', rec }),
    store: {
      get: async (k) => (await db.get(k).catch(() => null))?.value,
      put: (k, v) => db.put(k, v),
    },
    emit: (data) => send({ type: 'event', event: 'keyringChanged', data }),
    log: (m) => console.log('[keyring]', m),
  })
  _keyringSync.start()
}

// Something in the calendar list or the seeder list changed.
function pokeKeyring () {
  if (_keyringSync) _keyringSync.poke()
}

// Diagnostic: fetch each paired seeder's copy and open it with this device's
// own words, as a restore would. Says per seeder whether it holds a copy this
// device can read, its seq and how many calendars it lists; no keys leave.
async function keyringCheck () {
  const { deriveKeys, open: openKeyring, groups: keyringGroups } = require('./lib/keyring.js')
  const keys = deriveKeys(await nativeRequest('getMnemonic'))
  const locator = b4a.toString(keys.locator, 'hex')
  const out = []
  for (const seederKey of await pairedSeederKeys()) {
    try {
      const r = await plsAsker().ask(seederKey, { t: 'keyring-get', locator }, 15000)
      const k = r?.rec ? openKeyring(r.rec, keys) : null
      out.push({ seederKey, held: !!r?.rec, opens: !!k, seq: r?.rec?.seq ?? null, calendars: k ? keyringGroups(k).length : null })
    } catch (e) {
      out.push({ seederKey, held: false, error: e?.message || String(e) })
    }
  }
  return out
}

async function keyringStatus () {
  const calendars = await seederCoverage().catch(() => null)
  const personal = _personalBackup ? await _personalBackup.status().catch(() => null) : null
  if (!_keyringSync) return { seeders: 0, paired: (await pairedSeederKeys()).length, at: null, calendars, personal }
  return { ...await _keyringSync.status(), calendars, personal }
}

// ── Restore from the recovery phrase (same proposal, step 4) ──────────────────
// Onboarding's "Enter my 12 words" calls restoreFromPhrase. It restores the
// identity, then src/lib/restoring.js finds the calendar list on the seeders
// announcing its topic, claims them and opens each calendar. A calendar stays
// `recovered:{groupId}` until another member's device lets this one write.
let _restoring = null

async function restoreFromPhrase (words) {
  const out = await restoreMnemonic(words)
  await db.put('restore:pending', { at: Date.now() })
  await db.del('restore:status').catch(() => {})
  if (_restoring) _restoring.start()
  else startRestoring()
  return out
}

// The seeders announcing a keyring's topic, by the key they are dialled with.
async function plsLookup (topic) {
  const out = new Set()
  if (!swarm?.dht) return []
  for await (const data of swarm.dht.lookup(topic)) {
    for (const p of data.peers || []) if (p.publicKey) out.add(b4a.toString(p.publicKey, 'hex'))
  }
  return [...out]
}

// `via: 'keyring'` marks a calendar another of your devices made, opened
// because the keyring listed it (proposals/2026-12-04-new-calendars-via-seeder.md).
// It never leaves this device.
async function addRecoveredGroup (e, seederKeys, { via = null } = {}) {
  await db.put('recovered:' + e.groupId, { at: Date.now(), seeders: seederKeys, ...(via ? { via } : {}) })
  _plsHints.set(e.groupId, seederKeys)
  await db.del('keyringLeft:' + e.groupId).catch(() => {})
  const profile = await getProfile().catch(() => null)
  const self = profile ? {
    id: profile.id,
    name: profile.name,
    avatar: profile.avatar ?? '?',
    publicKey: profile.publicKey,
    ...(profile.identityPublicKey ? { identityPublicKey: profile.identityPublicKey } : {}),
  } : null
  const record = {
    id: e.groupId,
    name: e.name,
    ownerId: e.ownerId,
    groupKey: e.groupKey,
    ...(e.encryptionKey ? { encryptionKey: e.encryptionKey } : {}),
    members: self ? [self] : [],
    joinedAt: Date.now(),
  }
  // Save the record with its key first: joinGroup alone does not, and the
  // calendar would come back keyless after the next restart.
  await putGroupRecord(e.groupId, record, 'restore')
  await joinGroup(record)
  plsSweep()
}

function startRestoring () {
  if (_restoring || !swarm) return
  _restoring = createRestoring({
    getMnemonic: () => nativeRequest('getMnemonic'),
    lookup: plsLookup,
    keyringGet: (seederKey, locator) => plsAsker().ask(seederKey, { t: 'keyring-get', locator }, 15000).then((r) => r.rec || null),
    keyringClaim: (seederKey, locator, sig) => plsAsker().ask(seederKey, { t: 'keyring-claim', locator, sig }, 15000),
    deviceKey: async () => b4a.toString((await plsKeyPair()).publicKey, 'hex'),
    addSeeder: async (seederKey) => {
      if (await db.get(PLS_LOCAL + seederKey).catch(() => null)) return
      await db.put(PLS_LOCAL + seederKey, { seederKey, style: 'peerloom', pairedAt: Date.now(), via: 'keyring' })
      pokeKeyring()
    },
    haveGroup: async (groupId) => !!(await db.get(NS.groups + groupId).catch(() => null)),
    addGroup: addRecoveredGroup,
    restorePersonal,
    store: {
      get: async (k) => (await db.get(k).catch(() => null))?.value,
      put: (k, v) => db.put(k, v),
      del: (k) => db.del(k).catch(() => {}),
    },
    emit: (data) => send({ type: 'event', event: 'restoreChanged', data }),
    log: (m) => console.log('[restore]', m),
  })
  _restoring.start()
}

async function restoreStatus () {
  return (await db.get('restore:status').catch(() => null))?.value || null
}

// How a calendar still waiting to be let in arrived: 'keyring' when another
// of your devices listed it, otherwise null (a phrase restore). The notice's
// wording depends on it.
async function recoveryViaFor (groupId) {
  return (await db.get('recovered:' + groupId).catch(() => null))?.value?.via || null
}

// For a calendar brought back by the phrase: null once this device can write
// to it again, 'copy' when its members are known and nobody else is one (so
// nobody can let this device back in), otherwise 'waiting'.
async function recoveryStateFor (groupId) {
  const rec = await db.get('recovered:' + groupId).catch(() => null)
  if (!rec?.value) return null
  const base = bases.get(groupId)
  if (!base) return 'waiting'
  if (base.writable) {
    await db.del('recovered:' + groupId).catch(() => {})
    _plsHints.delete(groupId)
    plsSweep()
    return null
  }
  const group = (await base.view.get(NS.groups + groupId).catch(() => null))?.value
  if (!group) return 'waiting'
  // The member list is only complete once every other device's writes are
  // here and applied. A member whose writes have not arrived is not in it
  // yet: on the TCL (2026-10-22) a second member's core was missing from the
  // seeder and the list showed only the owner, which offered a copy wrongly.
  for (const w of base.activeWriters || []) {
    if (!w?.core || (base.local && b4a.equals(w.core.key, base.local.key))) continue
    if (w.core.length === 0 || w.length < w.core.length) return 'waiting'
  }
  const split = (await base.view.get(NS.groupMembers + groupId).catch(() => null))?.value
  const members = split?.members || group.members || []
  // Opened from the keyring: the device that made it is still yours and will
  // let this one in when it is online, so never offer a copy (decided
  // 2026-12-04). A phrase restore keeps the copy offer.
  if (rec.value.via === 'keyring') return 'waiting'
  const me = (await getProfile().catch(() => null))?.id
  return members.some((m) => m?.id && m.id !== me) ? 'waiting' : 'copy'
}

// "Make a copy you own" (decided 2026-10-22): a new calendar with the same
// events, new keys and this person as owner. The old one is read-only for
// good, so it goes once the copy holds its events.
async function recoverCopy (oldId) {
  if ((await recoveryStateFor(oldId)) !== 'copy') throw new Error('Only a calendar nobody else can let you back into can be copied')
  const old = await getGroup(oldId)
  const base = bases.get(oldId)
  await base.update().catch(() => {})
  const copy = await createGroup(old.name, { color: old.color, emoji: old.emoji, icon: old.icon })
  // Close the old calendar first, so nothing mirrors its events back under
  // the old id while they move.
  await leaveGroup(oldId)
  let events = 0
  for await (const { key, value } of db.createReadStream({ gt: NS.events, lt: NS.events + '\xff' })) {
    if (!Array.isArray(value?.groups) || !value.groups.includes(oldId)) continue
    const ev = { ...value, groups: value.groups.map((g) => g === oldId ? copy.id : g) }
    await db.put(key, ev)
    await syncPutEvent(copy.id, ev)
    events++
  }
  await deleteGroup(oldId)
  await db.del('recovered:' + oldId).catch(() => {})
  _plsHints.delete(oldId)
  console.log('[restore] copied ' + oldId + ' to ' + copy.id + ' with ' + events + ' events')
  send({ type: 'event', event: 'restoreChanged', data: { state: 'copied', from: oldId, to: copy.id } })
  return { groupId: copy.id, events }
}

async function initBlindPeering (key) {
  if (blind) {
    blind.close?.()
    blind = null
  }
  if (!key) return
  const wakeup = new Wakeup()
  blind = new BlindPeering(swarm.dht, store, { keys: [key], wakeup })
  console.log('Blind peering initialized with key:', key.slice(0, 8) + '...')
  // Re-register all active Autobases
  for (const [, base] of bases) {
    blind.addAutobaseBackground(base)
  }
}

async function listEvents (opts) {
  opts = opts || {}
  const { from, to, groupId } = opts
  const gt = NS.events + (from ?? '')
  const lt = NS.events + (to ? to + '\xff' : '\xff')
  const profile = await getProfile()
  const ownedGroupIds = await listOwnedGroupIds(profile?.id)
  // Dedupe by id keeping highest updatedAt — out-of-order Autobase replay can
  // leave a stale events:OLD_DATE:id sibling next to events:NEW_DATE:id when
  // the create message arrives after the edit-with-_prevDate message.
  const byId = new Map()
  for await (const { value } of db.createReadStream({ gt, lt })) {
    if (groupId && !value.groups?.includes(groupId)) continue
    if (!isInvitedToEvent(value, profile?.id, ownedGroupIds)) continue
    const prev = byId.get(value.id)
    if (!prev || (value.updatedAt ?? 0) >= (prev.updatedAt ?? 0)) byId.set(value.id, value)
  }
  const matched = [...byId.values()]
  // Batch-fetch private notes: one sequential scan over `privateNotes:` beats
  // N per-event `db.get()` calls (each pays tree traversal + proof verify).
  // Only matters if any matched event actually had a note; otherwise skip.
  if (matched.length === 0) return matched
  const notes = new Map()
  for await (const { key, value } of db.createReadStream({ gt: NS.privateNotes, lt: NS.privateNotes + '\xff' })) {
    const text = value?.text
    if (text) notes.set(key.slice(NS.privateNotes.length), text)
  }
  return matched.map(ev => {
    const note = notes.get(ev.id)
    return note ? { ...ev, privateNote: note } : ev
  })
}

async function dedupeStaleEventKeys () {
  if (!db) return
  const byId = new Map()
  for await (const { key, value } of db.createReadStream({ gt: NS.events, lt: NS.events + '\xff' })) {
    if (!value?.id) continue
    const list = byId.get(value.id) ?? []
    list.push({ key, updatedAt: value.updatedAt ?? 0 })
    byId.set(value.id, list)
  }
  let removed = 0
  for (const [, entries] of byId) {
    if (entries.length < 2) continue
    entries.sort((a, b) => b.updatedAt - a.updatedAt)
    for (let i = 1; i < entries.length; i++) {
      await db.del(entries[i].key).catch(() => {})
      removed++
    }
  }
  if (removed > 0) {
    console.log('[DEDUPE] removed', removed, 'stale event keys')
    scheduleWidgetCacheRefresh()
  }
}

async function putEvent (event) {
  const { privateNote, _prevDate, ...rest } = event
  const toStore = { ...rest, updatedAt: Date.now() }
  // A date change relocates one row rather than deleting an event and creating
  // another, so the vacated key is dropped right here. Routing the caller
  // through deleteEvent() instead is what caused issue #264: every cleanup that
  // function performs is keyed by event id, so it tombstoned, unreminded and
  // un-noted the row we are writing at the new date. Plan in src/lib/eventMove.js.
  const plan = planEventWrite({ ...toStore, _prevDate })
  await db.put(plan.putKey, toStore)
  for (const key of plan.delKeys) await db.del(key).catch(() => {})
  // An explicit save contradicts a tombstone for the same id. Clearing it heals
  // events moved by a build that wrote one, whose leftover tombstone still
  // refuses every mirror of a row that is plainly alive locally.
  await db.del(plan.clearTombstoneKey).catch(() => {})
  await db.del('cons:del:' + event.id).catch(() => {})
  if (privateNote !== undefined) await putPrivateNote(event.id, privateNote)
  if (!(toStore.groups && toStore.groups.length)) pokePersonal()
  // Mirror to personal base if this is a personal-scope event (no groups) and
  // multi-device is enabled. No-op otherwise. On a move, `_prevDate` rides along
  // so a sibling relocates its own row instead of keeping a copy at each date.
  const appendedPersonal = await personalBaseAppendEvent(personalAppendValue(toStore, plan.movedFrom)).catch(() => false)
  // Consolidation marker (TODO #11 backup-integrity): record that this device's
  // own core already carries this event version, so runPersonalConsolidation
  // won't redundantly re-publish events we authored. Only mark when the append
  // actually succeeded so writes before writable are flushed later (TODO #191).
  if (appendedPersonal && !(toStore.groups && toStore.groups.length)) {
    await db.put('consolidated:' + event.id, { updatedAt: toStore.updatedAt }).catch(() => {})
  }
  scheduleWidgetCacheRefresh()
  return event
}

// Is this event blocked from being mirrored into `groupId`? Blocked either by a
// global delete (gone everywhere) or by an unshare from this specific group.
// Decision logic in src/lib/eventTombstone.js (TODO #122).
async function isEventTombstoned (eventId, groupId) {
  const globalTombstone = await db.get(NS.deleted + eventId).catch(() => null)
  if (!groupId) return !!globalTombstone
  const scopedTombstone = globalTombstone
    ? null
    : await db.get(groupDeletedKey(groupId, eventId)).catch(() => null)
  return shouldBlockMirror({ globalTombstone, scopedTombstone })
}

// Lift the group-scoped unshare block for `eventId` in `groupId`, if this put is
// entitled to (TODO #141). Decision is pure (src/lib/eventTombstone.js); this
// just supplies the stored tombstone and the put's authored time.
//
// The event id is derived the same way the del branch derives it when WRITING
// the tombstone, so the key cleared here is exactly the key that exists on disk.
// Do not switch this to `value.id` on the assumption they agree: they do for
// every shape we ship, and there is a test pinning that, but the two are
// computed differently and only the writer's form is guaranteed to match.
async function clearScopedTombstoneOnReshare (groupId, eventId, putUpdatedAt) {
  const key = groupDeletedKey(groupId, eventId)
  const node = await db.get(key).catch(() => null)
  if (!shouldClearScopedTombstone({ tombstone: node?.value, putUpdatedAt })) return
  await db.del(key).catch(() => {})
  console.log('[#141] re-share cleared the scoped unshare tombstone for', eventId, 'in', groupId)
}

// Remove `groupId` from a local event's groups[]. Deletes the row only once no
// groups remain — the event has then left every group it was shared into. Used
// by the group-scoped del branch in apply() so moving an event between groups
// stops destroying it (TODO #122).
async function unshareEventFromGroup (eventKey, groupId) {
  const node = await db.get(eventKey).catch(() => null)
  const ev = node?.value
  if (!ev) return
  const remaining = remainingGroupsAfterUnshare(ev.groups, groupId)
  if (remaining.length > 0) {
    await db.put(eventKey, { ...ev, groups: remaining }).catch(() => {})
    return
  }
  // Last group gone. Mirror deleteFromLocal's cleanup for a now-orphaned event.
  await db.del(eventKey).catch(() => {})
  scheduleWidgetCacheRefresh()
}

async function deleteEvent (date, id) {
  pokePersonal()
  // Read the event first so we can decide whether to wipe reminders. Series
  // reminders live at the series-root key (TODO #82 Phase 1) and must
  // outlive any single-occurrence delete; only one-off events own their
  // reminders key.
  const node = await db.get(NS.events + date + ':' + id).catch(() => null)
  const ev = node?.value
  await db.del(NS.events + date + ':' + id)
  if (!ev?.recurrenceId) {
    await db.del('reminders:' + id).catch(() => {})
  }
  await db.del(NS.privateNotes + id).catch(() => {})
  await _deleteAllRsvps(id).catch(() => {})
  // Tombstone guards against mirror-replay resurrection. localDeleteEvent
  // already writes one for non-creator deletes; this path covers creator
  // deletes and shadow deletes where the del op never passes through the
  // remote-apply branch that writes the tombstone downstream.
  const ts = Date.now()
  await db.put(NS.deleted + id, { date, ts }).catch(() => {})
  if (await personalBaseDeleteEvent(date, id).catch(() => false)) {
    await db.put('cons:del:' + id, { ts }).catch(() => {})
  }
  scheduleWidgetCacheRefresh()
}

async function deleteEventSeries (recurrenceId) {
  const toDelete = []
  for await (const { key, value } of db.createReadStream({ gt: NS.events, lt: NS.events + '\xff' })) {
    if (value.recurrenceId === recurrenceId) toDelete.push({ key, id: value.id, date: value.date })
  }
  for (const { key, id, date } of toDelete) {
    await db.del(key)
    await db.del(NS.privateNotes + id).catch(() => {})
    await _deleteAllRsvps(id).catch(() => {})
    const ts = Date.now()
    await db.put(NS.deleted + id, { date, ts }).catch(() => {})
    if (await personalBaseDeleteEvent(date, id).catch(() => false)) {
      await db.put('cons:del:' + id, { ts }).catch(() => {})
    }
  }
  // Series-level reminders cleanup (one entry per series under the root id).
  await db.del('reminders:' + recurrenceId).catch(() => {})
  pokePersonal()
  scheduleWidgetCacheRefresh()
}

// ── Widget cache refresh ─────────────────────────────────────────────────────
// Debounced; coalesces bursts from sync mirror loops. RN receives the payload
// via IPC event and writes it to the native widget cache location.
let _widgetRefreshTimer = null
function scheduleWidgetCacheRefresh () {
  // Whatever changes the widgets can change a reminder too.
  scheduleReminderRefresh()
  if (_widgetRefreshTimer) return
  _widgetRefreshTimer = setTimeout(() => {
    _widgetRefreshTimer = null
    refreshWidgetCache().catch(e => console.error('widget cache refresh:', e.message))
  }, 500)
}

// The cache is a window of days starting with today, so it goes stale the
// moment the date turns. The widgets pick the right day out of it themselves,
// which covers a device whose app is not running, but a long-lived process
// (Android keeps the worklet alive behind a foreground service) would otherwise
// hold a window that begins in the past and shortens every day. Rebuild it as
// the day turns.
let _widgetMidnightTimer = null
function scheduleWidgetMidnightRefresh () {
  if (_widgetMidnightTimer) clearTimeout(_widgetMidnightTimer)
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 30)
  // Always under a day, so nowhere near setTimeout's 2^31-1 ms ceiling.
  _widgetMidnightTimer = setTimeout(() => {
    _widgetMidnightTimer = null
    refreshWidgetCache().catch(e => console.error('widget midnight refresh:', e.message))
  }, Math.max(1000, next.getTime() - now.getTime()))
  if (_widgetMidnightTimer.unref) _widgetMidnightTimer.unref()
}

async function refreshWidgetCache () {
  if (!db) return null
  scheduleWidgetMidnightRefresh()
  const profile = await getProfile().catch(() => null)
  const ownedGroupIds = await listOwnedGroupIds(profile?.id).catch(() => new Set())
  const payload = await computeTodayCache(db, {
    profileId: profile?.id,
    isInvitedToEvent,
    ownedGroupIds,
    use24h: profile?.use24h,
    widgetShowUpcoming: profile?.widgetShowUpcoming,
    visibility: await getCalendarVisibility().catch(() => null),
    webEvents: await listWebEvents().catch(e => { console.warn('widget web calendars:', e.message); return [] }),
  })
  send({ type: 'event', event: 'widgetCache', data: payload })
  scheduleMorningDigest().catch(e => console.warn('morning digest refresh:', e.message))
  return payload
}

// ── Morning digest ───────────────────────────────────────────────────────────
// Daily notification at user-chosen hour (default 9 AM). Pre-schedules the
// next 3 occurrences so users who ignore the app for a few days still get
// reminded to foreground — which is what actually wakes Hyperswarm and
// replicates pending group changes from peers.
const DIGEST_LOOKAHEAD_DAYS = 3

function _nthMorningMs (nowMs, n, hour, minute) {
  const d = new Date(nowMs)
  d.setHours(hour, minute, 0, 0)
  if (d.getTime() <= nowMs) d.setDate(d.getDate() + 1)
  d.setDate(d.getDate() + n)
  return d.getTime()
}

function _isoDate (ms) {
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return y + '-' + m + '-' + day
}

function _formatTime (start) {
  const parts = (start ?? '').split(':')
  const h = Number(parts[0])
  const m = Number(parts[1])
  if (isNaN(h)) return ''
  const h12 = ((h + 11) % 12) + 1
  const ampm = h >= 12 ? 'pm' : 'am'
  const mStr = m === 0 ? '' : ':' + String(m).padStart(2, '0')
  return h12 + mStr + ampm
}

function _buildDigestBody (events) {
  if (!events || events.length === 0) {
    return 'No events today — tap to check for updates'
  }
  const sorted = events.slice().sort((a, b) => {
    if (a.allDay && !b.allDay) return -1
    if (!a.allDay && b.allDay) return 1
    return (a.start ?? '').localeCompare(b.start ?? '')
  })
  const previews = sorted.slice(0, 2).map(ev => {
    if (ev.allDay) return ev.title
    const t = _formatTime(ev.start)
    return t ? (t + ' ' + ev.title) : ev.title
  })
  const count = events.length
  const head = count === 1 ? '1 event today' : (count + ' events today')
  return head + ' — ' + previews.join(', ')
}

async function scheduleMorningDigest () {
  if (!db) return
  const profile = await getProfile().catch(() => null)
  // Don't schedule until onboarding is complete — avoids nagging users
  // who haven't finished setup yet.
  if (!profile?.onboardingComplete) return
  const enabled = profile?.digestEnabled !== false
  if (!enabled) {
    send({ type: 'event', event: 'cancelMorningDigest', data: null })
    return
  }
  const hour = Number.isFinite(Number(profile?.digestHour)) ? Number(profile.digestHour) : 9
  const minute = Number.isFinite(Number(profile?.digestMinute)) ? Number(profile.digestMinute) : 0
  const now = Date.now()
  const webEvents = await listWebEvents({ withReminders: true }).catch(() => [])
  const items = []
  for (let i = 0; i < DIGEST_LOOKAHEAD_DAYS; i++) {
    const fireAt = _nthMorningMs(now, i, hour, minute)
    const dateStr = _isoDate(fireAt)
    const events = await listEvents({ from: dateStr, to: dateStr }).catch(() => [])
    const visible = events.filter(e => !e.isShadow)
      .concat(webEvents.filter(e => e.date <= dateStr && (e.endDate || e.date) >= dateStr))
    items.push({
      slot: i,
      fireAt,
      title: 'Good morning',
      body: _buildDigestBody(visible),
    })
  }
  send({ type: 'event', event: 'scheduleMorningDigest', data: items })
}

// ── RSVP storage & sync ───────────────────────────────────────────────────────

async function getRsvp (eventId, memberId) {
  const node = await db.get(NS.rsvp + eventId + ':' + memberId).catch(() => null)
  return node?.value ?? null
}

async function listRsvps (eventId) {
  const out = []
  for await (const { value } of db.createReadStream({
    gt: NS.rsvp + eventId + ':',
    lt: NS.rsvp + eventId + ':\xff',
  })) out.push(value)
  return out
}

async function listMyRsvps () {
  // Return Map-like object of { eventId: status } for the current profile
  const profile = await getProfile()
  const myId = profile?.id
  if (!myId) return {}
  const out = {}
  for await (const { value } of db.createReadStream({ gt: NS.rsvp, lt: NS.rsvp + '\xff' })) {
    if (value.memberId === myId) out[value.eventId] = value.status
  }
  return out
}

async function putRsvp (eventId, memberId, status, groupIds = []) {
  const record = { eventId, memberId, status, updatedAt: Date.now() }
  await db.put(NS.rsvp + eventId + ':' + memberId, record)
  scheduleReminderRefresh()
  // Broadcast to each group so all group members can see the response
  for (const gid of groupIds) {
    const base = bases.get(gid)
    if (!base) continue
    try {
      await appendOrHold(gid, base, { op: 'put', type: 'rsvp', key: NS.rsvp + eventId + ':' + memberId, value: record })
    } catch(e) { console.warn('[RSVP-SYNC-ERR]', e?.message) }
  }
  return record
}

async function _deleteAllRsvps (eventId) {
  const keys = []
  for await (const { key } of db.createReadStream({
    gt: NS.rsvp + eventId + ':',
    lt: NS.rsvp + eventId + ':\xff',
  })) keys.push(key)
  for (const k of keys) await db.del(k).catch(() => {})
}

// Event id -> reminder, for events saved before reminders had rows of their own.
// Read once for all: computeUpcomingReminders asks for every event.
let _legacyReminders = null
function legacyReminders () {
  _legacyReminders ??= readLegacyReminders().catch(e => { _legacyReminders = null; throw e })
  return _legacyReminders
}

async function readLegacyReminders () {
  const out = new Map()
  for await (const { value } of db.createReadStream({ gt: NS.events, lt: NS.events + '\xff' })) {
    if (value?.reminder > 0) out.set(value.id, value.reminder)
  }
  return out
}

// `ev`: the event itself, when the caller has it.
async function getReminders (eventId, ev) {
  const id = reminderKeyId(eventId)
  const node = await db.get('reminders:' + id)
  if (node) return node.value
  // Pre-Phase-1 fallback: occurrences may have been written under their own
  // occurrence id (`{rootId}_r{N}`). Rescue once and migrate forward to the
  // series-root key.
  if (id !== eventId) {
    const legacy = await db.get('reminders:' + eventId)
    if (legacy) {
      await db.put('reminders:' + id, legacy.value).catch(() => {})
      return legacy.value
    }
  }
  // One-time migration: seed from legacy event.reminder field
  const legacyReminder = (ev ? ev.reminder : (await legacyReminders()).get(eventId)) ?? 0
  if (legacyReminder > 0) {
    const migrated = [legacyReminder]
    await db.put('reminders:' + id, migrated)
    return migrated
  }
  return []
}

async function putReminders (eventId, reminders) {
  const id = reminderKeyId(eventId)
  await db.put('reminders:' + id, reminders)
  scheduleReminderRefresh()
  const appended = await personalBaseAppendReminders(id, reminders).catch(() => false)
  pokePersonal()
  // Consolidation marker (backup-integrity): own records are already in our
  // core, so runPersonalConsolidation skips them. Only mark when the append
  // succeeded so writes before writable are flushed later (TODO #191).
  if (appended) {
    await db.put('cons:rem:' + id, { token: JSON.stringify(reminders) }).catch(() => {})
  }
}

// ── Setting reminders ────────────────────────────────────────────────────────
// The worklet works out the alerts after every change, its own and synced ones,
// and sends the shell the whole list. The shell sets what differs. No screen is
// needed for that: Android drops the WebView of an app in the background while
// this worklet keeps syncing (TODO #276).
const REMINDER_REFRESH_MS = 1000
let _reminderRefreshTimer = null
let _reminderRefresh = Promise.resolve()
let _remindersUntil = null

function scheduleReminderRefresh () {
  if (_reminderRefreshTimer) return
  _reminderRefreshTimer = setTimeout(() => {
    _reminderRefreshTimer = null
    refreshReminders().catch(e => console.warn('reminder refresh:', e.message))
  }, REMINDER_REFRESH_MS)
}

// One at a time, so an older list never follows a newer one.
function refreshReminders (tzName) {
  if (tzName) _uiTimeZone = tzName
  const run = _reminderRefresh.then(async () => {
    if (!db || _stopping) return
    await addDefaultReminders()
    // Everything up to here is in this list.
    clearTimeout(_reminderRefreshTimer)
    _reminderRefreshTimer = null
    const { alerts, until } = await upcomingReminders(alertLimit(_platform), _uiTimeZone)
    if (_stopping) return
    _remindersUntil = until
    send({ type: 'event', event: 'reminders', data: alerts })
  })
  _reminderRefresh = run.catch(() => {})
  return run
}

// Up to when reminders are set, or null when all of them are.
async function getRemindersUntil () {
  await _reminderRefresh
  return _remindersUntil
}

// Events that arrived from other members and get this device's default
// reminders. Added when the alerts are worked out, outside of apply(). Not on
// desktop: there they only go on events made on it, as Settings says.
const _arrivedEvents = new Map() // id -> event
function noteArrivedEvent (ev) {
  if (_platform === 'desktop' || !ev?.id || ev.isShadow) return
  _arrivedEvents.set(ev.id, ev)
}

async function addDefaultReminders () {
  if (!_arrivedEvents.size) return
  const arrived = [..._arrivedEvents.values()]
  _arrivedEvents.clear()
  const profile = await getProfile().catch(() => null)
  const reminders = defaultReminders(profile)
  if (!reminders.length) return
  const from = _isoDate(Date.now() - 2 * 24 * 3600 * 1000)
  for (const ev of arrived) {
    if (!(ev.date >= from) || (ev.creatorId && ev.creatorId === profile?.id)) continue
    if ((await getReminders(ev.id, ev)).length) continue
    // A row without reminders is a choice too: only an event without a row.
    const id = reminderKeyId(ev.id)
    if (await db.get('reminders:' + id)) continue
    await db.put('reminders:' + id, reminders)
    // Marked as published, so it stays on this device: sent to the linked ones it
    // could replace a reminder someone chose there.
    await db.put('cons:rem:' + id, { token: JSON.stringify(reminders) })
  }
}

// The next K alerts across all events (TODO #82 Phase 2).
async function computeUpcomingReminders (K, tzName) {
  return (await upcomingReminders(K, tzName)).alerts
}

async function upcomingReminders (K, tzName) {
  const k = Number.isFinite(K) && K > 0 ? K : 50
  const profile = await getProfile().catch(() => null)
  const myId = profile?.id
  const now = Date.now()
  const triples = []

  const ownedGroupIds = new Set()
  if (myId) {
    for await (const { value: g } of db.createReadStream({ gt: NS.groups, lt: NS.groups + '\xff' })) {
      if (g?.id && g.ownerId === myId) ownedGroupIds.add(g.id)
    }
  }

  // Cache per-series reminders so a 500-occurrence run only reads them once.
  const reminderCache = new Map()
  async function remindersFor (ev) {
    const key = reminderKeyId(ev.id)
    if (reminderCache.has(key)) return reminderCache.get(key)
    const r = await getReminders(ev.id, ev).catch(() => [])
    reminderCache.set(key, r || [])
    return r || []
  }

  // Dedupe stale duplicate event keys by id, keeping the newest updatedAt.
  // Alerts never come after the day of the event, so older days are left out,
  // with two days to spare for time zones.
  const dedupedEvents = new Map()
  const fromDate = _isoDate(now - 2 * 24 * 3600 * 1000)
  for await (const { value: ev } of db.createReadStream({ gt: NS.events + fromDate, lt: NS.events + '\xff' })) {
    if (!ev || ev.isShadow) continue
    if (!isInvitedToEvent(ev, myId, ownedGroupIds)) continue
    const prev = dedupedEvents.get(ev.id)
    if (!prev || (ev.updatedAt ?? 0) >= (prev.updatedAt ?? 0)) {
      dedupedEvents.set(ev.id, ev)
    }
  }

  for (const ev of dedupedEvents.values()) {
    if (myId) {
      const rsvpNode = await db.get(NS.rsvp + ev.id + ':' + myId).catch(() => null)
      if (rsvpNode?.value?.status === 'declined') continue
    }

    const reminders = await remindersFor(ev)
    for (const r of reminders) {
      const fireAt = computeReminderFireTime(ev, r, tzName)
      if (fireAt && fireAt > now) {
        triples.push({
          eventId: ev.id,
          fireAt,
          title:   ev.title,
          body:    buildReminderBody(ev, r),
          tab:     'calendar',
        })
      }
    }

    const startMs = computeStartFireTime(ev, tzName)
    if (startMs && startMs > now) {
      triples.push({
        eventId: ev.id,
        fireAt:  startMs,
        title:   (ev.title || 'Event') + ' is starting now',
        body:    buildStartBody(ev),
        tab:     'calendar',
      })
    }
  }

  if (tzName) _uiTimeZone = tzName
  const webEvents = await listWebEvents({ withReminders: true })
    .catch(e => { console.warn('web calendar reminders:', e.message); return [] })
  // One more than fits, to see whether there are more.
  const web = webEvents.length
    ? webCalendarAlerts(webEvents, defaultReminders(profile), now, tzName, webAlertLimit(k) + 1)
    : []
  return planAlerts(triples, web, k)
}

// Holidays the app adds by itself for a new year (TODO #278). Unlike a save by
// the user, this leaves alone what is stored or was deleted, here or on a linked
// device. Returns the ones that were added.
async function addHolidays (events) {
  const added = []
  for (const ev of events) {
    const key = NS.events + ev.date + ':' + ev.id
    if (await db.get(key) || await db.get(NS.deleted + ev.id)) continue
    await db.put(key, ev)
    added.push(ev)
  }
  if (added.length) scheduleWidgetCacheRefresh()
  return added
}

async function localDeleteEvent (date, id) {
  await db.del(NS.events + date + ':' + id)
  await db.put(NS.deleted + id, { date, ts: Date.now() })
  scheduleWidgetCacheRefresh()
}

async function pruneExpiredTombstones () {
  const cutoff = Date.now() - TOMBSTONE_TTL_MS
  const stale = []
  try {
    for await (const { key, value } of db.createReadStream({ gt: NS.deleted, lt: NS.deleted + '\xff' })) {
      const ts = value?.ts
      if (typeof ts !== 'number' || ts < cutoff) stale.push(key)
    }
    for (const key of stale) {
      await db.del(key).catch(() => {})
    }
    if (stale.length > 0) console.log('[TOMBSTONE_PRUNE] dropped', stale.length, 'expired tombstones')
  } catch (e) {
    console.warn('[TOMBSTONE_PRUNE] error:', e.message)
  }
}

// Phase 1 read-both shim for TODO #70. When a Phase 2+ peer writes split ops
// (`type: 'groupMembers'`), the members list lives in `groupMembers:{id}` and
// the `groups:{id}` record holds metadata only. Rehydrate to the unified shape
// so every existing `group.members` reader keeps working.
async function rehydrateGroupMembers (groupValue) {
  if (!groupValue?.id) return groupValue
  const gm = await db.get(NS.groupMembers + groupValue.id).catch(() => null)
  if (gm?.value?.members) return { ...groupValue, members: gm.value.members }
  return groupValue
}

async function getGroup (id) {
  const node = await db.get(NS.groups + id)
  const g = await rehydrateGroupMembers(node?.value ?? null)
  // Carry sync health here too, not only on listGroups (#155). The UI refreshes
  // a single group through this call on every sync event, and a record without
  // the field silently wiped the warning from a group that had it. Caught by a
  // probe on the TCL: the value arrived, then vanished on the next update.
  if (g && g.id) g.syncHealth = await syncHealthFor(g.id, g).catch(() => null)
  // Same wipe hazard as syncHealth above, same fix: getGroup is what the UI
  // re-reads on every sync event, so anything listGroups attaches has to be
  // attached here too or it vanishes on the next update (#155, #159).
  if (g && g.id) {
    g.indexers = indexerInfoFor(g.id)
    g.rollout = await rolloutStatusFor(g.id, g).catch(() => null)
    g.recovery = await recoveryStateFor(g.id).catch(() => null)
    if (g.recovery) g.recoveryVia = await recoveryViaFor(g.id)
    g.calendarHealth = classifyCalendarHealth({
      group: g,
      indexers: g.indexers,
      syncHealth: g.syncHealth,
      writable: bases.get(g.id)?.writable ?? null,
    })
  }
  return g
}

async function debugGroup (id) {
  const localNode = await db.get(NS.groups + id).catch(() => null)
  const local = localNode?.value
    ? { m: (localNode.value.members ?? []).map(m => m.name), r: (localNode.value.removedMembers ?? []).map(m => m.name || m.id) }
    : null
  const base = bases.get(id)
  if (!base) return { l: local, v: null, b: false }
  let viewData = null
  try {
    const vNode = await base.view.get(NS.groups + id)
    if (vNode?.value) {
      viewData = { m: (vNode.value.members ?? []).map(m => m.name), r: (vNode.value.removedMembers ?? []).map(m => m.name || m.id) }
    }
  } catch (e) { viewData = { err: e.message } }
  // Who signs, and how much of each writer this device holds (#159). A signer
  // only acks once every signer's announced length is downloaded
  // (autobase/lib/linearizer.js), so a writer whose `available` trails its
  // `length` is what a stalled signed count points at.
  let writers = null
  try {
    const hex = k => b4a.toString(k, 'hex').slice(0, 12)
    const signers = new Set((base.linearizer?.indexers ?? []).map(w => hex(w.core.key)))
    writers = [...(base.activeWriters ?? [])].map(w => ({
      k: hex(w.core.key), signer: signers.has(hex(w.core.key)),
      len: w.length, avail: w.available, core: w.core.length,
      live: isWriterLive(id, b4a.toString(w.core.key, 'hex')),
      direct: _liveWriters.has(id + ':' + b4a.toString(w.core.key, 'hex')),
    }))
  } catch (e) { writers = { err: e.message } }
  // Every writer this device counts as online, and how: directly connected,
  // or seen through another member and how long ago (liveness.js). activeWriters
  // above only lists writers with unsigned entries, so it misses idle members.
  const liveness = []
  try {
    const now = Date.now()
    const keys = new Set()
    for (const k of _liveWriters.keys()) if (k.startsWith(id + ':')) keys.add(k.slice(id.length + 1))
    for (const k of (_relayedLive.get(id) ?? new Map()).keys()) keys.add(k)
    for (const k of keys) {
      const seenAt = _relayedLive.get(id)?.get(k)
      liveness.push({
        k: k.slice(0, 12), live: isWriterLive(id, k, now),
        direct: _liveWriters.has(id + ':' + k),
        relayedAgeMs: seenAt === undefined ? null : now - seenAt,
      })
    }
  } catch (e) {}
  return {
    l: local, v: viewData, b: true, liveness,
    me: b4a.toString(base.local.key, 'hex').slice(0, 12),
    total: base.length, signed: base.indexedLength, writers,
    // This device's own signing state, as Autobase holds it: whether it acts
    // as a signer, whether its apply state was built as one, whether its ack
    // timer runs, and how many signers the SIGNED system declares.
    self: {
      isIndexer: !!base.isIndexer,
      localIndexer: !!base._applyState?.localIndexer,
      ackTimer: !!base._ackTimer,
      ff: typeof base.isFastForwarding === 'function' ? base.isFastForwarding() : null,
      signedSigners: base.core?.manifest?.signers?.length ?? null,
      // An ack in flight sets _acking; if it never clears, every later ack is
      // skipped (autobase index.js ack()).
      acking: !!base._acking,
      appending: base._appending != null,
      heads: base.linearizer ? base.linearizer.heads.size : null,
      shouldAck: base.linearizer && base.localWriter ? base.linearizer.shouldAck(base.localWriter) : null,
    },
  }
}

async function listGroups () {
  const groups = []
  for await (const { value } of db.createReadStream({ gt: NS.groups, lt: NS.groups + '\xff' })) {
    // Tombstoned by a group-migration marker — user-invisible; the new group
    // record (keyed by migratedFrom ↔ this id) carries all live state.
    if (value?.migratedTo) continue
    // Tombstoned by removeBrokenGroup — user forgot this group. Force-stop may
    // have lost the `db.del(NS.groups + id)` write before it fsynced, so the
    // record can re-appear on disk. Filter here so the UI never sees it even
    // if the startup cleanup hasn't run yet. Lazy cleanup: if we find a stray
    // record, kick off a delete in the background.
    if (value?.id && await isForgottenGroup(value.id)) {
      deleteGroup(value.id).catch(() => {})
      continue
    }
    // Owner-authored deletion tombstone (apply() sets `deleted` on the view
    // record, which then mirrors back into the local record). deleteGroup()
    // purges the local row, but mirrorToLocal replays the tombstoned view row
    // straight back, so the record legitimately exists here with deleted:true.
    // Without this filter the group stays visible forever on every device that
    // wasn't the one that deleted it. Lazy cleanup as above.
    if (value?.deleted) {
      if (value.id) deleteGroup(value.id).catch(() => {})
      continue
    }
    // Husk record: a linked-device seed that never received the group's
    // metadata (no name, no owner) and whose personalGroups pointer is gone —
    // the sibling deleted the group, and the `del groupMembership` handler only
    // purges locally when we were kicked, never when the owner deleted it. The
    // UI renders one row per record, so a nameless husk shows as a blank row.
    // With the pointer still there, the calendar's own record is on its way: a
    // linked device stores the seed first (TODO #297).
    if (value?.id && !value.name && !value.ownerId) {
      if (await db.get('personalGroups:' + value.id).catch(() => null)) continue
      console.log('[groups] dropping husk group record (no name/owner):', value.id)
      deleteGroup(value.id).catch(() => {})
      continue
    }
    const hydrated = await rehydrateGroupMembers(value)
    // TODO #124: tag encrypted-but-keyless groups so the UI can warn. Such a
    // device never meets a keyed peer (it is on the raw-groupKey topic while
    // they are on the domain-separated one), so it will never sync and every
    // invite it mints omits `enc=`, breaking whoever accepts it. Nothing else
    // tells the user, and the only cure is a fresh invite from a keyed member.
    const keyless = await keylessGroupStatus(value.id).catch(() => null)
    if (keyless?.damaged) hydrated.keyless = { certainty: keyless.certainty, reason: keyless.reason }
    // #155: when did this calendar last exchange anything, and does that look
    // wrong? 'unknown' for groups that predate the feature, so updating does not
    // greet everyone with a wall of false alarms.
    hydrated.syncHealth = await syncHealthFor(value.id, hydrated).catch(() => null)
    // #159: how many devices can sign, and are we clear to change that yet.
    hydrated.indexers = indexerInfoFor(value.id)
    hydrated.rollout = await rolloutStatusFor(value.id, hydrated).catch(() => null)
    // #176: a calendar brought back by the recovery phrase, not yet let in.
    // Always set, null when there is nothing to say, so the UI can tell an
    // enriched record from a raw one (mergeGroupState).
    hydrated.recovery = await recoveryStateFor(value.id).catch(() => null)
    if (hydrated.recovery) hydrated.recoveryVia = await recoveryViaFor(value.id)
    hydrated.calendarHealth = classifyCalendarHealth({
      group: hydrated,
      indexers: hydrated.indexers,
      syncHealth: hydrated.syncHealth,
      writable: bases.get(value.id)?.writable ?? null,
    })
    groups.push(hydrated)
  }
  return groups
}

async function putGroup (group) {
  await putGroupRecord(group.id, { ...group, updatedAt: Date.now() }, 'putGroup')
  return group
}

// THE choke point for local group-record writes (TODO #123). Four separate call
// sites were each found dropping the local-only encryptionKey, and chasing them
// one at a time is a losing game: the loss is silent, and by the time a user
// notices, the evidence (which write did it) is long gone. So instead of trusting
// every caller, funnel every write through here and make the drop structurally
// impossible.
//
// `tag` identifies the caller purely so the warning below names the culprit if
// this ever fires in the wild — the reported symptom was never reproduced across
// six scenarios, so a live log line may be the only way it is ever identified.
// Record that this group exchanged something with another device (#155). A
// shared calendar going quiet used to be completely invisible: a five-member
// group stopped syncing in the field and the app said nothing, so the user
// rebuilt the group by hand and re-invited everyone. Written from the apply
// loop's remote branch, i.e. only when data genuinely arrived from someone
// else, and throttled - the loop sees remote nodes in bursts and a write per
// node is the amplification pattern that has bitten this codebase before.
const _lastSyncStamp = new Map()
function stampGroupSync (groupId) {
  if (!groupId || !db) return
  const now = Date.now()
  if (!shouldStampSync(_lastSyncStamp.get(groupId), now)) return
  _lastSyncStamp.set(groupId, now)
  db.put('lastSync:' + groupId, { ts: now }).catch(() => {})
}

// Health of one group, for the UI. Kept out of the pure classifier so the
// decision stays testable without a database.
async function syncHealthFor (groupId, group) {
  const last = await db.get('lastSync:' + groupId).catch(() => null)
  const join = await db.get('joinedAt:' + groupId).catch(() => null)
  const watch = await db.get('syncWatchSince').catch(() => null)
  return classifySyncHealth({
    lastSyncAt: last?.value?.ts ?? null,
    joinedAt: join?.value?.ts ?? group?.joinedAt ?? null,
    watchSince: watch?.value?.ts ?? null,
    memberCount: Array.isArray(group?.members) ? group.members.length : null,
    now: Date.now(),
  })
}

// How many devices can sign for this group, and how many of them must be online
// at once for anything to be finalised (#159). Read straight from the live
// Autobase rather than stored, so it is never stale.
//
// This exists to be REPORTED. Until now the only way to learn a group's indexer
// count was to pull the database off a device and open it by hand, which is how
// the 7-indexers-for-5-members figure was found. Surfacing it means the spread
// across real installs is visible before the rollout commits to anything, and
// visible again afterwards to show the repair working.
function indexerInfoFor (groupId) {
  const base = bases.get(groupId)
  if (!base) return null
  const count = base.linearizer?.indexers?.length ?? base.system?.indexers?.length ?? 0
  if (!count) return null
  // How far the SIGNED history trails reality. This is the symptom people
  // actually live with, and it is not the same axis as canLose below.
  //
  // The first version of this notice keyed only on canLose === 0, which meant it
  // appeared on two-device calendars and stayed silent on everything larger -
  // including Tim's 5-member calendar sitting at 2,825 of 69,269 signed. The
  // worst-affected calendar said nothing, which defeats the point of surfacing
  // it at all. canLose measures tolerance to PERMANENT loss; `behindPct`
  // measures whether quorum is being reached day to day. A big group scores fine
  // on the first and terribly on the second.
  const total = base.length ?? 0
  const signed = base.indexedLength ?? 0
  const behind = Math.max(0, total - signed)
  return {
    count,
    majority: Math.floor(count / 2) + 1,
    // Spare capacity: how many signers can be permanently lost and still reach
    // a majority. Zero means the next device lost takes the group with it, and
    // there is no way back from that (harness scenarios C, D and H).
    canLose: count - (Math.floor(count / 2) + 1),
    total,
    signed,
    behind,
    behindPct: total > 0 ? Math.round((behind / total) * 100) : 0,
    // What the signer policy last decided on this device. Lets the
    // rollout be read off a device the same way the counts above are.
    policy: _indexerPolicyLast.get(groupId)?.reason ?? null,
  }
}

// Has every member of this group been seen on a build that reads the `indexer`
// field? Nothing acts on this yet — it is the gate a later release will consult
// before it starts WRITING the field, and it is reported now so the wait is
// visible rather than guessed at.
// Reads the device records; the decision itself lives in src/lib/rolloutGate.js
// so it can be tested without a database. Same split as syncHealth.js.
async function rolloutStatusFor (groupId, group) {
  const devices = []
  for await (const { value } of db.createReadStream({
    gt: 'deviceVersion:' + groupId + ':', lt: 'deviceVersion:' + groupId + ':\xff'
  })) {
    if (value) devices.push({ memberId: value.memberId, v: value.v })
  }
  return classifyRollout(group?.members, devices, PROTOCOL_VERSION)
}

// Writers that have announced on a connection that is still open, counted per
// connection so a device reachable twice stays live until both close. This is
// the signer policy's "online right now" test (indexerPolicy.js rule 3).
const _liveWriters = new Map()
function markWriterLive (groupId, writerKey, connSet) {
  const k = groupId + ':' + writerKey
  if (connSet.has(k)) return
  connSet.add(k)
  _liveWriters.set(k, (_liveWriters.get(k) || 0) + 1)
}
function releaseLiveWriters (connSet) {
  for (const k of connSet) {
    const n = (_liveWriters.get(k) || 1) - 1
    if (n > 0) _liveWriters.set(k, n)
    else _liveWriters.delete(k)
  }
  connSet.clear()
}

// Online through another member (src/lib/liveness.js). groupId -> Map(writer
// key -> seenAt). Filled from peers' `liveSeen` messages, read by
// isWriterLive, so the signer policy and the nudge treat a member reached only
// through someone else as online.
const _relayedLive = new Map()
// Which groups each open writer-announce channel shares with us, learned from
// the writers that announced on it. liveSeen only ever goes out for those, so
// a peer never learns about calendars it is not in.
const _channelWriters = new Map()   // msg -> connLiveWriters set
function isWriterLive (groupId, writerKey, now = Date.now()) {
  if (_liveWriters.has(groupId + ':' + writerKey)) return true
  const relayed = _relayedLive.get(groupId)
  return !!relayed && isRelayedLive(relayed, writerKey, now)
}
function receiveLiveSeen (liveSeen) {
  if (!liveSeen || typeof liveSeen !== 'object') return
  const now = Date.now()
  for (const [groupId, entries] of Object.entries(liveSeen)) {
    const base = bases.get(groupId)
    if (!base?.local?.key) continue
    let relayed = _relayedLive.get(groupId)
    if (!relayed) { relayed = new Map(); _relayedLive.set(groupId, relayed) }
    mergeLiveSeen(relayed, entries, b4a.toString(base.local.key, 'hex'), now)
  }
}
let _lastLiveShare = 0
function runLiveShareTick () {
  const now = Date.now()
  if (now - _lastLiveShare < SHARE_INTERVAL_MS) return
  _lastLiveShare = now
  for (const [msg, connSet] of _channelWriters) {
    const shared = new Set([...connSet].map(k => k.slice(0, k.indexOf(':'))).filter(id => sharedCalendars.has(activeChannels.get(msg), id)))
    const out = {}
    for (const groupId of shared) {
      const base = bases.get(groupId)
      if (!base?.local?.key) continue
      const direct = [b4a.toString(base.local.key, 'hex')]
      for (const k of _liveWriters.keys()) if (k.startsWith(groupId + ':')) direct.push(k.slice(groupId.length + 1))
      out[groupId] = buildLiveSeen(direct, _relayedLive.get(groupId) ?? new Map(), now)
    }
    if (!Object.keys(out).length) continue
    try { msg.send(Buffer.from(JSON.stringify({ liveSeen: out }))) } catch (e) {}
  }
}

// Grant a device write access to a group (TODO #159 release N+1). Every group
// addWriter goes through here so two rules hold everywhere:
//
// 1. A device that is already a writer is never re-granted. Older builds
//    re-appended a bare `{ addWriter }` on every reconnect, which Autobase reads
//    as "make it a signer" and which would quietly undo a demotion.
// 2. Once every member runs this release, new devices join as plain writers
//    (`indexer: false`) and the signer policy decides who signs. Until then,
//    and for a device whose version we have not heard, the grant is written
//    the old way so no peer can read it differently.
//
// Returns true when the device is a writer afterwards (or already was), so
// callers can record knownWriter exactly as before.
async function grantGroupWriter (base, groupId, writerKey, label) {
  if (!base || !isWriterKey(writerKey)) return false
  // Not loaded yet means "don't know", and the answer to "don't know" is to
  // wait: callers retry on the next announce. A restarted device used to
  // re-grant every writer here because the system was not open yet.
  if (!base.system) return false
  try {
    if (await base.system.get(b4a.from(writerKey, 'hex'))) return true
  } catch (e) {
    return false
  }
  const op = { addWriter: writerKey }
  if (await mayGrantPlainWriter(groupId, writerKey)) op.indexer = false
  return safeAppend(base, op, label)
}

async function mayGrantPlainWriter (groupId, writerKey) {
  try {
    const dv = await db.get('deviceVersion:' + groupId + ':' + writerKey).catch(() => null)
    if (!(Number(dv?.value?.v) >= PROTOCOL_VERSION)) return false
    const group = await getGroup(groupId).catch(() => null)
    const gate = group ? await rolloutStatusFor(groupId, group) : null
    return !!gate?.ready
  } catch (e) {
    return false
  }
}

// The signer policy (TODO #159 release N+1). Run by the owner's device, or by
// a stand-in signer once the owner has been away a week. Reads
// this device's view of the group, asks indexerPolicy.js what to change, and
// appends the result as ONE batch so the signer set never passes through two.
// Throttled per group: Autobase only moves the set once the batch is signed,
// and proposing again before that would act on a stale count, so a group waits
// 30 minutes after a proposal. With nothing proposed it looks again every two
// minutes, since the first look after a restart usually comes before any peer
// has reconnected.
const INDEXER_POLICY_AFTER_PROPOSAL_MS = 30 * 60 * 1000
const INDEXER_POLICY_IDLE_MS = 2 * 60 * 1000
const _indexerPolicyLast = new Map()   // groupId -> { at, reason, ops }
async function runIndexerPolicyTick () {
  if (!_identity) return
  const profile = await getProfile().catch(() => null)
  if (!profile?.id) return
  const myIdentity = b4a.toString(_identity.identityPublicKey, 'hex')
  const now = Date.now()
  for (const [groupId, base] of bases) {
    try {
      const prev = _indexerPolicyLast.get(groupId)
      if (prev && now - prev.at < (prev.ops ? INDEXER_POLICY_AFTER_PROPOSAL_MS : INDEXER_POLICY_IDLE_MS)) continue
      if (!base?.writable || _degradedBases.has(base)) continue
      const group = await getGroup(groupId).catch(() => null)
      if (!group) continue
      const isOwner = group.ownerId === profile.id
      const indexerList = base.linearizer?.indexers ?? base.system?.indexers ?? []
      const indexers = indexerList.map(i => b4a.toString(i.core?.key ?? i.key, 'hex'))
      if (!indexers.length) continue

      // A signer we hold no record for (the TCL specimen's retired bootstrap
      // key is one) gets its "last seen" from when this device started
      // watching, so it can be replaced DEAD_MS after this release, not never.
      const watchKey = 'indexerWatchSince:' + groupId
      let watch = (await db.get(watchKey).catch(() => null))?.value?.ts
      if (!watch) { watch = now; await db.put(watchKey, { ts: now }).catch(() => {}) }

      const writers = []
      for await (const { key, value } of db.createReadStream({
        gt: 'deviceVersion:' + groupId + ':', lt: 'deviceVersion:' + groupId + ':\xff'
      })) {
        const wk = key.slice(('deviceVersion:' + groupId + ':').length)
        const wi = await db.get('writerIdentity:' + groupId + ':' + wk).catch(() => null)
        writers.push({
          key: wk,
          memberId: value?.memberId ?? null,
          identity: wi?.value?.identityPublicKey ?? null,
          v: value?.v,
          firstSeen: value?.firstSeen,
          lastSeen: value?.ts,
          live: isWriterLive(groupId, wk, now),
        })
      }
      for (const k of indexers) {
        if (!writers.some(w => w.key === k)) writers.push({ key: k, lastSeen: watch, live: false })
      }

      // For a stand-in: when was any device of the owner's last heard from?
      // Never heard at all counts from when this device started watching.
      const ownerIdentity = (group.members ?? []).find(m => m.id === group.ownerId)?.identityPublicKey ?? null
      const ownerSeen = writers.filter(w => ownerIdentity && w.identity === ownerIdentity && Number.isFinite(w.lastSeen)).map(w => w.lastSeen)
      const ownerLastSeen = ownerSeen.length ? Math.max(...ownerSeen) : watch

      const gate = await rolloutStatusFor(groupId, group)
      const decision = decideIndexerChange({
        myKey: b4a.toString(base.local.key, 'hex'),
        myIdentity,
        isOwner,
        ownerIdentity,
        ownerLastSeen,
        gateReady: !!gate?.ready,
        minVersion: PROTOCOL_VERSION,
        indexers,
        writers,
        activeMemberIds: (group.members ?? []).map(m => m.id),
        now,
      })
      _indexerPolicyLast.set(groupId, { at: now, reason: decision.reason, ops: decision.ops.length })
      if (!decision.ops.length) continue
      console.log('[signers]', groupId, decision.reason, decision.ops.map(o => (o.indexer ? '+' : '-') + o.addWriter.slice(0, 12)).join(' '))
      await safeAppend(base, decision.ops, 'signer policy')
    } catch (e) {
      console.warn('[signers] policy error for', groupId, e?.message)
    }
  }
}

// Autobase stall with plain writers (#159). While one of three signers is
// offline, entries written by a device that does NOT sign are never signed:
// the two remaining signers each decide there is nothing to ack, and stay
// that way until a signer appends a real value (test/harness/indexer-nudge.js,
// 5 of 5 runs). Everyone still sees the entries, only signing waits. It never
// came up while every device signed, which is why it surfaced with #349.
//
// So a signer that sees the signed count stuck appends one tiny `nudge` entry.
// apply() has no branch for it on any build, so every peer treats it the same.
//
// When to nudge, each condition from a real failure:
// - signed has not moved for a minute and something is unsigned;
// - a NON-signer has written since this device last nudged. With three
//   signers a few ack entries always sit unsigned at the tip, so "something is
//   unsigned" alone fired every minute for as long as a signer was away (seen
//   on the emulator + TCL + Mac test, 2026-10-22). Plain-writer entries are
//   what stall, so they are what justifies a nudge;
// - this is the lowest-keyed signer among those online (isWriterLive, which
//   counts members seen through others), so two signers seldom both nudge.
//   It is only a tie-break. "Is a majority online" was dropped as a gate after
//   it blocked every nudge on devices whose signers reached each other only
//   through another member, before liveness could see past one hop.
const NUDGE_STALL_MS = 60 * 1000
const _nudgeWatch = new Map()   // groupId -> { signed, since, plainAtNudge }
async function runSignNudgeTick () {
  const now = Date.now()
  for (const [groupId, base] of bases) {
    try {
      if (!base?.writable || !base.isIndexer || _degradedBases.has(base)) { _nudgeWatch.delete(groupId); continue }
      const signed = base.indexedLength ?? 0
      const total = base.length ?? 0
      const w = _nudgeWatch.get(groupId) ?? { signed: -1, since: now, plainAtNudge: null }
      _nudgeWatch.set(groupId, w)
      if (w.signed !== signed || total <= signed) { w.signed = signed; w.since = now; continue }
      if (now - w.since < NUDGE_STALL_MS) continue

      const hex = k => b4a.toString(k, 'hex')
      const signers = (base.linearizer?.indexers ?? []).map(i => hex(i.core.key))
      let plain = 0
      for (const wr of (base.activeWriters ?? [])) if (!signers.includes(hex(wr.core.key))) plain += wr.length
      if (plain === 0 || plain === w.plainAtNudge) continue

      const me = hex(base.local.key)
      if (signers.some(k => k !== me && k < me && isWriterLive(groupId, k, now))) continue

      w.plainAtNudge = plain
      console.log('[signers] nudge', groupId, 'signed stuck at', signed, 'of', total)
      await safeAppend(base, { nudge: now }, 'sign nudge')
    } catch (e) {}
  }
}

// When this device started recording sync activity at all. Written once, ever.
// Without it every pre-existing group looks silent the moment the feature ships
// - old joinedAt, no lastSync yet - and gets accused of being broken on the
// first launch after updating. Caught on the TCL doing exactly that.
async function ensureSyncWatchSince () {
  const existing = await db.get('syncWatchSince').catch(() => null)
  if (existing?.value?.ts) return
  await db.put('syncWatchSince', { ts: Date.now() }).catch(() => {})
}

// Only these may create a calendar's record. Everything else updates one, and must
// not bring back a calendar this person just left: an apply() already under way
// when deleteGroup ran used to write it back from the view, without its key
// (TODO #217).
const CREATES_GROUP = new Set(['putGroup', 'restore', 'personalGroups-adopt', 'seedGroupsFromPair'])
const leftGroups = new Set() // left or deleted since this session started

async function putGroupRecord (groupId, value, tag) {
  if (CREATES_GROUP.has(tag)) leftGroups.delete(groupId)
  const key = NS.groups + groupId
  const existing = await db.get(key).catch(() => null)
  const resolved = resolveGroupEncryptionKey({
    priorKey: existing?.value?.encryptionKey,
    incomingKey: value?.encryptionKey,
  })
  if (resolved.blocked) {
    console.error('[groups] BLOCKED encryptionKey', resolved.reason, 'for', groupId, 'at', tag || 'unknown')
  }
  let next = resolved.key ? { ...value, encryptionKey: resolved.key } : value
  // TODO #124: one-way "this group is encrypted" latch. Rides the same choke
  // point as the key guard so it cannot be cleared by the view-derived writes
  // that lose the key. It is what lets a device that HAS lost the key still know
  // the group was encrypted, which is otherwise indistinguishable from a legacy
  // unencrypted group.
  const encrypted = resolveGroupEncryptedFlag({
    priorEncrypted:    existing?.value?.encrypted,
    priorKey:          existing?.value?.encryptionKey,
    incomingEncrypted: value?.encrypted,
    incomingKey:       value?.encryptionKey,
  })
  if (encrypted && !next.encrypted) next = { ...next, encrypted: true }
  // A calendar's own key never changes either.
  if (!CREATES_GROUP.has(tag) && existing?.value?.groupKey) next = { ...next, groupKey: existing.value.groupKey }
  // Checked right before the write, since deleteGroup may have run meanwhile.
  if (!CREATES_GROUP.has(tag) && (!existing?.value || leftGroups.has(groupId))) return next
  await db.put(key, next)
  pokeKeyring()
  return next
}

// Write a local record whose key came out of a read-stream rather than being
// built from a literal namespace (TODO #123).
//
// This is the structural half of the fix. putGroupRecord only guards writes that
// remember to call it, and a stream-keyed write has no reason to: at that point
// a group record is just another row, and `db.put(key, value)` is the obvious
// thing to type. That is exactly how resyncGroup's view merge destroyed keys for
// months while an audit of the namespace found nothing. Routing every
// stream-keyed write through here makes the KEY decide the writer, so a group
// record cannot be written raw even by a caller that never thought about groups.
async function putStreamedRecord (key, value, tag) {
  if (isGroupRecordKey(key)) return putGroupRecord(groupIdFromRecordKey(key), value, tag)
  return db.put(key, value)
}

// A group is joined for this long with no peer-supplied membership before the
// never-synced heuristic calls it damaged. Long enough that a group whose other
// members are simply offline is not accused; short enough to still be useful.
const KEYLESS_STALE_AFTER_MS = 24 * 60 * 60 * 1000

// TODO #124: is this local group encrypted-but-keyless, i.e. permanently unable
// to sync and quietly minting invites that break whoever accepts them?
// Decision is pure (src/lib/groupRecord.js); this just feeds it local state.
async function keylessGroupStatus (groupId) {
  const node = await db.get(NS.groups + groupId).catch(() => null)
  const g = node?.value
  if (!g) return { damaged: false, certainty: 'no', reason: 'no-record' }
  const joinNode = await db.get('joinedAt:' + groupId).catch(() => null)
  const profile = await getProfile().catch(() => null)
  return classifyKeylessGroup({
    encrypted:    g.encrypted,
    encryptionKey: g.encryptionKey,
    joinedAt:     joinNode?.value?.ts ?? g.joinedAt ?? null,
    // Resolved peers, not raw member count: a keyless invite-join always carries
    // self + the "Inviter" placeholder, so the raw count never falls to 1.
    peerCount:    resolvedPeerCount(g.members, profile?.id),
    now:          Date.now(),
    staleAfterMs: KEYLESS_STALE_AFTER_MS,
  })
}

// Repair path for a keyless member (TODO #124). The user pasted a fresh invite
// carrying `enc=` for a group this device ALREADY holds, keyless. joinGroup()
// cannot help: it early-returns on `bases.has(group.id)` because the group is
// present, just broken. reconcileGroupEncryptionKey does exactly the right
// thing instead - back-fill the key, close the base opened on the wrong topic,
// leave that topic and rejoin encrypted.
//
// Returns { repaired, reason } so the UI can say something honest either way.
async function repairKeylessGroupFromInvite (groupId, encryptionKey) {
  if (!groupId || !encryptionKey) return { repaired: false, reason: 'missing-args' }
  const node = await db.get(NS.groups + groupId).catch(() => null)
  if (!node?.value) return { repaired: false, reason: 'not-a-member' }
  if (node.value.encryptionKey) {
    return { repaired: false, reason: node.value.encryptionKey === encryptionKey ? 'already-keyed' : 'key-conflict' }
  }
  const ok = await reconcileGroupEncryptionKey(groupId, encryptionKey)
  if (ok) console.log('[groups] #124 repaired keyless group', groupId, 'from a fresh invite')
  return { repaired: !!ok, reason: ok ? 'repaired' : 'reconcile-failed' }
}

// Repair a group whose local record is missing the block-encryption key that the
// personal-base fan-out carries (the pre-fix damage from the strip described in
// putGroupRecord, and any device seeded from a keyless record). Back-fill
// the key, then — if the base was already opened unencrypted — tear it down
// locally and rejoin so it reopens on the correct encrypted swarm topic. This is
// a LOCAL repair only: no membership change is announced, so it must not call
// leaveGroup(), which would also drop the personal-base mirror.
async function reconcileGroupEncryptionKey (groupId, encryptionKey) {
  if (!groupId || !encryptionKey) return false
  const node = await db.get(NS.groups + groupId).catch(() => null)
  const local = node?.value
  if (!local || local.encryptionKey === encryptionKey) return false
  if (local.encryptionKey) {
    console.warn('[personal] encryptionKey conflict for', groupId, '— keeping local')
    return false
  }
  const repaired = { ...local, encryptionKey }
  await putGroupRecord(groupId, repaired, 'reconcileGroupEncryptionKey').catch(() => {})
  console.log('[personal] back-filled missing encryptionKey for', groupId)

  const base = bases.get(groupId)
  if (!base) return true
  // Opened unencrypted ⇒ it is announcing on the legacy raw-groupKey topic and
  // can never meet keyed peers. Close, leave the wrong topic, rejoin encrypted.
  try {
    await base.close()
    bases.delete(groupId)
    try {
      const staleTopic = groupSwarmTopic(local.groupKey, null)
      await swarm.leave(staleTopic).catch(() => {})
    } catch (e) { console.warn('[personal] stale topic leave failed:', groupId, e?.message) }
    await joinGroup(repaired)
    console.log('[personal] reopened', groupId, 'on the encrypted swarm topic')
  } catch (e) {
    console.error('[personal] encrypted reopen failed for', groupId, e?.message)
  }
  return true
}

// Mint a member invite from the AUTHORITATIVE local group record (#164).
//
// The builder used to be reachable only from the WebView, which holds a COPY of
// the group and can be missing the local-only `encryptionKey` — the key is
// stripped from every Autobase view record by design, so any UI object sourced
// from one lacks it. A link minted from such a copy has no `enc=`, and whoever
// accepts it joins keyless: wrong swarm topic, never syncs, and mints more
// broken invites (#124). Reported from the field 2026-08-08, where every member
// of an encrypted calendar was handing out exactly that.
//
// Reading the record here removes the whole class: this is the same row
// joinGroup opens the Autobase from, so if the link lacks `enc=` then the group
// genuinely is unencrypted.
//
// Refuses rather than mints a broken link when the record says the group is
// encrypted but holds no key — that device is the damaged one (the #124 latch),
// and a silent bad invite is how the damage spreads.
async function buildInviteFor (groupId, { reinvite = false } = {}) {
  if (!groupId) throw new Error('buildInvite: no groupId')
  const node = await db.get(NS.groups + groupId).catch(() => null)
  const group = node?.value
  if (!group) throw new Error('buildInvite: unknown group ' + groupId)
  if (group.encrypted && !group.encryptionKey) {
    const e = new Error('keyless')
    e.code = 'keyless'
    throw e
  }
  const profile = await getProfile().catch(() => null)
  const build = reinvite ? buildReinviteLink : buildInviteLink
  return build(group, profile?.id ?? 'unknown')
}

async function reinviteMember (groupId, memberId) {
  const group = await getGroup(groupId)
  if (!group) return
  // Move from removedMembers → pendingInvites locally for immediate UI responsiveness
  const memberRecord = (group.removedMembers ?? []).find(m => (m.id ?? m) === memberId)
  const removedMembers = (group.removedMembers ?? []).filter(m => (m.id ?? m) !== memberId)
  const pendingInvites = [...(group.pendingInvites ?? [])]
  if (memberRecord && !pendingInvites.some(m => (m.id ?? m) === memberId)) {
    pendingInvites.push(memberRecord)
  }
  const updated = { ...group, removedMembers, pendingInvites }
  await putGroupRecord(group.id, updated, 'reinviteMember').catch(() => {})
  // Clear all blockedWriter keys for this member locally
  for await (const { key, value } of db.createReadStream({ gt: 'blockedWriter:' + groupId + ':', lt: 'blockedWriter:' + groupId + ':ÿ' })) {
    if (value?.memberId === memberId) await db.del(key).catch(() => {})
  }
  // Phase 5: clear identity-level block locally for immediate UI parity with
  // the Autobase apply branch.
  if (memberRecord?.identityPublicKey) {
    await db.del('blockedIdentity:' + groupId + ':' + memberRecord.identityPublicKey).catch(() => {})
  }
  // Append dedicated Autobase op so all devices process the reinvite deterministically
  // (the local-only group update above would lose LWW against the removal record)
  await syncReinviteMember(groupId, memberId)
}

// The person opened a renewed invite. Their removal can still be on its way to a
// device that was off, so it counts from now that they joined (TODO #286).
async function clearBlockedFromGroup (groupId) {
  await db.del('blockedFromGroup:' + groupId).catch(() => {})
  if (await db.get('joinedAt:' + groupId).catch(() => null)) await db.put('joinedAt:' + groupId, { ts: Date.now() }).catch(() => {})
}

async function deleteGroup (id) {
  leftGroups.add(id)
  // Gone from this device: the calendar list backup marks it removed, so a
  // restore does not bring back a calendar the person left.
  await db.put('keyringLeft:' + id, { ts: Date.now() }).catch(() => {})
  pokeKeyring()
  await db.del(NS.groups + id)
  await db.del(NS.groupMembers + id).catch(() => {})
  await db.del('joinedAt:' + id).catch(() => {})
  await db.del('lastSync:' + id).catch(() => {})
  await db.del('viewCopied:' + id).catch(() => {})
  await db.del('plsHeld:' + id).catch(() => {})
  await db.del('writersNoted:' + id).catch(() => {})
  await db.del('putBack:' + id).catch(() => {})
  await db.del('ownerBefore:' + id).catch(() => {})
  _writersNoted.delete(id)
  _introduced.delete(id)
  _authors.delete(id)
  _copying.delete(id)
  _signing.delete(id)
  for (const prefix of ['unsent:', 'author:', 'refused:', 'refusedPast:']) {
    for await (const { key } of rowsUnder(prefix + id + ':')) await db.del(key).catch(() => {})
  }
  _lastSyncStamp.delete(id)
  // Clean up member records
  for await (const { key } of db.createReadStream({ gt: NS.members + id, lt: NS.members + id + '\xff' })) {
    await db.del(key)
  }
  // Purge this group's blind-seeder mirror rows so a deleted/forgotten group
  // can't leave orphaned `groupSeeder:{id}:*` rows behind (they'd surface a ghost
  // seeder for a group the user no longer has). This is the clean fix behind
  // PR #213's listBlindPeers/removeBlindPeer orphan workarounds.
  for await (const { key } of db.createReadStream({ gt: 'groupSeeder:' + id + ':', lt: 'groupSeeder:' + id + ':\xff' })) {
    await db.del(key).catch(() => {})
  }
  // Clean up events: remove this group from each event's groups array.
  // If an event belongs to no other groups, delete it entirely.
  for await (const { key, value } of db.createReadStream({ gt: NS.events, lt: NS.events + '\xff' })) {
    if (!value.groups?.includes(id)) continue
    const remaining = (value.groups ?? []).filter(gid => gid !== id)
    if (remaining.length === 0) {
      await db.del(key)
      const evId = value.id || eventIdFromKey(key)
      if (evId) {
        await db.del('reminders:' + evId).catch(() => {})
        await db.del(NS.privateNotes + evId).catch(() => {})
        await _deleteAllRsvps(evId).catch(() => {})
      }
    } else {
      await db.put(key, { ...value, groups: remaining, updatedAt: Date.now() })
    }
  }
  scheduleWidgetCacheRefresh()
}

// Mark a group as broken on the LOCAL record only — never synced via Autobase
// (since `brokenAt`/`brokenError` are local diagnostics, not group state). UI
// reads these to render the recovery banner in Group Settings.
async function markGroupBroken (groupId, error) {
  const cur = await db.get(NS.groups + groupId).catch(() => null)
  if (!cur?.value) return
  await putGroupRecord(groupId, {
    ...cur.value,
    brokenAt: Date.now(),
    brokenError: String(error?.message || error || 'unknown')
  }, 'markGroupBroken').catch(() => {})
}

async function clearGroupBroken (groupId) {
  const cur = await db.get(NS.groups + groupId).catch(() => null)
  if (!cur?.value) return
  if (cur.value.brokenAt == null && cur.value.brokenError == null) return
  const { brokenAt, brokenError, ...rest } = cur.value
  await putGroupRecord(groupId, rest, 'clearGroupBroken').catch(() => {})
}

// Durable tombstone preventing a removed broken group from being
// re-materialised by mirrorToLocal / foregroundSync / adopt on subsequent
// peer writes. Checked by every group-record writeback path.
async function isForgottenGroup (groupId) {
  const node = await db.get('forgottenGroup:' + groupId).catch(() => null)
  return !!node?.value
}

// User-initiated cleanup for a group whose base failed to open. Writes a
// tombstone first so any in-flight apply()/mirror can't race us and
// re-create the record. Leaves the swarm topic (if the groupKey is known)
// so we stop answering peer connections for it. Then closes the base if
// it somehow did open, wipes local DB state via deleteGroup, and clears
// the durable knownWriter index. Orphan namespace cores left behind in
// the corestore will be reclaimed by the next auditStorage sweep.
async function removeBrokenGroup (groupId) {
  const existing = await db.get(NS.groups + groupId).catch(() => null)
  const groupKey = existing?.value?.groupKey
  await db.put('forgottenGroup:' + groupId, { ts: Date.now() }).catch(() => {})
  if (groupKey) {
    try {
      const topic = groupSwarmTopic(groupKey, existing?.value?.encryptionKey)
      await swarm.leave(topic).catch(() => {})
    } catch (e) { console.warn('[REMOVE_BROKEN] swarm.leave:', e?.message) }
  }
  try { await leaveGroup(groupId) } catch (e) { console.warn('[REMOVE_BROKEN] leave:', e?.message) }
  try { await deleteGroup(groupId) } catch (e) { console.warn('[REMOVE_BROKEN] delete:', e?.message) }
  return { ok: true, groupId }
}

async function getGroupHealth (groupId) {
  const g = await getGroup(groupId).catch(() => null)
  if (!g) return { state: 'healthy', reason: 'not-found' }
  return g.calendarHealth || classifyCalendarHealth({
    group: g,
    indexers: g.indexers,
    syncHealth: g.syncHealth,
    writable: bases.get(groupId)?.writable ?? null,
  })
}

// #156: Rebuild this device's local Autobase copy for a group from peers.
// Moves the local corestore namespace to a fresh key, clears brokenAt/brokenError
// and re-joins using the stored groupKey (and encryptionKey if encrypted). Local
// mirrored events stay visible while peers re-sync and identity-match re-admits
// this device as a writer.
async function rebuildLocalGroup (groupId) {
  const node = await db.get(NS.groups + groupId).catch(() => null)
  const local = node?.value
  if (!local) throw new Error('rebuildLocalGroup: unknown group ' + groupId)
  if (!local.groupKey) throw new Error('rebuildLocalGroup: group has no groupKey')
  if (local.encrypted && !local.encryptionKey) {
    throw new Error('rebuildLocalGroup: group is missing its encryption key - paste a fresh invite link instead')
  }

  const oldBase = bases.get(groupId)
  if (oldBase) {
    try { await oldBase.close() } catch (e) { console.warn('[REBUILD] base close:', e?.message) }
    bases.delete(groupId)
  }
  if (swarm) {
    try {
      const topic = groupSwarmTopic(local.groupKey, local.encryptionKey)
      await swarm.leave(topic).catch(() => {})
    } catch (e) { console.warn('[REBUILD] swarm.leave:', e?.message) }
  }

  const freshNs = groupId + ':r' + Date.now()
  await db.put('localNamespace:' + groupId, { ns: freshNs, ts: Date.now() })

  const { brokenAt: _bAt, brokenError: _bErr, ...cleaned } = local
  await putGroupRecord(groupId, { ...cleaned, updatedAt: Date.now() }, 'rebuildLocalGroup')

  await joinGroup(cleaned)
  emitSync(groupId)
  console.log('[REBUILD] reopened', groupId, 'in fresh namespace', freshNs)
  return { ok: true, groupId, namespace: freshNs }
}

async function listMembers (groupId) {
  const members = []
  for await (const { value } of db.createReadStream({ gt: NS.members + groupId + ':', lt: NS.members + groupId + ':\xff' })) {
    members.push(value)
  }
  return members
}

async function putMember (groupId, member) {
  await db.put(NS.members + groupId + ':' + member.id, { ...member, groupId, updatedAt: Date.now() })
}

async function removeMember (groupId, memberId) {
  await db.del(NS.members + groupId + ':' + memberId)
  // Clear reinstated flag so future removedMembers propagation works
  await db.del('reinstated:' + groupId + ':' + memberId).catch(() => {})
}

// ── Sync ──────────────────────────────────────────────────────────────────────


// ── Writer handshake ─────────────────────────────────────────────────────────
// When peers connect over Hyperswarm, they exchange a single length-prefixed
// JSON message containing their Autobase writerKey and groupId(s).
// The owner reads this and calls addWriter — no separate Hypercore needed.
//
// Protocol: 4-byte big-endian length header + JSON body, sent once on connect.
//   { type: 'writerAnnounce', groupId, writerKey }

const pendingWriterAnnouncements = new Map() // groupId → Set of writerKey hex strings
const activeChannels = new Map() // active writer-announce message objects -> muxer of their connection

// Only devices that have a calendar too hear anything about it (TODO #275).
const introduceOn = new Map() // muxer -> function that introduces this device for one calendar
const sharedCalendars = createSharedCalendars({
  getStore: () => store,
  async onShared (mux, groupId) {
    try {
      await introduceOn.get(mux)?.(groupId)
      if (await db.get('deletedGroup:' + groupId)) _sendSeedLeave(_pairScanMuxes.get(mux), [groupId])
    } catch (e) { console.warn('[WRITER-ANNOUNCE] introduce error:', e?.message) }
  },
})
const channelsFor = (groupId) => [...activeChannels].filter(([, mux]) => sharedCalendars.has(mux, groupId))
function sendToGroup (groupId, buf) {
  for (const [ch] of channelsFor(groupId)) { try { ch.send(buf) } catch (e) {} }
}

// The person who leaves signs it, so that the owner knows it was them (TODO #296).
async function memberLeftNotice (groupId, memberId, mux) {
  const profile = await getProfile().catch(() => null)
  const signed = memberId === profile?.id && _identity?.identityKeyPair && signedLeave({
    groupId, memberId, connection: mux.stream.handshakeHash,
    identityKeyPair: _identity.identityKeyPair, old: oldIdProof(profile),
  })
  return Buffer.from(JSON.stringify(signed || { memberLeft: memberId, groupId }))
}
const activeChannelPubkeys = new Map() // writer-announce msg → authenticated remote pubkey hex (for seeder-targeted re-announce)
const seedEnrollChannels = new Map() // remote pubkey hex → seed-enroll send msg (member→seeder live enroll, #116 facet #3)
const pendingGroupDeletes = new Set() // groupIds deleted by owner, pending broadcast to late-connecting peers
const recentSeriesNotifs = new Map()  // recurrenceId:op → timeout handle; deduplicates recurring series notifications across apply() calls AND across groups
const recentDeleteNotifs = new Map()  // eventId → timeout handle; deduplicates cross-group delete notifications
const recentPutNotifs = new Map()     // eventId → timeout handle; deduplicates cross-group put notifications
const notifiedMemberJoins = new Map() // groupId → Set<memberId>; prevents duplicate member-join notifications across apply() replays
const pendingMemberLeaves = new Set()  // {groupId,memberId} JSON strings, pending broadcast to late-connecting peers
const notifiedRsvps = new Set()        // 'eventId:memberId:updatedAt' — prevents duplicate RSVP notifications across apply() replays
const rsvpCoalesce = new Map()         // eventId → { timeout, entries: [{ name, status }] } — debounces RSVP bursts

// De-dupe concurrent joinGroup(id) calls. The main startup loop and
// adoptGroupMigration's setTimeout cascade can race for the same group:
// both pass bases.has() before either reaches bases.set(), creating two
// Autobase instances over the same corestore namespace. The second write
// wins, but the first flight dangles awaiting base.ready() and can starve
// subsequent init() steps. Returning the in-flight promise keeps the
// post-joinGroup work on the single completion of the first call.
const _joinInFlight = new Map()

async function createGroup (name, metadata) {
  const profile = await getProfile()
  if (!profile?.id) throw new Error('createGroup: no profile')

  const groupId = makeGroupId()
  const groupStore = store.namespace(groupId)

  // Per-group block-encryption key — a random 32-byte secret, independent of
  // groupKey (which doubles as the swarm topic + Autobase bootstrap). Members
  // receive it via the invite's `enc` param; a blind seeder that holds only the
  // topic/bootstrap replicates ciphertext but can never derive it. Always-on for
  // new groups (proposal 2026-07-15-pearcal-seeder-port); legacy groups carry
  // none and open unencrypted.
  const encryptionKey = _hex32()

  // bootstrap=null mints a fresh Autobase key — that becomes the real groupKey.
  const base = newGuardedBase(groupStore, null, {
    valueEncoding: 'json',
    open: (s) => new Hyperbee(s.get('view'), { keyEncoding: 'utf-8', valueEncoding: 'json' }),
    apply: makeApply(groupId),
    ackInterval: 1000,
    wakeup: _wakeup,
    encryptionKey: b4a.from(encryptionKey, 'hex'),
  })
  // Without an 'error' listener Autobase calls crashSoon() on internal
  // failures (e.g., Hypercore "Truncation breaks prologue" during drain),
  // killing the bare runtime. The listener turns those into recoverable
  // events so the runtime stays alive and other groups keep working.
  base.on('error', e => console.error('[group] base error (createGroup):', groupId, e?.message))
  _groupIdOf.set(base, groupId)
  await base.ready()
  attachConflictListeners(base)
  const groupKey = b4a.toString(base.key, 'hex')
  const writerKey = b4a.toString(base.local.key, 'hex')

  const meta = metadata || {}
  const initials = (profile.name || '').trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2) || '?'
  const ownerMember = {
    id: profile.id,
    name: profile.name,
    avatar: profile.avatar ?? initials,
    publicKey: profile.publicKey,
    writerKey,
  }
  if (profile.identityPublicKey) ownerMember.identityPublicKey = profile.identityPublicKey

  const now = Date.now()
  const group = {
    id: groupId,
    name: (name || '').trim() || 'Group',
    color: meta.color,
    emoji: meta.emoji,
    icon: meta.icon,
    ownerId: profile.id,
    members: [ownerMember],
    groupKey,
    encryptionKey,
    removedMembers: [],
    joinedAt: now,
    updatedAt: now,
    lastOwnerActivityTs: now,
    lastPromoteTs: 0,
    promotionLog: [],
  }

  await putGroup(group)
  await putMember(groupId, ownerMember)
  await db.put('joinedAt:' + groupId, { ts: group.joinedAt })

  // Seed owner as writer + the group record into the Autobase view so
  // apply()'s non-null group check passes when joiners' broadcastSelf arrives.
  try {
    if (await safeAppend(base, { addWriter: writerKey })) {
      await db.put('knownWriter:' + groupId + ':' + writerKey, { ts: Date.now() }).catch(() => {})
    }
    await appendGroupWithAvatarSplit(base, group)
  } catch (e) {
    console.warn('[createGroup] seed error:', e.message)
  }

  await base.close()
  await joinGroup(group)
  // Back the new calendar up to every seeder this device is paired with, as
  // pairing does for the calendars already here, so the recovery phrase can
  // bring its events back too. In the background: it waits on the base.
  pairedSeederKeys().then(async (keys) => {
    for (const k of keys) await plsWriteRow(groupId, k, true).catch((e) => console.warn('[pls] add new group failed:', e?.message))
  }).catch(() => {})
  pokeKeyring()
  return group
}

// The store namespaces a group's cores can be in on this device.
async function groupNamespaces (groupId) {
  const ns = (await db.get('localNamespace:' + groupId).catch(() => null))?.value?.ns
  return ns ? [groupId, ns] : [groupId]
}

async function joinGroup (group) {
  if (bases.has(group.id)) return
  const inflight = _joinInFlight.get(group.id)
  if (inflight) return inflight
  const p = (async () => {
    try { return await _joinGroupImpl(group) }
    finally { _joinInFlight.delete(group.id) }
  })()
  _joinInFlight.set(group.id, p)
  return p
}

async function _joinGroupImpl (group) {
  if (bases.has(group.id)) return

  // Persist joinedAt as a dedicated key so it survives group record overwrites
  const joinedAtKey = 'joinedAt:' + group.id
  const existingJoin = await db.get(joinedAtKey).catch(() => null)
  if (!existingJoin) {
    const leave = (await db.get(LEFT_PREFIX + group.id).catch(() => null))?.value
    await db.put(joinedAtKey, { ts: joinTime(leave, group.joinedAt || Date.now()) })
  }

  console.log('Joining group swarm:', group.id)

  const profile = await getProfile()
  const isOwner = group.ownerId === profile?.id
  // A new writer key for every join, as for a link (lib/personalNamespace.js).
  // A device that created the group, or has any of it, keeps the key it has.
  const first = store.get({ key: b4a.from(group.groupKey, 'hex'), active: false })
  await first.ready()
  const isNew = !first.writable && first.length === 0
  await first.close()
  if (isNew) await db.put('localNamespace:' + group.id, { ns: group.id + ':j' + Date.now(), ts: Date.now() })
  const nsNode = await db.get('localNamespace:' + group.id).catch(() => null)
  const groupStore = store.namespace(nsNode?.value?.ns || group.id)

  // All peers (incl. restored owner) open the existing Autobase by groupKey.
  // For the real-first-time group-creator path, see createGroup() above.
  const bootstrap = b4a.from(group.groupKey, 'hex')

  // Encrypted groups (proposal 2026-07-15-pearcal-seeder-port) carry a
  // local-only encryptionKey; legacy groups have none and open unencrypted.
  // The key never enters the Autobase view (stripped in
  // appendGroupWithAvatarSplit) and is preserved across view→local mirrors —
  // it lives on the local group record, the personal-base fan-out, and the
  // member invite only, so a blind seeder can replicate ciphertext it can't read.
  const baseOpts = {
    valueEncoding: 'json',
    open: (s) => new Hyperbee(s.get('view'), { keyEncoding: 'utf-8', valueEncoding: 'json' }),
    apply: makeApply(group.id),
    ackInterval: 1000,
    wakeup: _wakeup,
  }
  if (group.encryptionKey) baseOpts.encryptionKey = b4a.from(group.encryptionKey, 'hex')

  const base = newGuardedBase(groupStore, bootstrap, baseOpts)
  // Without an 'error' listener Autobase calls crashSoon() on internal
  // failures (e.g., Hypercore "Truncation breaks prologue" during drain),
  // killing the bare runtime. The listener turns those into recoverable
  // events so the runtime stays alive and other groups keep working.
  // By then Autobase has closed the base, so the calendar says that it stopped
  // until it opens again.
  base.on('error', e => {
    console.error('[group] base error (joinGroup):', group.id, e?.message)
    if (bases.get(group.id) !== base) return // still opening: joinGroup's caller marks it
    markGroupBroken(group.id, e).then(() => emitSync(group.id, { groupChanged: true })).catch(() => {})
  })
  findCheckpointFromEnd(base)
  _groupIdOf.set(base, group.id)
  base.on('fast-forward', () => _writersNoted.delete(group.id))
  _copying.set(group.id, watchFastForward('viewCopied:' + group.id, base, fastForwarded => copyViewToLocal(group.id, base, fastForwarded)))

  // Join the group's swarm topic BEFORE awaiting base.ready(). Autobase.ready()
  // must read the bootstrap core's blocks; when a device lost them (wiped or
  // Storage-Reclaim-pruned indexer), ready() blocks until a peer serves them.
  // The swarm 'connection' handler wires up store.replicate(conn), so announcing
  // the topic here lets peers feed those blocks and ready() completes. Joining
  // only at the end of this function (see below) would deadlock a whole group:
  // every member stuck in ready() before ever announcing the topic, so no one
  // serves anyone. Idempotent with the later swarm.join (same topic).
  try {
    const earlyTopic = groupSwarmTopic(group.groupKey, group.encryptionKey)
    swarm.join(earlyTopic, { server: true, client: true })
  } catch (e) {
    console.warn('[group] early swarm.join failed:', group.id, e?.message)
  }

  // Watchdog for a join that never lands (TODO #119). Two failure modes produce
  // an identical, totally silent hang on the "Inviter" placeholder: the owner
  // refuses our writer-announce and we never surface it, or we never meet the
  // owner at all (e.g. an encrypted group whose members announce on a
  // domain-separated topic this build doesn't derive).
  //
  // Armed HERE, deliberately before `await base.ready()`. When nobody serves the
  // bootstrap core's blocks — precisely the never-meet case — ready() blocks
  // indefinitely, so anything after it would never arm and the hang would stay
  // as silent as it is today.
  armJoinWatchdog(group.id)

  await base.ready()
  attachConflictListeners(base)

  // Detect a pre-existing migration marker so we can immediately gate further
  // writes to this (old) base. The marker may have been written in a prior
  // session; apply() won't re-fire for nodes already linearised.
  try {
    const marker = await readMigrationMarker(base.view, group.id)
    // Checked against the stored owner, as in apply(), so that every device
    // stops writing at the same entry.
    const recorded = marker && (await base.view.get(NS.groups + group.id).catch(() => null))?.value
    if (marker && verifyMigrationMarker(marker, {
      expectedOwnerId:   recorded?.ownerId ?? group.ownerId,
      expectedOldGroupId: group.id,
    })) {
      migratedGroups.add(group.id)
      console.log('[REKEY] old base opened in migrated state:', group.id, '→', marker.newGroupId)
      // Phase 2b: member-side auto-pickup after restart — marker was applied
      // in a prior session so apply() won't re-fire for it. Defer so the
      // surrounding joinGroup finishes setting up the old base first.
      if (marker.ownerId === group.ownerId) {
        setTimeout(() => adoptGroupMigration(group.id, marker).catch(e =>
          console.error('[REKEY] adopt error:', e.message)), 0)
      }
    }
  } catch (e) {
    console.warn('[REKEY] marker preload error:', e.message)
  }

  // Owner's own write-access: if this is the same-device owner, base.writable
  // is already true (bootstrap.writable = true → used as local). For a restored
  // owner on a fresh device, base.writable is false — they wait for another
  // member to grant addWriter via writer-announce admission (see §3 in plan).
  // Owner-side pending-announce drain (owner rubber-stamps writerKeys queued
  // before joinGroup finished — legacy behaviour kept for back-compat).
  if (isOwner) {
    const pending = pendingWriterAnnouncements.get(group.id)
    if (pending) {
      for (const writerKey of pending) {
        const knownKey = 'knownWriter:' + group.id + ':' + writerKey
        const already = await db.get(knownKey).catch(() => null)
        if (already) continue
        grantGroupWriter(base, group.id, writerKey, 'owner pending')
          .then((ok) => { if (ok) db.put(knownKey, { ts: Date.now() }).catch(() => {}) })
          .catch(e => console.error('[OWNER] pending addWriter error:', e.message))
      }
      pendingWriterAnnouncements.delete(group.id)
    }
  }

  await sharedCalendars.watch(group.id, group.groupKey).catch(e => console.warn('[group] watch:', group.id, e?.message))
  bases.set(group.id, base)
  // Not awaited: the list can need blocks this device does not have.
  noteEarlierWriters(group.id, base).catch(e => console.warn('[author] earlier writers:', group.id, e?.message))
  if (base.view.core.signedLength === base.view.core.length) await forgetPastRefusals(group.id)
  schedulePutBack(group.id)

  const flushHeld = () => sendHeld(group.id, base).catch(e => console.warn('[unsent]', group.id, e?.message))
  if (base.writable) flushHeld()
  else base.once('writable', flushHeld)

  // Warm up the identity→writer-key proof so writer-announce can attach it.
  // Fire-and-forget: writer-announce retries and re-calls this helper, so a
  // one-off failure here (e.g. identity unavailable mid-boot) is recoverable.
  try {
    const localWriterKey = base.local?.key ? b4a.toString(base.local.key, 'hex') : null
    if (localWriterKey) {
      getOrCreateWriterProof(group.id, localWriterKey)
        .catch(e => console.warn('[identity] writerProof warmup failed for', group.id, e.message))
    }
  } catch (e) {
    console.warn('[identity] writerProof warmup threw for', group.id, e.message)
  }

  // Snapshot every writer key autobase currently knows about into the durable
  // knownWriter:{groupId}:* index. Peer writer cores have no namespace alias
  // and only live in `base.activeWriters` while the base is open, so without
  // this snapshot the orphan-sweep audit can't tell them apart from genuine
  // orphans once the base is closed (or hasn't fully drained yet).
  await snapshotKnownWriters(group.id, base).catch(e =>
    console.warn('[SNAPSHOT_WRITERS]', group.id, e?.message))

  // Open succeeded — clear any prior broken marker so the UI banner goes away.
  await clearGroupBroken(group.id)
  await takeViewLook(group.id, base).catch(e => console.warn('[group] look:', e?.message))

  // Non-owner: broadcast our member record to Autobase once we become writable.
  // This handles the case where the owner's iOS app was in the background when we
  // joined — the invite.js broadcastSelf retries exhaust before addWriter fires.
  // The Autobase 'writable' event fires when addWriter is processed (even across
  // app restarts). A persisted flag prevents redundant re-broadcasts on restarts.
  if (!isOwner) {
    const groupId = group.id
    const doBroadcastSelf = async () => {
      try {
        const alreadyBroadcasted = await db.get('selfBroadcasted:' + groupId).catch(() => null)
        const p = await getProfile()
        if (!p?.id) return
        if (await leaveIfLeftElsewhere(groupId)) return
        if (alreadyBroadcasted) {
          // Self-repair (#207): a member dropped by a stale full-list write is
          // in neither members nor removedMembers of the view. Announce again.
          await base.update().catch(() => {})
          const vNode = await base.view.get(NS.groups + groupId).catch(() => null)
          if (!needsSelfRepair(vNode?.value, p.id)) return
          console.log('[BROADCAST_SELF] missing from the group view, announcing again:', groupId)
        }
        const g = await getGroup(groupId)
        if (!g) return
        // Restored-owner guard: after Autobase replay corrects ownerId back to
        // the mnemonic-derived profile.id, the joiner turns out to be the owner.
        // A self-thin authoritative broadcast (members=[self]) would wipe every
        // other member. Suppress permanently in that case.
        if (g.ownerId === p.id) {
          await db.put('selfBroadcasted:' + groupId, { ts: Date.now() }).catch(() => {})
          return
        }
        const initials = (p.name || '').trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2) || '?'
        const selfWriterKey = b4a.toString(base.local.key, 'hex')
        const myMember = { id: p.id, name: p.name, avatar: p.avatar ?? initials, publicKey: p.publicKey, writerKey: selfWriterKey }
        const updatedGroup = { id: g.id, groupKey: g.groupKey, ownerId: g.ownerId, members: [myMember], updatedAt: Date.now() }
        if (_leaving.has(groupId)) return
        await appendGroupWithAvatarSplit(base, updatedGroup)
        await db.put('selfBroadcasted:' + groupId, { ts: Date.now() })
        console.log('[BROADCAST_SELF] auto-broadcast succeeded for group:', groupId)
      } catch (e) {
        console.error('[BROADCAST_SELF] auto-broadcast error:', e.message)
      }
    }
    // On rejoin (same namespace = same writerKey, addWriter already linearized),
    // the base opens already writable and 'writable' never re-fires, so the
    // once-handler would hang indefinitely. Check synchronously first and
    // invoke directly in that case — this is the JS one-shot-init pattern.
    // Then add this device's seeders (proposals/2026-12-04-new-calendars-via-seeder.md).
    const onWritable = () => doBroadcastSelf()
      .then(() => plsAddOnJoin(groupId))
      .catch((e) => console.warn('[pls] add on join:', e?.message))
    if (base.writable) onWritable()
    else base.once('writable', onWritable)
    // The list that drops us can also arrive while the app is open (TODO #228),
    // so check again after changes. At most 3 times, in case it keeps losing.
    let timer = null
    let repairs = 0
    base.on('update', () => {
      if (timer || repairs >= 3 || !base.writable) return
      timer = setTimeout(async () => {
        timer = null
        if (bases.get(groupId) !== base || leftGroups.has(groupId)) return
        const me = await getProfile().catch(() => null)
        const node = await base.view.get(NS.groups + groupId).catch(() => null)
        if (!needsSelfRepair(node?.value, me?.id)) return
        // No row: this person left on a linked device.
        if (personalBase && !(await db.get('personalGroups:' + groupId).catch(() => null))) return
        repairs++
        await doBroadcastSelf()
      }, 10000)
    })
  }

  // Owner post-upgrade bootstrap: for groups created before the ownership-
  // transfer feature landed, the owner's member record in the shared view
  // carries no writerKey. Without it, the apply()-side owner-activity
  // heartbeat can't tell which Autobase author is the owner, so
  // lastOwnerActivityTs never bumps and non-owners eventually hit the
  // inactivity gate on a still-active owner. Fix once, idempotently: stamp
  // our writerKey onto the owner's member record via an authoritative
  // group-put. Skip when the view already has it.
  if (isOwner) {
    const stampOwnerWriterKey = async () => {
      try {
        // Multi-device guard (TODO #11 Phase 4 regression fix). On a secondary
        // device paired from an existing primary, `isOwner` is true because the
        // group's ownerId matches our identity-derived profile.id — but the
        // primary is the active owner writer, not us. Stamping here would
        // append {members: [self-only], updatedAt: now} to the group's
        // Autobase; the apply() LWW rule then treats it as authoritative
        // (owner-id present in incoming members), dropping every other member
        // including the primary's entry. The owner-activity heartbeat from PR
        // #129 already matches any device of the owner's identity, so the
        // stamp isn't needed for a paired sibling. `claimOwnership` handles
        // the "primary permanently gone" case separately.
        const pairMeta = await db.get('personalMeta:bootstrap').catch(() => null)
        if (pairMeta?.value?.adoptedFromPair) {
          console.log('[OWNER_WRITERKEY_STAMP] skipping — paired-sibling device:', group.id)
          return
        }
        const ownerWriterKey = b4a.toString(base.local.key, 'hex')
        const g = await getGroup(group.id)
        if (!g) return
        const ownerM = (g.members ?? []).find(m => m.id === profile?.id)
        // A joiner's placeholder replaced our entry (TODO #221): put it back.
        const p = ownerM?.name === 'Inviter' ? await getProfile() : null
        const lost = !!p?.name && p.name !== 'Inviter'
        if (ownerM?.writerKey === ownerWriterKey && !lost) return
        const own = lost ? {
          name: p.name, avatar: p.avatar ?? '?', avatarHash: null, publicKey: p.publicKey,
          ...(p.identityPublicKey ? { identityPublicKey: p.identityPublicKey } : {}),
        } : {}
        const updatedMembers = (g.members ?? []).map(m =>
          m.id === profile?.id ? { ...m, ...own, writerKey: ownerWriterKey } : m
        )
        const vNode = lost ? await base.view.get(NS.groups + group.id).catch(() => null) : null
        const updated = { ...withViewMembers({ ...g, members: updatedMembers }, vNode?.value?.members), updatedAt: Date.now() }
        await appendGroupWithAvatarSplit(base, updated)
        console.log('[OWNER_WRITERKEY_STAMP] stamped writerKey on', group.id)
      } catch (e) { console.warn('[OWNER_WRITERKEY_STAMP]', e?.message) }
    }
    if (base.writable) stampOwnerWriterKey()
    else base.once('writable', stampOwnerWriterKey)
  }

  // Announce our writer key to any already-connected peers
  const writerKey = b4a.toString(base.local.key, 'hex')
  const announceBuf = await buildWriterAnnounce(group.id, writerKey, profile?.id)
  sendToGroup(group.id, announceBuf)
  // Live auto-follow (#116 facet #3): tell any already-connected auto-follow
  // seeder to mount this group over the existing connection. On its enroll ack
  // we re-announce the writer above so it picks up our writer core.
  pushGroupToAutoFollowSeeders(group.id).catch(() => {})
  // Also record each trusted (auto-follow) seeder in THIS new group's view so its
  // members see it (proposal 2026-07-17). Best-effort; runs once this base is writable.
  ;(async () => {
    try {
      const base = bases.get(group.id)
      if (!base?.writable) return
      for await (const { value } of db.createReadStream({ gt: 'seederFollow:', lt: 'seederFollow:\xff' })) {
        if (value?.pubkey && value.autoFollow === true) await writeGroupSeederRecord(value.pubkey, group.id).catch(() => {})
      }
    } catch (e) {}
  })().catch(() => {})

  // Always use group.groupKey as swarm topic so both sides match
  // (owner updates groupKey to realKey before this point)
  const topicKey = group.groupKey
  const topic = groupSwarmTopic(topicKey, group.encryptionKey)
  swarm.join(topic, { server: true, client: true })
  // Remembered so leaveGroup can leave it after the group record is gone.
  groupTopics.joined(group.id, topic)
  // The join's single lookup often runs before the inviter's announce has
  // landed, and the next one is 10 minutes away. Look again a few times until
  // a peer connects (src/lib/lookAgain.js).
  groupLookAgain.start(group.id, topic)

  // TODO #145 - this used to print `topicKey` under the label "topic:", which is
  // the groupKey, not the topic. For a KEYLESS group the two are the same
  // (groupSwarmTopic falls back to the raw groupKey), but for a keyed one the
  // topic is hash('pearcal-enc-topic-v1:' + groupKey). So the line looked like
  // proof a device had joined the unencrypted topic while proving nothing, and
  // it nearly produced a bogus "the repair rejoins the wrong topic" report.
  // Print both, each under its own name.
  console.log('Joined group swarm:', group.id,
    'groupKey:', String(topicKey).slice(0, 16),
    'topic:', b4a.toString(topic, 'hex').slice(0, 16),
    group.encryptionKey ? '(encrypted)' : '(unencrypted)')

  // Register with blind peer so cores stay available when app is closed
  if (blind) blind.addAutobaseBackground(base)

  // Multi-device membership log: record that this identity is in this group
  // so sibling devices discover it via the personal base (Phase 5).
  await personalBaseAddGroup(group).catch(() => {})
  // Multi-device write redundancy (Phase A): advertise this device's per-group
  // writer key so sibling devices that are writers here can cross-grant it.
  // No-op if the personal base isn't writable yet — the redundancy sweep
  // re-publishes once it becomes writable.
  await personalBaseAddGroupWriter(group.id, writerKey).catch(() => {})
}

// A freshly redeemed invite writes a placeholder member literally named
// 'Inviter' (see src/invite.js); the owner's authoritative record replaces it on
// first replication. Still there after the grace period ⇒ nothing ever arrived.
const JOIN_WATCHDOG_MS = 90 * 1000
const _joinWatchdogs = new Map()

// Extra lookups of a group's topic after the join (see src/lib/lookAgain.js).
const groupLookAgain = createLookAgain({
  getSwarm: () => swarm,
  hasPeer: (groupId) => baseHasPeer(bases.get(groupId)),
  onLookup: (groupId, n) => console.log('[join] looking again for peers:', groupId, 'n=' + n),
})

// The topic each group joined (src/lib/groupTopics.js).
const groupTopics = createGroupTopics({
  getSwarm: () => swarm,
  log: (m) => console.warn('[leave]', m),
})

function hasInviterPlaceholder (group) {
  return (group?.members ?? []).some(m => m?.name === 'Inviter')
}

function armJoinWatchdog (groupId) {
  if (!groupId || _joinWatchdogs.has(groupId)) return
  db.get(NS.groups + groupId).then((node) => {
    // Only arm for a join still showing the placeholder — never for the routine
    // reopen of a group that has long since synced.
    if (!hasInviterPlaceholder(node?.value)) return
    const timer = setTimeout(async () => {
      _joinWatchdogs.delete(groupId)
      const now = await db.get(NS.groups + groupId).catch(() => null)
      if (!now?.value || !hasInviterPlaceholder(now.value)) return  // landed after all
      const name = now.value.name || 'the group'
      console.warn('[join] watchdog: no owner contact for', groupId, 'after', JOIN_WATCHDOG_MS, 'ms')
      send({ type: 'event', event: 'syncNotify', data: {
        title: 'Still trying to join ' + name,
        body: 'No one from this group has responded yet. They may be offline, or on an older version of PearCal.',
        tab: 'groups',
      }})
      send({ type: 'event', event: 'joinStalled', data: { groupId, groupName: name } })
    }, JOIN_WATCHDOG_MS)
    if (typeof timer.unref === 'function') timer.unref()
    _joinWatchdogs.set(groupId, timer)
  }).catch(() => {})
}

// A message that says this person was removed is only a hint: the calendar's own
// record decides. The message can arrive before the record does, so look for a
// minute. A record that arrives later is acted on in makeApply.
const REMOVAL_LOOK_MS = 3000
const REMOVAL_LOOKS = 20
const _removalChecks = new Set()
async function leaveIfRemoved (groupId, { ownerName, event }) {
  if (!groupId || _removalChecks.has(groupId)) return
  _removalChecks.add(groupId)
  try {
    for (let i = 0; i < REMOVAL_LOOKS; i++) {
      if (i) await new Promise(r => setTimeout(r, REMOVAL_LOOK_MS))
      const group = await getGroup(groupId)
      const profile = await getProfile()
      if (!group || !profile?.id) return
      const base = bases.get(groupId)
      if (!base || base.closing) continue
      await base.update().catch(() => {})
      const recorded = await groupInUse(groupId, base.view).catch(() => null)
      if (!isMemberRemovedInView(recorded, profile.id, profile.identityPublicKey)) continue
      if (await ownerJustChanged(groupId, recorded.ownerId)) continue
      send({ type: 'event', event: 'syncNotify', data: {
        title: (ownerName || (group.members ?? []).find(m => m.id === group.ownerId)?.name || 'The owner') +
          ' removed you from ' + (group.name || 'a group'),
        body: 'You no longer have access to this group',
        tab: 'groups'
      }})
      await db.put('blockedFromGroup:' + groupId, { ts: Date.now() }).catch(() => {})
      await deleteGroup(groupId).catch(() => {})
      await leaveGroup(groupId).catch(() => {})
      send({ type: 'event', event, data: groupId })
      return
    }
    console.warn('[removal] not in the calendar\'s own record, ignored:', groupId)
  } finally { _removalChecks.delete(groupId) }
}

async function leaveGroup (groupId, { leftElsewhere = false } = {}) {
  if (!leftElsewhere) _leaving.delete(groupId)
  groupLookAgain.stop(groupId)
  // Stop announcing and looking up the group's topic. Most callers have
  // already deleted the group record, so the topic recorded at join is used;
  // the record is the fallback for a group whose base never opened. A member
  // leaving with a notice still to deliver keeps looking it up as client only,
  // as startup does, until the notice reaches a peer.
  try {
    const rec = groupTopics.topicOf(groupId) ? null : (await db.get(NS.groups + groupId).catch(() => null))?.value
    const fallback = rec?.groupKey ? groupSwarmTopic(rec.groupKey, rec.encryptionKey) : null
    const keepLookingUp = [...pendingMemberLeaves].some((k) => { try { return JSON.parse(k).groupId === groupId } catch { return false } })
    await groupTopics.leave(groupId, { fallback, keepLookingUp })
    if (!keepLookingUp && !pendingGroupDeletes.has(groupId)) await sharedCalendars.unwatch(groupId)
  } catch (e) { console.warn('[leave] swarm leave:', groupId, e?.message) }
  const pendingWatchdog = _joinWatchdogs.get(groupId)
  if (pendingWatchdog) {
    clearTimeout(pendingWatchdog)
    _joinWatchdogs.delete(groupId)
  }
  const base = bases.get(groupId)
  if (base) {
    try { await base.close() } catch (e) { console.warn('[leave] base.close:', groupId, e?.message) }
    finally { bases.delete(groupId) }
  }
  await db.del('selfBroadcasted:' + groupId).catch(() => {})
  // Clean up knownWriter keys so members can rejoin cleanly after group recreation
  for await (const { key } of db.createReadStream({ gt: 'knownWriter:' + groupId + ':', lt: 'knownWriter:' + groupId + ':ÿ' })) {
    await db.del(key).catch(() => {})
  }
  // Personal-base mirror: if multi-device is on, drop this group from the
  // personal base's group-membership log so sibling devices also leave.
  // Left on another device: it did that already, and a new join may have added it again.
  if (!leftElsewhere) await personalBaseRemoveGroup(groupId).catch(() => {})
  // Drop this device's group-writer advertisement (Phase A) too.
  await personalBaseRemoveGroupWriter(groupId).catch(() => {})
}

// ── Personal Autobase (multi-device identity, TODO #11 Phase 3) ──────────────
// One per user, shared across devices. Keyspaces in the view mirror the
// personal-scope slice of local DB: events without groups, deleted tombstones,
// reminders, private notes, plus group-membership records so new devices
// discover which groups this identity is in.
//
// Creation is LAZY — single-device installs never pay the ~2-4× append-
// amplification cost. Callers who write personal-scope data (putEvent,
// putReminders, putPrivateNote, joinGroup, leaveGroup) funnel through the
// personalBase*() helpers below, which no-op when personalBase is null.
//
// Bootstrap strategy for PR #A: first device's base key is random and stored
// under personalMeta:bootstrap. Siblings receive the key via pairing (PR #C).
// Follow-up: switch to deterministic bootstrap via `_identity.profileDiscoveryKeyPair`
// so mnemonic-alone restore can open the same base without a live peer (Fork A,
// full form). Locking that in needs the pairing UX and isn't forced by PR #A.

// Note that the personal base has this row, so that a delete missed while away can
// be told from a row still to be sent (TODO #220). Consolidation writes the same
// marker up to a minute later. Not on the first device: there, a missing marker
// makes it back the row up into its own core.
async function markPublished (type, key, value, fromKey) {
  const base = personalBase
  if (!base?.local || b4a.equals(base.local.key, base.key)) return
  if (fromKey && b4a.equals(fromKey, base.local.key)) return
  const marker = type === 'reminders' ? { token: JSON.stringify(value) } : { updatedAt: value?.updatedAt ?? 0 }
  await db.put(publishedKey(type, key), marker).catch(() => {})
}

// `viewOnly`: keep the shared view right and change nothing else on this device,
// for a store it has moved off, or is still filling (TODO #268).
function makePersonalApply ({ viewOnly = false } = {}) {
  return async function apply (nodes, view, host) {
    for (const node of nodes) {
      const val = node.value
      if (!val) continue
      const bad = badEntry(val, { nullValue: val.type === 'reminders' })
      if (bad) { console.warn('[personal] skipped a damaged entry:', bad); continue }

      if (val.addWriter) {
        const blocked = await db.get('blockedWriter:personal:' + val.addWriter).catch(() => null)
        if (!blocked) {
          // RELEASE N of the indexer-model rollout (TODO #159, proposal
          // 2026-08-07-non-indexer-writers). This release only READS the field;
          // nothing writes it yet, so `val.indexer` is always undefined here and
          // behaviour is byte-identical to before. That is the entire point: it
          // has to be in the field, on everyone's devices, BEFORE any peer starts
          // writing `indexer: false`.
          //
          // Default MUST be true. An op without the field is one authored by a
          // peer on old code, and the old meaning is "grant an indexer". Reading
          // a missing field as false would make this release disagree with old
          // peers about every existing grant - the fork this staging exists to
          // avoid (test/harness/indexer-rollout.js case B is the check that
          // defaulting true keeps us in agreement).
          //
          // Why the change is coming at all: advancing the signed view needs a
          // MAJORITY of indexers (autobase/lib/consensus.js:15), so granting
          // every device indexer rights raises that bar permanently. Nothing has
          // to be dead for it to bite - measured on Tim's 5-member group,
          // 7 indexers means 4 must be awake at once, and 2,825 of 69,269
          // entries are signed.
          await host.addWriter(b4a.from(val.addWriter, 'hex'), { indexer: val.indexer !== false })
        }
        continue
      }

      const taken = await applyToPersonalView(val, view)
      if (val.type === 'personalMove') {
        if (taken) scheduleMoveCheck(200)
        continue
      }
      // The rows of devices still on the old store belong in the list too.
      if (viewOnly && val.type !== 'deviceMeta') continue

      if (val.op === 'put' && val.type === 'event' && val.key && val.value) {
        await mirrorToLocal('event', val.key, val.value, null)
        await markPublished('event', val.key, val.value, node.from?.key)
        continue
      }
      if (val.op === 'del' && val.type === 'event' && val.key) {
        const eid = eventIdFromKey(val.key)
        if (eid) {
          // Read the event before deleting so we can preserve series-level
          // reminders (TODO #82 Phase 1). Worst case the local copy is
          // already gone — `db.del('reminders:' + eid)` below would be a
          // no-op anyway under the new keying.
          const evNode = await db.get(val.key).catch(() => null)
          const evRec = evNode?.value
          // Persist the event date in the tombstone (extracted from the op key
          // `events:{date}:{id}`) so the consolidation sweep can re-publish this
          // deletion under the exact key — without it, a sibling-originated
          // delete couldn't be re-keyed and a deleted event could resurrect on
          // a freshly-paired device from a previously-consolidated put.
          const _rest = val.key.slice(NS.events.length)
          const _ci = _rest.indexOf(':')
          const _evDate = _ci > 0 ? _rest.slice(0, _ci) : null
          await db.put(NS.deleted + eid, { ts: Date.now(), date: _evDate }).catch(() => {})
          await db.del(val.key).catch(() => {})
          if (!evRec?.recurrenceId) {
            await db.del('reminders:' + eid).catch(() => {})
          }
          await db.del(NS.privateNotes + eid).catch(() => {})
          // Emit sync so sibling-device UIs refresh in real-time. Without
          // this the personal-base del replicates to local DB but the calendar
          // state keeps the stale event until the app reopens.
          emitSync(null, { removedIds: [eid] })
        }
        scheduleWidgetCacheRefresh()
        continue
      }

      if (val.op === 'put' && val.type === 'reminders' && val.key) {
        await db.put(val.key, val.value).catch(() => {})
        await markPublished('reminders', val.key, val.value, node.from?.key)
        scheduleReminderRefresh()
        continue
      }
      if (val.op === 'del' && val.type === 'reminders' && val.key) {
        await db.del(val.key).catch(() => {})
        scheduleReminderRefresh()
        continue
      }

      if (val.op === 'put' && val.type === 'note' && val.key) {
        await db.put(val.key, val.value).catch(() => {})
        await markPublished('note', val.key, val.value, node.from?.key)
        continue
      }

      // Personal calendars (TODO #189). LWW by updatedAt against the view row
      // (deterministic across indexers) and local row for mirror.
      if (val.op === 'put' && val.type === 'personalCalendar' && val.key && val.value?.id) {
        if (val.key !== calendarsLib.calendarKey(val.value.id)) continue
        const prev = (await db.get(val.key).catch(() => null))?.value ?? null
        if (calendarsLib.newerCalendar(prev, val.value) !== val.value) continue
        await db.put(val.key, val.value).catch(() => {})
        send({ type: 'event', event: 'personalCalendarsChanged', data: {} })
        scheduleWidgetCacheRefresh()
        continue
      }
      // Web calendar subscriptions (TODO #189 phase 2), same LWW rule.
      if (val.op === 'put' && val.type === 'subscription' && val.key && val.value?.id) {
        if (val.key !== webCalLib.subscriptionKey(val.value.id)) continue
        const prev = (await db.get(val.key).catch(() => null))?.value ?? null
        if (webCalLib.newerSubscription(prev, val.value) !== val.value) continue
        await db.put(val.key, val.value).catch(() => {})
        if (val.value.deleted) await dropFeed(val.value.id)
        send({ type: 'event', event: 'subscriptionsChanged', data: {} })
        scheduleWidgetCacheRefresh()
        continue
      }
      if (val.op === 'del' && val.type === 'note' && val.key) {
        await db.del(val.key).catch(() => {})
        continue
      }

      // Identity-scoped profile fields (name, avatar). LWW between siblings is
      // enforced at the view level — incoming op is rejected only if its
      // updatedAt is older than the view's known record. Don't gate on local
      // profile.updatedAt: that timestamp is multi-purpose (settings edits,
      // _handlePairGranted's identity rewrite) and unrelated to identity-field
      // edit history. Comparing against it caused freshly-paired secondaries
      // to silently reject the primary's identityProfile because pair-grant
      // had just bumped local profile.updatedAt past the primary's older
      // name-set timestamp.
      if (val.op === 'put' && val.type === 'identityProfile' && val.key && val.value) {
        if (!taken) continue
        const existing = (await db.get(NS.profile).catch(() => null))?.value ?? {}
        await db.put(NS.profile, {
          ...existing,
          name: val.value.name ?? existing.name ?? '',
          avatar: val.value.avatar ?? existing.avatar ?? '',
        })
        send({ type: 'event', event: 'profileChanged', data: null })
        continue
      }

      // Per-device metadata for the linked-devices list (TODO #95). Each device
      // self-writes its own row keyed by writer key. Authoritative gate uses
      // node.from.key (the Autobase-attested authoring writer) — value.writerKey
      // is just data and could be lied about; node.from.key cannot. LWW by
      // updatedAt against the LOCAL DB mirror.
      // Skips view.put on purpose: writing to the linearized view triggers
      // Autobase's truncate-vs-prologue crash on already-paired secondaries
      // when the view rebase rolls back across deviceMeta blocks. Cross-device
      // sync still works because apply runs on every peer for every writer's
      // ops, so each peer's db.put converges independently.
      // Op shape: { op: 'put', type: 'deviceMeta', key: 'deviceMeta:{writerKey}',
      //   value: { writerKey, nickname, platform, pairedAt, updatedAt } }
      if (val.op === 'put' && val.type === 'deviceMeta' && val.key && val.value) {
        const rowWriter = val.value.writerKey
        const fromKey = node.from?.key ? b4a.toString(node.from.key, 'hex') : null
        // Only the device whose writerKey === Autobase-attested author may put
        // its row. Reject when fromKey is missing or differs.
        if (!rowWriter || !fromKey || rowWriter !== fromKey) continue
        if (val.key !== 'deviceMeta:' + rowWriter) continue
        const prevDb = (await db.get(val.key).catch(() => null))?.value
        const prevTs = prevDb?.updatedAt ?? 0
        const incomingTs = val.value?.updatedAt ?? 0
        if (incomingTs < prevTs) continue
        await db.put(val.key, val.value).catch(() => {})
        if (canMove(val.value) && !canMove(prevDb) && rowWriter !== keyToHex(personalBase?.local?.key ?? b4a.alloc(0))) {
          _moveRowAgain = true
          scheduleMoveCheck(1000)
        }
        // A fresh deviceMeta put unmutes the device — covers a removed device
        // coming back online (factory-reset return, user rename after remove).
        // A row the app repeats by itself does not.
        if (!val.value.refresh) await db.del('deviceMetaHidden:' + rowWriter).catch(() => {})
        send({ type: 'event', event: 'linkedDevicesChanged', data: null })
        continue
      }
      // Cosmetic remove via removeDeviceFromList (proposal 2026-04-27). Any
      // paired writer can author this — paired devices are trust-equivalent.
      // Drops the local row AND stamps deviceMetaHidden:{key} so the
      // synthesise-from-activeWriters path in listLinkedDevices doesn't
      // resurrect a placeholder. Cleared automatically when a fresh put
      // arrives for the same writer (above).
      if (val.op === 'del' && val.type === 'deviceMeta' && val.key) {
        const writerKey = val.key.slice('deviceMeta:'.length)
        if (!writerKey) continue
        // Each device must always see itself in the list. If a sibling
        // authored a remove for OUR writer (e.g., the user "removed" this
        // device on another paired device, then this one came back online),
        // ignore the mute locally — they remove us from THEIR view but our
        // self row stays. Renaming on this device re-puts the row, which
        // clears the hidden marker on siblings via the put branch above.
        const localKey = personalBase?.local?.key
          ? b4a.toString(personalBase.local.key, 'hex') : null
        if (writerKey === localKey) {
          send({ type: 'event', event: 'linkedDevicesChanged', data: null })
          continue
        }
        await db.del(val.key).catch(() => {})
        await db.put('deviceMetaHidden:' + writerKey, { ts: Date.now() }).catch(() => {})
        send({ type: 'event', event: 'linkedDevicesChanged', data: null })
        continue
      }

      // Per-group writer-key advertisements for multi-device write redundancy
      // (Phase A). Each device publishes its OWN per-group Autobase writer key
      // here so sibling devices that are already writers on the group can grant
      // it write access ("cross-grant") — no external group member needed to
      // re-authorize a wiped/late-paired device. Authorial gate mirrors
      // deviceMeta: node.from.key (the Autobase-attested author) must equal the
      // row's personalWriterKey; value fields are untrusted for the gate. db.put
      // only (no view.put) to dodge the truncate-vs-prologue rebase crash, same
      // as the deviceMeta branch. LWW by updatedAt against the local mirror.
      if (val.op === 'put' && val.type === 'deviceGroupWriter' && val.key && val.value) {
        const rowWriter = val.value.personalWriterKey
        const fromKey = node.from?.key ? b4a.toString(node.from.key, 'hex') : null
        if (!rowWriter || !fromKey || rowWriter !== fromKey) continue
        if (val.key !== 'deviceGroupWriter:' + val.value.groupId + ':' + rowWriter) continue
        const prevDb = (await db.get(val.key).catch(() => null))?.value
        if ((val.value.updatedAt ?? 0) < (prevDb?.updatedAt ?? 0)) continue
        await db.put(val.key, val.value).catch(() => {})
        if (_identity) await saveAuthor(val.value.groupId, val.value.groupWriterKey, { ids: [myIdentityHex()] })
        // A sibling advertised its group writer key — grant it now if we're a
        // writer on that group. Fire-and-forget; the periodic sweep also covers
        // the case where this device isn't a writer yet but becomes one later.
        maybeCrossGrantGroupWriter(val.value.groupId, val.value.groupWriterKey, rowWriter)
          .catch(e => console.warn('[xgrant] apply-trigger error:', e?.message))
        continue
      }
      if (val.op === 'del' && val.type === 'deviceGroupWriter' && val.key) {
        await db.del(val.key).catch(() => {})
        continue
      }

      // Group membership records for multi-device discovery (Phase 5). Records
      // which groups this identity is in so a paired secondary can iterate
      // them on boot. Stored under `personalGroups:{groupId}` in local DB.
      if (val.op === 'put' && val.type === 'groupMembership' && val.key && val.value) {
        // A leave travels as a groupMembership put so that older versions build
        // the same view from it.
        if (val.key.startsWith(LEFT_PREFIX)) {
          await storeLeave(val.value.groupId, val.value.leftAt)
          setTimeout(() => leaveIfLeftElsewhere(val.value.groupId)
            .catch(e => console.warn('[leave] left elsewhere:', e?.message)), 0)
          continue
        }
        await db.put(val.key, val.value).catch(() => {})
        // Auto-open the group's Autobase on this device if we don't already
        // have it, so the sibling join propagates as a real "this device is
        // now in that group" — not just a local DB pointer. Idempotent:
        // joinGroup short-circuits when the base is already open, and the
        // local seed is skipped if a group record already exists.
        const groupId  = val.value.groupId
        const groupKey = val.value.groupKey
        // Skip if this device was previously kicked from this group — a stale
        // sibling pointer should not resurrect a ghost group locally.
        const blocked = groupId ? await db.get('blockedFromGroup:' + groupId).catch(() => null) : null
        if (blocked?.value) continue
        const leave = (await db.get(LEFT_PREFIX + groupId).catch(() => null))?.value
        if (leave && !isNewJoin(leave, val.value)) continue
        // Repair BEFORE the seed branch below, and deliberately outside its
        // `!bases.has(groupId)` guard: the damaged case is precisely a group we
        // already hold and have already opened — unencrypted, on the wrong
        // topic — so the guard would skip the device that most needs fixing.
        await reconcileGroupEncryptionKey(groupId, val.value.encryptionKey)
          .catch(e => console.warn('[personal] encryptionKey reconcile failed for', groupId, e?.message))
        if (groupId && groupKey && !bases.has(groupId)) {
          const existingGroup = await db.get(NS.groups + groupId).catch(() => null)
          if (!existingGroup?.value) {
            const profile = await getProfile().catch(() => null)
            const selfMember = profile ? {
              id: profile.id,
              name: profile.name,
              avatar: profile.avatar ?? '?',
              publicKey: profile.publicKey,
              ...(profile.identityPublicKey ? { identityPublicKey: profile.identityPublicKey } : {}),
            } : null
            const seed = {
              id:       groupId,
              name:     val.value.name,
              color:    val.value.color,
              emoji:    val.value.emoji,
              icon:     val.value.icon,
              ownerId:  val.value.ownerId,
              groupKey,
              // Linked sibling needs the block-encryption key to open an
              // encrypted group (fanned out via the personal base).
              ...(val.value.encryptionKey ? { encryptionKey: val.value.encryptionKey } : {}),
              members:  selfMember ? [selfMember] : [],
              joinedAt: val.value.joinedAt ?? Date.now(),
            }
            await putGroupRecord(groupId, seed, 'personalGroups-adopt').catch(() => {})
            await db.put('joinedAt:' + groupId, { ts: seed.joinedAt }).catch(() => {})
          }
          // Stamp "ever-seen" marker AFTER ensuring local group is seeded.
          // cleanupStalePersonalGroups gates on this marker so a freshly-paired
          // secondary mid-replication doesn't sweep personalGroups entries
          // before the group autobases have arrived. Marker present ⇒ this
          // device has had the group locally at least once; safe to delete the
          // personalGroups entry on a future cleanup if the local group later
          // disappears (user-initiated leave, kick).
          await db.put('personalSeenGroup:' + groupId, { ts: Date.now() }).catch(() => {})
          const localGroup = (await db.get(NS.groups + groupId).catch(() => null))?.value
          if (localGroup) {
            joinGroup(localGroup).catch(e =>
              console.warn('[personal] auto-joinGroup error for', groupId, e.message))
          }
        }
        // Full reload — a sibling joined a new group; UI's group list should refresh.
        emitSync(null, { fullReload: true })
        continue
      }
      if (val.op === 'del' && val.type === 'groupMembership' && val.key) {
        await db.del(val.key).catch(() => {})
        // If this device locally has the group AND its identity is in the
        // removedMembers list, the sibling that authored this del was telling
        // us the group is no longer ours. Leave + delete locally so ghost
        // groups don't keep showing in the UI. We only act on kicked-state —
        // a sibling who voluntarily left a group they joined separately
        // shouldn't force us to leave a group we joined independently.
        const groupId = val.key.slice('personalGroups:'.length)
        if (groupId) {
          const localGroup = (await db.get(NS.groups + groupId).catch(() => null))?.value
          const profile = await getProfile().catch(() => null)
          const selfId = profile?.id
          const inRemoved = selfId && (localGroup?.removedMembers ?? []).some(m => (m.id ?? m) === selfId)
          if (localGroup && inRemoved) {
            await db.put('blockedFromGroup:' + groupId, { ts: Date.now() }).catch(() => {})
            await deleteGroup(groupId).catch(() => {})
            await leaveGroup(groupId).catch(() => {})
            send({ type: 'event', event: 'groupDeleted', data: groupId })
          }
        }
        // Full reload — a sibling left a group; UI's group list should refresh.
        emitSync(null, { fullReload: true })
        continue
      }
    }
  }
}

// Already-published markers belong to one base. Clear them when this device
// moves to another, so consolidation publishes what the new one lacks.
async function clearConsolidationMarkers () {
  for (const prefix of ['consolidated:', 'cons:']) {
    for await (const { key } of db.createReadStream({ gt: prefix, lt: prefix + '\xff' })) await db.del(key)
  }
}

// TODO #210: a device that joined with the local core of its own earlier base
// can send but never receive, and has to move to a core of its own. Called on
// open and on each realtime tick. The old core still sends, so it grants the
// new writer first; the device moves once a sibling holds that grant, so it is
// never left without write access whatever version the sibling runs.
let _repairingPersonalCore = false
async function repairReusedPersonalCore () {
  const base = personalBase
  if (_repairingPersonalCore || !base?._reusedOwnCore) return
  _repairingPersonalCore = true
  try {
    const meta = (await db.get('personalMeta:bootstrap').catch(() => null))?.value
    if (!meta?.adoptedFromPair || meta.ns) return
    const oldKey = b4a.toString(base.local.key, 'hex')
    // Such a base can close itself soon after opening.
    if (base.closing || base.closed) return await movePersonalCore(meta, oldKey)
    if (!base.writable) return

    const ns = joinedNamespace(meta.key)
    if (!meta.grantedAt) {
      const newCore = store.get({ keyPair: await store.namespace(ns).createKeyPair('local') })
      await newCore.ready()
      const newKey = b4a.toString(newCore.key, 'hex')
      await newCore.close()
      if (!await safeAppend(base, { addWriter: newKey }, 'personal:replaceWriter')) return
      await db.put('personalMeta:bootstrap', { ...meta, grantedAt: base.local.length })
      console.log('[personal] stuck on the core of an earlier base; granted a new one')
      return
    }
    if (!base.local.peers.some(p => holdsGrant(p, meta.grantedAt, base.local.length))) return
    await movePersonalCore(meta, oldKey)
  } finally { _repairingPersonalCore = false }
}

// Continue on a new local core. If the old one could not grant it write access,
// it asks a sibling (personalWriterRequest, TODO #209).
async function movePersonalCore (meta, oldKey) {
  const { grantedAt, ...rest } = meta
  await db.put('personalMeta:bootstrap', { ...rest, ns: joinedNamespace(meta.key), retiredWriter: oldKey })
  await leavePersonalBase()
  await ensurePersonalBase()
  console.log('[personal] moved to the new core')
}

// The local core Autobase will use in the 'personal' namespace, read without
// opening the base. `own`: the base this core was started with, if any.
async function defaultLocalCore (meta) {
  const hex = k => k && b4a.toString(k, 'hex')
  const bootstrap = store.get({ key: b4a.from(meta.key, 'hex'), active: false })
  await bootstrap.ready()
  const localKey = await bootstrap.getUserData('autobase/local')
  await bootstrap.close()
  const local = localKey
    ? store.get({ key: localKey, active: false })
    : store.namespace('personal').get({ name: 'local', active: false })
  await local.ready()
  const own = await local.getUserData('autobase/local')
  const key = hex(local.key)
  await local.close()
  return { key, own: hex(own) }
}

// Close the open personal base before switching to the one now stored.
async function leavePersonalBase () {
  const old = personalBase
  personalBase = null
  // One that never finishes opening may not finish closing either.
  _openingPersonalBase?.close().catch(() => {})
  _openingPersonalBase = null
  if (old) {
    await swarm.leave(b4a.from(personalAddress(old), 'hex'))
    await old.close()
  }
  await closeOldPersonalBase()
  await clearConsolidationMarkers()
}

// `bootstrapHex` null starts a new base, `enc` is its encryption key.
async function newPersonalBase (ns, bootstrapHex, enc, { viewOnly = false } = {}) {
  const personalStore = store.namespace(ns)
  const keyPair = ns === 'personal' ? null : await personalStore.createKeyPair('local')
  const base = newGuardedBase(personalStore, bootstrapHex ? b4a.from(bootstrapHex, 'hex') : null, {
    ...(keyPair ? { keyPair } : {}),
    ...(enc ? { encryptionKey: b4a.from(enc, 'hex') } : {}),
    valueEncoding: 'json',
    open: (s) => new Hyperbee(s.get('view'), { keyEncoding: 'utf-8', valueEncoding: 'json' }),
    apply: makePersonalApply({ viewOnly }),
    ackInterval: 1000,
    wakeup: _wakeup,
  })
  // Without an 'error' listener Autobase calls crashSoon() on internal
  // failures (e.g., Hypercore "Truncation breaks prologue" during drain),
  // killing the bare runtime. The listener turns those into recoverable
  // events: the base closes itself, the runtime stays alive, the user
  // keeps their app session.
  base.on('error', e => console.error('[personal] base error:', e?.message))
  return base
}

async function ensurePersonalBase () {
  if (personalBase) return personalBase
  if (!store || !db) return null
  const meta = await db.get('personalMeta:bootstrap').catch(() => null)
  if (!meta?.value?.key) return null
  const bootstrapHex = meta.value.key
  try {
    // A core this device started an earlier base with (TODO #210).
    const core = meta.value.ns ? null : await defaultLocalCore(meta.value)
    const reusedCore = core && reusedOwnCore(meta.value, core.key, core.own) ? core.key : null
    const ns = personalNamespace(meta.value)
    // Autobase remembers the local key on the bootstrap core itself, so a new
    // namespace alone would reopen the old core. Name the writer explicitly.
    const base = await newPersonalBase(ns, bootstrapHex, meta.value.enc)
    findCheckpointFromEnd(base)
    watchFastForward('personalViewCopied:' + bootstrapHex, base, fastForwarded => copyPersonalViewToLocal(base, fastForwarded))
    _openingPersonalBase = base
    if (reusedCore) {
      // It can wait forever for blocks that retention has cleared.
      const opened = await Promise.race([base.ready().then(() => true), new Promise(resolve => setTimeout(() => resolve(false), 10000))])
      if (!opened) {
        await movePersonalCore(meta.value, reusedCore)
        return personalBase
      }
      base._reusedOwnCore = true
    } else await base.ready()
    if (_openingPersonalBase !== base) return personalBase   // left meanwhile
    _openingPersonalBase = null
    attachConflictListeners(base)
    personalBase = base
    await joinPersonalSwarm()
    console.log('[personal] opened base', bootstrapHex.slice(0, 16) + '…', 'writable=' + base.writable)
    // Newly linked secondaries open read-only until addWriter linearizes.
    // Flush any personal records saved during that window as soon as this
    // base becomes writable (TODO #191).
    if (!base.writable) {
      base.once('writable', () => {
        if (personalBase !== base) return
        console.log('[personal] base became writable; running consolidation')
        send({ type: 'event', event: 'linkedDevicesChanged', data: null })
        // Write access came from a sibling answering personalWriterRequest
        // (TODO #209), so the first device's `complete` may never arrive.
        // Finish pairing here unless it does within 5 s.
        setTimeout(() => {
          if (_pairSession?.role === 'secondary' && _pairSession.granted && !_pairSession.completed) {
            console.log('[pair] writable without complete; finishing pairing')
            _handlePairComplete().catch(() => {})
          }
        }, 5000)
        runPersonalConsolidation(true).catch(e => console.warn('[consolidate] writable sweep:', e.message))
        scheduleMoveCheck(500)
        setTimeout(() => {
          if (personalBase === base) replaceRetiredDeviceRow().catch(e => console.warn('[personal] retired device row:', e.message))
        }, 2500)
      })
    }
    if (meta.value.old) openOldPersonalBase().catch(e => console.warn('[move] old store:', e.message))
    scheduleMoveCheck(6000)
    // Backfill identity-scoped profile record for installs that enabled
    // personal sync before the identityProfile keyspace existed. Idempotent.
    seedIdentityProfileIfNeeded().catch(e => console.warn('[personal] identityProfile seed:', e.message))
    // deviceMeta seed (TODO #95) — deferred ~2.5s past open to dodge the
    // truncate-vs-prologue window noted in DECISIONS 2026-04-26 (the crash
    // only triggered on appends *immediately* after open, on already-paired
    // secondaries with un-indexed chain state). Idempotent + flag-guarded,
    // so a missed seed (timer never fired before runtime exit) just retries
    // on next boot. Pair-completion paths also call this directly as
    // belt-and-suspenders for fresh secondaries.
    setTimeout(() => {
      if (personalBase === base) replaceRetiredDeviceRow().catch(e => console.warn('[personal] retired device row:', e.message))
      repairReusedPersonalCore().catch(e => console.warn('[personal] core repair:', e.message))
      seedDeviceMetaIfNeeded().catch(e => console.warn('[personal] deviceMeta seed:', e.message))
    }, 2500)
    // Phase A: converge group-writer redundancy soon after the base opens so a
    // primary (already writable) publishes + cross-grants without waiting a full
    // realtime-tick interval. Deferred past the deviceMeta seed to stay clear of
    // the same post-open append race. No-op while still read-only (secondary).
    setTimeout(() => {
      runGroupWriterRedundancyTick().catch(e => console.warn('[xgrant] open sweep:', e.message))
    }, 3500)
    // Backup-integrity (TODO #11) and secondary catch-up (TODO #191):
    // consolidate pending personal records shortly after open so changes sync
    // without waiting a full realtime-tick interval. No-op while read-only.
    setTimeout(() => {
      runPersonalConsolidation(true).catch(e => console.warn('[consolidate] open sweep:', e.message))
    }, 4500)
    // Drop personal-base groupMembership entries pointing at groups this device
    // was kicked from or has locally deleted. Without this sweep, kicks that
    // landed before the live self-kick path existed (or during sync replay)
    // leave stale pointers that paired siblings auto-join into ghost groups.
    cleanupStalePersonalGroups().catch(e => console.warn('[personal] cleanup sweep:', e.message))
    // Repair groups already damaged by the encryptionKey strip. apply() only
    // fires for newly-linearised nodes, so a device whose groupMembership op was
    // applied before the preserve fix landed would never self-heal without this
    // sweep on every personal-base open.
    backfillMissingGroupEncryptionKeys()
      .catch(e => console.warn('[personal] encryptionKey backfill sweep:', e.message))
    // Self-heal any stale `deviceMetaHidden:{localKey}` marker — local writer
    // is never hidden in our model. Could exist on installs where a sibling's
    // remove was applied before the apply-skip-self fix landed.
    try {
      const localKey = base?.local?.key ? b4a.toString(base.local.key, 'hex') : null
      if (localKey) await db.del('deviceMetaHidden:' + localKey).catch(() => {})
    } catch (e) { console.warn('[personal] self-heal hidden marker:', e.message) }
    return base
  } catch (e) {
    console.error('[personal] open failed:', e.message)
    return null
  }
}

// ── Moving linked devices to an encrypted store ──────────────────────────────
// TODO #268, DECISIONS.md 2026-12-29. Autobase cannot encrypt a base that exists,
// so devices linked before encryption move to a new one:
//
//  1. Each device says in its list row that it can move (publishMoveRow).
//  2. Once all of them have, one copies the old view into a new encrypted base
//     and adds `personalMove` to the old one: the key, sealed for each device,
//     and how many entries of each device the copy includes (startMove).
//  3. Each device that sees it switches, the first one too, and sends again what
//     the copy does not include (followMove, sendCarried). A sibling gives it
//     write access (personalWriterRequest, TODO #209).
//  4. The old base stays open next to the new one, as `old` in
//     personalMeta:bootstrap, until every device has switched (finishMove).
const MOVE_TURN_MS = 60 * 1000
const MOVE_ROW_REPEAT_MS = 7 * 24 * 60 * 60 * 1000
const MOVE_BATCH = 200
// This device can lack parts of a large view that only the others have. A check
// gives up on them after this time and the next one goes on: closing the app and
// starting a link wait for a running check.
const MOVE_READ = { timeout: 2000 }
const MOVE_CLOSE_MS = 2500
const keyToHex = key => b4a.toString(key, 'hex')
let _moveRun = null // settles when the running check is done
let _moveTimer = null
let _moveReadySince = 0
let _moveRowAgain = false // another device may have skipped this one's row

function scheduleMoveCheck (ms) {
  if (!MOVE_LINKED_DEVICES) return
  clearTimeout(_moveTimer)
  _moveTimer = setTimeout(checkMove, ms)
}

function checkMove () {
  if (!MOVE_LINKED_DEVICES || !db || _shuttingDown || _pairSession || _startingOver) return
  _moveRun ??= _checkMove()
    .catch(e => console.warn('[move]', e?.message))
    .finally(() => { _moveRun = null })
  return _moveRun
}

async function _checkMove () {
  const meta = (await db.get('personalMeta:bootstrap'))?.value
  // A device that has to change its own core first (TODO #210) does that first.
  if (!meta || meta.retiredWriter || !personalBase || personalBase.closing || personalBase._reusedOwnCore) return
  if (meta.old && !oldPersonalBase) return
  const listed = await publishMoveRow(meta)
  const source = oldPersonalBase ?? (personalBase.encryptionKey ? null : personalBase)
  if (!source) return
  await source.update()
  const move = pickMove(await movesOf(source))
  if (move && move.to !== meta.key) return followMove(source, move, meta)
  if (oldPersonalBase) return finishMove(move, meta, listed)
  if (listed && personalBase.writable) await startMove()
}

async function movesOf (base) {
  const moves = []
  if (!base) return moves
  for await (const { value } of base.view.createReadStream({ gt: MOVE_PREFIX, lt: MOVE_PREFIX + '\xff' }, MOVE_READ)) moves.push(value)
  return moves
}

// This device's list row, with what a move needs to know. True once it is there.
// Repeated when another device's first row arrives, and each week: a device that
// was fast-forwarded past it has not seen it.
async function publishMoveRow (meta) {
  if (!personalBase.writable) return false
  const row = (await db.get('deviceMeta:' + keyToHex(personalBase.local.key)))?.value
  const was = meta.old?.writer
  if (!_moveRowAgain && canMove(row) && row.sealKey === keyToHex(personalBase.local.keyPair.publicKey) && (!was || row.was === was) &&
      Date.now() - row.updatedAt < MOVE_ROW_REPEAT_MS) return true
  _moveRowAgain = false
  await personalBaseAppendDeviceMeta({ ...(row ? {} : meta.old?.row), was, refresh: true })
  return false
}

// Every device that can write to `base`: { writer, length, row, hidden }.
async function personalWriters (base) {
  const own = keyToHex(base.local.key)
  const out = []
  for await (const { key, value } of base.system.list()) {
    const writer = keyToHex(key)
    if (value.isRemoved || (await db.get('blockedWriter:personal:' + writer))?.value) continue
    out.push({
      writer,
      length: value.length,
      row: (await db.get('deviceMeta:' + writer))?.value ?? null,
      hidden: writer !== own && !!(await db.get('deviceMetaHidden:' + writer))?.value,
    })
  }
  return out
}

// writerKey -> 'update' (its version cannot move yet) or 'open' (it has not
// switched yet), for the linked-devices list.
async function devicesToWaitFor () {
  const out = new Map()
  if (!MOVE_LINKED_DEVICES || !personalBase || (personalBase.encryptionKey && !oldPersonalBase)) return out
  const own = keyToHex(personalBase.local.key)
  const arrived = oldPersonalBase ? await arrivedWriters() : null
  for (const d of await personalWriters(oldPersonalBase ?? personalBase)) {
    if (d.hidden || d.writer === own) continue
    if (arrived ? !arrived.has(d.writer) : !canMove(d.row)) out.set(d.writer, arrived ? 'open' : 'update')
  }
  return out
}

// Old writer key -> new one, for each device that has switched.
async function arrivedWriters () {
  const { old } = (await db.get('personalMeta:bootstrap')).value
  const out = new Map([[old?.writer, keyToHex(personalBase.local.key)]])
  for await (const { value } of db.createReadStream({ gt: 'deviceMeta:', lt: 'deviceMeta:\xff' })) {
    if (value?.was && await personalBase.system.get(b4a.from(value.writerKey, 'hex'))) out.set(value.was, value.writerKey)
  }
  return out
}

async function appendAll (base, ops) {
  for (let i = 0; i < ops.length; i += MOVE_BATCH) {
    if (!await safeAppend(base, ops.slice(i, i + MOVE_BATCH), 'move')) return false
  }
  return true
}

async function startMove () {
  const old = personalBase
  // Read before the view: the view may then hold more than `seen` says, never less.
  const writers = await personalWriters(old)
  if (writers.some(d => !d.hidden && !canMove(d.row))) { _moveReadySince = 0; return }
  // One device after the other, so that two rarely start at the same time.
  _moveReadySince ||= Date.now()
  const own = keyToHex(old.local.key)
  const turn = writers.filter(d => !d.hidden).map(d => d.writer).sort().indexOf(own)
  if (turn < 0 || Date.now() - _moveReadySince < turn * MOVE_TURN_MS) return

  const ns = joinedNamespace(_hex32())
  const base = await newPersonalBase(ns, null, _hex32(), { viewOnly: true })
  const view = old.view.snapshot()
  try {
    await base.ready()
    const ops = []
    for await (const { key, value } of view.createReadStream({}, MOVE_READ)) {
      const type = key.startsWith(LEFT_PREFIX) ? 'groupMembership' : personalRowType(key)
      if (type) ops.push({ op: 'put', type, key, value })
    }
    console.log('[move] copying', ops.length, 'records to an encrypted store')
    if (!await appendAll(base, ops)) throw new Error('the copy could not be saved')
    await base.update()
    let copied = 0
    for await (const _ of base.view.createReadStream()) copied++ // eslint-disable-line no-unused-vars
    if (copied !== ops.length) throw new Error('the copy holds ' + copied + ' of ' + ops.length + ' records')

    const to = keyToHex(base.key)
    const secret = { key: to, enc: keyToHex(base.encryptionKey) }
    const sealed = {}
    // This device needs the name of the namespace too: only it can write there yet.
    for (const d of writers) if (canMove(d.row)) sealed[d.writer] = sealFor(d.row.sealKey, d.writer === own ? { ...secret, ns } : secret)
    const seen = Object.fromEntries(writers.map(d => [d.writer, d.length]))
    await base.close()
    console.log('[move] copy ready')
    if (await safeAppend(old, { op: 'put', type: 'personalMove', key: MOVE_PREFIX + to, value: { to, sealed, seen } }, 'move')) {
      console.log('[move] announced', to.slice(0, 16) + '…')
      scheduleMoveCheck(200)
    }
  } finally {
    await view.close()
    if (!base.closed) await base.close()
  }
}

async function followMove (source, move, meta) {
  const writer = keyToHex(source.local.key)
  const secret = move.sealed[writer] ? openSealed(move.sealed[writer], source.local.keyPair) : null
  // Left out, as a device linked meanwhile is: another one adds it (finishMove).
  if (secret?.key !== move.to) return
  const from = personalBase
  const row = (await db.get('deviceMeta:' + keyToHex(from.local.key)))?.value
  // Changes this device could not send at the time become entries of its own first.
  await runPersonalConsolidation(true)
  while (_consolidating) await new Promise(resolve => setTimeout(resolve, 50))
  await markViewPublished(from)
  const unsent = await takeUnseen(from, from === source ? move.seen : {})
  const carry = (await db.get('personalMeta:carry'))?.value ?? []
  await db.put('personalMeta:carry', [...carry, ...unsent])
  console.log('[move] switching,', unsent.length, 'own entries to send again')
  await db.put('personalMeta:bootstrap', {
    key: secret.key,
    enc: secret.enc,
    ns: secret.ns ?? joinedNamespace(secret.key),
    createdAt: Date.now(),
    // Whichever device made the new store, a second one stays the second one:
    // it must not put itself into its owner's entry in shared calendars.
    ...(meta.adoptedFromPair ? { adoptedFromPair: true } : {}),
    old: {
      ...(meta.old ?? { key: meta.key, writer, ...(meta.ns ? { ns: meta.ns } : {}) }),
      row: { nickname: row?.nickname ?? '', pairedAt: row?.pairedAt ?? meta.createdAt },
    },
  })
  // Off a store that lost to another one: its list rows go too.
  if (from !== source) for (const d of await personalWriters(from)) if (d.row) await db.del('deviceMeta:' + d.writer)
  personalBase = null
  await swarm.leave(b4a.from(personalAddress(from), 'hex'))
  await from.close()
  console.log('[move] switched to', secret.key.slice(0, 16) + '…')
  await ensurePersonalBase()
  scheduleMoveCheck(1000)
  send({ type: 'event', event: 'linkedDevicesChanged', data: null })
}

// Note for every record the shared base has that this device got it from there.
// Without that, one deleted on the new store would count as made here and unsent.
async function markViewPublished (base) {
  const batch = db.batch()
  for await (const { key, value } of base.view.createReadStream({}, MOVE_READ)) {
    const type = personalRowType(key)
    if (type === 'event' || type === 'note') await batch.put(publishedKey(type, key), { updatedAt: value?.updatedAt ?? 0 })
    if (type === 'reminders') await batch.put(publishedKey(type, key), { token: JSON.stringify(value) })
  }
  await batch.flush()
}

// The entries of `base` that a copy does not include. This device's own are
// returned, to be sent again. For the others, forget that they were shared:
// consolidation then sends a record that the new store still lacks.
async function takeUnseen (base, seen) {
  const own = new Map() // the last one for each record
  const cores = new Map([[keyToHex(base.local.key), base.local]])
  for (const w of base.activeWriters) if (!cores.has(keyToHex(w.core.key))) cores.set(keyToHex(w.core.key), w.core)
  for (const [writer, core] of cores) {
    for (let i = seen[writer] ?? 0; i < core.length; i++) {
      const block = await core.get(i, { wait: false }).catch(() => null)
      if (!block?.node?.value) continue
      const op = JSON.parse(b4a.toString(block.node.value))
      const type = !op?.key ? null : op.key.startsWith(LEFT_PREFIX) ? 'groupMembership' : personalRowType(op.key)
      if (!type || type !== op.type) continue
      if (core === base.local) own.set(op.key, op)
      if (op.op === 'put' && ['event', 'reminders', 'note'].includes(type)) await db.del(publishedKey(type, op.key))
    }
  }
  return [...own.values()]
}

// True once everything this device had to send again is on the new store.
async function sendCarried () {
  const carry = (await db.get('personalMeta:carry'))?.value
  if (!carry) return true
  if (!personalBase.writable) return false
  await personalBase.update()
  const ops = []
  for (const op of carry) if (shouldCarry(op, (await personalBase.view.get(op.key, MOVE_READ))?.value)) ops.push(op)
  if (!await appendAll(personalBase, ops)) return false
  await db.del('personalMeta:carry')
  console.log('[move] sent', ops.length, 'of', carry.length, 'own entries again')
  runPersonalConsolidation(true).catch(e => console.warn('[consolidate] after move:', e.message))
  return true
}

async function finishMove (move, meta, listed) {
  if (!move) return
  const sent = await sendCarried()
  const arrived = await arrivedWriters()
  const writers = await personalWriters(oldPersonalBase)
  for (const { writer, hidden } of writers) {
    if (!arrived.has(writer)) continue
    if (hidden) await db.put('deviceMetaHidden:' + arrived.get(writer), { ts: Date.now() })
    for (const prefix of ['deviceMeta:', 'deviceMetaHidden:', 'pairedWriter:']) {
      if (await db.get(prefix + writer)) await db.del(prefix + writer)
    }
  }
  // Devices the move left out.
  const late = writers.filter(d => !arrived.has(d.writer) && !move.sealed[d.writer] && canMove(d.row))
  if (late.length && oldPersonalBase.writable) {
    const secret = { key: meta.key, enc: meta.enc }
    const sealed = Object.fromEntries(late.map(d => [d.writer, sealFor(d.row.sealKey, secret)]))
    await safeAppend(oldPersonalBase, { op: 'put', type: 'personalMove', key: MOVE_PREFIX + move.to, value: { to: move.to, sealed, seen: move.seen } }, 'move')
  }
  if (!sent || !listed || writers.some(d => !d.hidden && !arrived.has(d.writer))) return
  await deleteOldPersonalBase(meta)
}

async function openOldPersonalBase () {
  const { old } = (await db.get('personalMeta:bootstrap')).value
  if (!old || oldPersonalBase) return
  if (old.purge) return purgeOldPersonalBase()
  const base = await newPersonalBase(personalNamespace(old), old.key, null, { viewOnly: true })
  await base.ready()
  attachConflictListeners(base)
  oldPersonalBase = base
  swarm.join(b4a.from(old.key, 'hex'), { server: true, client: true })
  scheduleMoveCheck(1000)
}

async function closeOldPersonalBase () {
  const base = oldPersonalBase
  oldPersonalBase = null
  if (!base) return
  await swarm.leave(base.key)
  await base.close()
}

async function deleteOldPersonalBase (meta) {
  const base = oldPersonalBase
  const cores = new Set()
  const add = key => { if (key) cores.add(keyToHex(key)) }
  const { discoveryKey } = require('hypercore-crypto')
  add(discoveryKey(base.key))
  for await (const { key } of base.system.list()) add(discoveryKey(key))
  for (const core of [base.local, base.system.core, base.view.core]) add(core.discoveryKey)
  for await (const key of store.list(store.namespace(personalNamespace(meta.old)).ns)) add(key)
  // Written down first: a restart from here on goes on deleting.
  await db.put('personalMeta:bootstrap', { ...meta, old: { ...meta.old, purge: [...cores] } })
  console.log('[move] every device has switched, deleting the old store')
  await closeOldPersonalBase()
  await purgeOldPersonalBase()
}

async function purgeOldPersonalBase () {
  const { old, ...meta } = (await db.get('personalMeta:bootstrap')).value
  for (const key of old.purge) await purgeCore(b4a.from(key, 'hex')).catch(e => console.warn('[move] purge:', e.message))
  await db.put('personalMeta:bootstrap', meta)
  console.log('[move] done')
  send({ type: 'event', event: 'linkedDevicesChanged', data: null })
}

// Hypercore 11.26 has a broken session.purge(), so find the core's place in
// storage and delete it there.
async function purgeCore (discoveryKey) {
  await sharedCalendars.release(discoveryKey)
  const core = store.get({ discoveryKey })
  await core.ready()
  const sessionStorage = core.state?.storage
  const storeStorage = sessionStorage?.store ?? store.storage
  const ptr = sessionStorage?.core
  try { await core.close() } catch {}
  if (!ptr || !storeStorage?.deleteCore) throw new Error('no ptr/storage')
  await storeStorage.deleteCore(ptr)
}

// IPC: user-initiated. Creates the personal base on first enable, runs the
// one-time migration of existing personal-scope data, and joins the swarm.
// Idempotent — second call is a no-op.
async function enablePersonalSync () {
  if (personalBase) return { enabled: true, writable: personalBase.writable, bootstrap: b4a.toString(personalBase.key, 'hex') }
  const existing = await db.get('personalMeta:bootstrap').catch(() => null)
  if (existing?.value?.key) {
    await ensurePersonalBase()
    return { enabled: true, writable: !!personalBase?.writable, bootstrap: existing.value.key }
  }
  // First-time enable on this install: mint a fresh Autobase.
  return createPersonalBase()
}

async function createPersonalBase (ns = null) {
  const base = await newPersonalBase(personalNamespace({ ns }), null, _hex32())
  await base.ready()
  attachConflictListeners(base)
  const bootstrapHex = b4a.toString(base.key, 'hex')
  // The base's own key: Autobase keeps the one it was first opened with.
  const enc = b4a.toString(base.encryptionKey, 'hex')
  await db.put('personalMeta:bootstrap', { key: bootstrapHex, enc, createdAt: Date.now(), ...(ns ? { ns } : {}) })
  watchFastForward('personalViewCopied:' + bootstrapHex, base, fastForwarded => copyPersonalViewToLocal(base, fastForwarded))
  personalBase = base
  await joinPersonalSwarm()
  await migratePersonalData().catch(e => console.warn('[personal] migration error:', e.message))
  console.log('[personal] created base', bootstrapHex.slice(0, 16) + '…')
  return { enabled: true, writable: base.writable, bootstrap: bootstrapHex }
}

// IPC (TODO #233): the history the linked devices share cannot be read any
// more, so no device can catch up on it. Make a new personal base from what
// this device has saved. The user then links the other devices again.
let _startingOver = null
function startLinkingOver () {
  _startingOver ??= _startLinkingOver().finally(() => { _startingOver = null })
  return _startingOver
}
async function _startLinkingOver () {
  await _moveRun
  if ((await cancelPairing()).active) throw new Error('startLinkingOver: a device is being linked')
  await clearDeviceRows()
  await leavePersonalBase()
  await db.del('personalMeta:migrated')
  await db.del('personalMeta:identityProfileSeeded')
  const res = await createPersonalBase(joinedNamespace(_hex32()))
  await seedDeviceMetaIfNeeded()
  send({ type: 'event', event: 'linkedDevicesChanged', data: null })
  return res
}

// The linked-devices list belongs to one base. Keeps this device's own name for
// its row in the next one (seedDeviceMetaIfNeeded).
async function clearDeviceRows () {
  const meta = (await db.get('personalMeta:bootstrap'))?.value
  const localKey = personalBase ? b4a.toString(personalBase.local.key, 'hex') : meta && !meta.ns ? (await defaultLocalCore(meta)).key : null
  const nickname = localKey && (await db.get('deviceMeta:' + localKey))?.value?.nickname
  if (nickname) await db.put('personalMeta:deviceName', nickname)
  for (const prefix of ['deviceMeta:', 'deviceMetaHidden:', 'pairedWriter:']) {
    for await (const { key } of db.createReadStream({ gt: prefix, lt: prefix + '\xff' })) await db.del(key)
  }
}

async function getPersonalSyncStatus () {
  const meta = await db.get('personalMeta:bootstrap').catch(() => null)
  if (!meta?.value?.key) return { enabled: false }
  return {
    enabled: true,
    // A base that closed itself still says it is writable.
    writable: !!personalBase?.writable && !personalBase.closing,
    bootstrap: meta.value.key,
    migrated: !!(await db.get('personalMeta:migrated').catch(() => null))?.value,
  }
}

async function joinPersonalSwarm () {
  if (!personalBase || !swarm) return
  const address = personalAddress(personalBase)
  swarm.join(b4a.from(address, 'hex'), { server: true, client: true })
  console.log('[personal] joined swarm topic', address.slice(0, 16) + '…')
}

// Stream existing personal-scope records into the newly-created Autobase so
// siblings paired later see everything the user had before going multi-device.
// Idempotent — guarded by personalMeta:migrated. Skips events that live in any
// group (those are already in a group Autobase, not the personal base's scope).
async function migratePersonalData () {
  if (!personalBase || !personalBase.writable) return
  const already = await db.get('personalMeta:migrated').catch(() => null)
  if (already?.value) return
  let eventCount = 0, reminderCount = 0, noteCount = 0, groupCount = 0
  // Events
  for await (const { key, value } of db.createReadStream({ gt: NS.events, lt: NS.events + '\xff' })) {
    if (value?.groups && value.groups.length > 0) continue
    if (value?.isShadow) continue
    if (await safeAppend(personalBase, { op: 'put', type: 'event', key, value }, 'migrate:event')) {
      await db.put('consolidated:' + value.id, { updatedAt: value.updatedAt ?? 0 }).catch(() => {})
      eventCount++
    }
  }
  // Deleted tombstones - each becomes a 'del event' op keyed by the tombstoned id
  for await (const { key, value } of db.createReadStream({ gt: NS.deleted, lt: NS.deleted + '\xff' })) {
    const eid = key.slice(NS.deleted.length)
    const date = value?.date
    if (!eid || !date) continue
    if (await safeAppend(personalBase, { op: 'del', type: 'event', key: NS.events + date + ':' + eid }, 'migrate:delEvent')) {
      await db.put('cons:del:' + eid, { ts: value?.ts ?? Date.now() }).catch(() => {})
    }
  }
  // Reminders
  for await (const { key, value } of db.createReadStream({ gt: 'reminders:', lt: 'reminders:\xff' })) {
    const rid = key.slice('reminders:'.length)
    if (await safeAppend(personalBase, { op: 'put', type: 'reminders', key, value }, 'migrate:reminders')) {
      if (rid) await db.put('cons:rem:' + rid, { token: JSON.stringify(value) }).catch(() => {})
      reminderCount++
    }
  }
  // Private notes
  for await (const { key, value } of db.createReadStream({ gt: NS.privateNotes, lt: NS.privateNotes + '\xff' })) {
    const nid = key.slice(NS.privateNotes.length)
    if (await safeAppend(personalBase, { op: 'put', type: 'note', key, value }, 'migrate:note')) {
      if (nid) await db.put('cons:note:' + nid, { updatedAt: value?.updatedAt ?? 0 }).catch(() => {})
      noteCount++
    }
  }
  // Personal calendars (TODO #189), made before this device had a personal base.
  {
    const p = calendarsLib.CALENDAR_KEY_PREFIX
    for await (const { value } of db.createReadStream({ gt: p, lt: p + '\xff' })) {
      if (!value?.id) continue
      if (await safeAppend(personalBase, { op: 'put', type: 'personalCalendar', key: calendarsLib.calendarKey(value.id), value }, 'migrate:calendar')) {
        await db.put('cons:cal:' + value.id, { updatedAt: value.updatedAt ?? 0 }).catch(() => {})
      }
    }
  }
  // Web calendar subscriptions (TODO #189 phase 2).
  {
    const p = webCalLib.SUBSCRIPTION_KEY_PREFIX
    for await (const { value } of db.createReadStream({ gt: p, lt: p + '\xff' })) {
      if (!value?.id) continue
      if (await safeAppend(personalBase, { op: 'put', type: 'subscription', key: webCalLib.subscriptionKey(value.id), value }, 'migrate:subscription')) {
        await db.put('cons:sub:' + value.id, { updatedAt: value.updatedAt ?? 0 }).catch(() => {})
      }
    }
  }
  // Group membership (one entry per group the user is currently in)
  for await (const { value } of db.createReadStream({ gt: NS.groups, lt: NS.groups + '\xff' })) {
    if (!value?.id || !value?.groupKey) continue
    await safeAppend(personalBase, { op: 'put', type: 'groupMembership', key: 'personalGroups:' + value.id, value: { groupId: value.id, groupKey: value.groupKey, ...(value.encryptionKey ? { encryptionKey: value.encryptionKey } : {}), joinedAt: value.joinedAt ?? Date.now() } })
    groupCount++
  }
  // Identity-scoped profile fields (name, avatar). Seed once so a sibling
  // paired later sees the current identity display even before the user edits.
  await seedIdentityProfileIfNeeded()
  await db.put('personalMeta:migrated', { ts: Date.now(), counts: { events: eventCount, reminders: reminderCount, notes: noteCount, groups: groupCount } })
  console.log('[personal] migration complete:', { eventCount, reminderCount, noteCount, groupCount })
}

// Additive, idempotent seed of the identity-scoped profile record. Runs every
// boot once personalBase is open. Guarded by personalMeta:identityProfileSeeded
// so installs that migrated pre-Task-2 still seed once. Skips if a sibling has
// already replicated an identityProfile into the view.
async function seedIdentityProfileIfNeeded () {
  if (!personalBase?.writable) return
  const already = await db.get('personalMeta:identityProfileSeeded').catch(() => null)
  if (already?.value) return
  // If a sibling device already authored an identityProfile, don't overwrite.
  const viewExisting = await personalBase.view.get('identityProfile').catch(() => null)
  if (viewExisting?.value) {
    await db.put('personalMeta:identityProfileSeeded', { ts: Date.now() })
    return
  }
  const prof = (await db.get(NS.profile).catch(() => null))?.value
  const name = prof?.name ?? ''
  const avatar = prof?.avatar ?? ''
  if (!name && !avatar) {
    // Nothing meaningful to seed yet — leave the flag unset so the next
    // updateProfile pass can be the first write (marks seeded implicitly).
    return
  }
  await personalBaseAppendIdentityProfile({
    name, avatar,
    updatedAt: prof?.updatedAt ?? prof?.createdAt ?? Date.now(),
  })
  await db.put('personalMeta:identityProfileSeeded', { ts: Date.now() })
}

// Append helpers — each no-ops if personal base isn't open or isn't writable.
// Callers (putEvent, putReminders, etc.) invoke these alongside their local DB
// write; the apply function mirrors back to local DB on other devices.

async function personalBaseAppendEvent (event) {
  if (!personalBase?.writable) return false
  if (event.groups && event.groups.length > 0) return false // group-scope, not personal
  const key = NS.events + event.date + ':' + event.id
  try { return await safeAppend(personalBase, { op: 'put', type: 'event', key, value: event }, 'personal:event') }
  catch (e) { console.warn('[personal] append event failed:', e.message); return false }
}

// Consolidation sweep (TODO #11 backup-integrity, TODO #191 secondary catch-up).
//
// On the primary (local.key === base.key), re-publishes personal-scope records
// that arrived from OTHER devices into THIS device's own writer core so a
// freshly paired device can still recover them if a sibling was wiped.
//
// On a secondary (local.key !== base.key), only publishes local records that
// are missing from or newer than personalBase.view - covering writes saved
// right after pairing before personalBase.writable became true, without
// duplicating records already present in the shared view.
//
// Idempotent via cons:* / consolidated:* markers; own-authored records are
// pre-marked when their append actually succeeds.
let _lastConsolidationTs = 0
let _consolidating = false
let _consolidationPending = false
async function runPersonalConsolidation (force = false) {
  if (!personalBase?.writable) return
  if (_consolidating) {
    if (force) _consolidationPending = true
    return
  }
  // Throttle the full local-DB scan: the realtime tick fires every 15s but
  // consolidation only needs to chase newly-arrived sibling data, so cap it.
  const now = Date.now()
  if (!force && now - _lastConsolidationTs < 60000) return
  _consolidating = true
  _lastConsolidationTs = now
  try {
    const base = personalBase
    if (!base?.writable) return
    await sendLeaves()
    const isPrimary = b4a.equals(base.local.key, base.key)
    const view = base.view
    const readView = async (key) => {
      if (isPrimary || !view) return null
      return (await view.get(key).catch(() => null))?.value ?? null
    }

    let n = 0
    const c = { ev: 0, del: 0, rem: 0, note: 0, noteDel: 0, cal: 0, sub: 0 }

    // (1) Events - personal-scope event puts (LWW by updatedAt).
    for await (const { value: ev } of db.createReadStream({ gt: NS.events, lt: NS.events + '\xff' })) {
      if (!ev?.id || !ev?.date || ev.isShadow) continue
      if (ev.groups && ev.groups.length) continue // group-scope lives in group bases
      const marker = (await db.get('consolidated:' + ev.id).catch(() => null))?.value
      if ((marker?.updatedAt ?? -1) >= (ev.updatedAt ?? 0)) continue
      const viewEv = await readView(NS.events + ev.date + ':' + ev.id)
      const action = decideEventConsolidation({ isPrimary, marker, local: ev, view: viewEv })
      if (action === 'skip') continue
      if (action === 'markOnly') {
        await db.put('consolidated:' + ev.id, { updatedAt: ev.updatedAt ?? 0 }).catch(() => {})
        continue
      }
      if (await personalBaseAppendEvent(ev).catch(() => false)) {
        await db.put('consolidated:' + ev.id, { updatedAt: ev.updatedAt ?? 0 }).catch(() => {})
        n++; c.ev++
      }
    }

    // (2) Event tombstones - re-publish deletions so a deleted event cannot
    // resurrect from a previously consolidated put or stay alive after a
    // pre-writable delete.
    for await (const { key, value: tomb } of db.createReadStream({ gt: NS.deleted, lt: NS.deleted + '\xff' })) {
      const id = key.slice(NS.deleted.length)
      if (!id || !tomb?.date) continue
      const mk = 'cons:del:' + id
      const marker = (await db.get(mk).catch(() => null))?.value
      if (marker) continue
      const viewEv = await readView(NS.events + tomb.date + ':' + id)
      const action = decideTombstoneConsolidation({ isPrimary, marker, local: tomb, view: viewEv })
      if (action === 'skip') continue
      if (action === 'markOnly') {
        await db.put(mk, { ts: tomb.ts ?? now }).catch(() => {})
        continue
      }
      if (await personalBaseDeleteEvent(tomb.date, id).catch(() => false)) {
        await db.put(mk, { ts: tomb.ts ?? now }).catch(() => {})
        n++; c.del++
      }
    }

    // (3) Reminders - no updatedAt on the value, so compare a serialized token.
    for await (const { key, value } of db.createReadStream({ gt: 'reminders:', lt: 'reminders:\xff' })) {
      const id = key.slice('reminders:'.length)
      if (!id) continue
      const token = JSON.stringify(value)
      const marker = (await db.get('cons:rem:' + id).catch(() => null))?.value
      if (marker?.token === token) continue
      const viewRem = await readView('reminders:' + id)
      const action = decideReminderConsolidation({ isPrimary, marker, token, view: viewRem })
      if (action === 'skip') continue
      if (action === 'markOnly') {
        await db.put('cons:rem:' + id, { token }).catch(() => {})
        continue
      }
      if (await personalBaseAppendReminders(id, value).catch(() => false)) {
        await db.put('cons:rem:' + id, { token }).catch(() => {})
        n++; c.rem++
      }
    }

    // (4) Private notes - puts (LWW by updatedAt) ...
    const liveNotes = new Set()
    for await (const { key, value } of db.createReadStream({ gt: NS.privateNotes, lt: NS.privateNotes + '\xff' })) {
      const id = key.slice(NS.privateNotes.length)
      if (!id) continue
      liveNotes.add(id)
      const marker = (await db.get('cons:note:' + id).catch(() => null))?.value
      if ((marker?.updatedAt ?? -1) >= (value?.updatedAt ?? 0)) continue
      const viewNote = await readView(NS.privateNotes + id)
      const action = decideNoteConsolidation({ isPrimary, marker, local: value, view: viewNote })
      if (action === 'skip') continue
      if (action === 'markOnly') {
        await db.put('cons:note:' + id, { updatedAt: value?.updatedAt ?? 0 }).catch(() => {})
        continue
      }
      if (await personalBaseAppendNote(id, value).catch(() => false)) {
        await db.put('cons:note:' + id, { updatedAt: value?.updatedAt ?? 0 }).catch(() => {})
        n++; c.note++
      }
    }
    // ... and note removals: a cons:note marker with no live note means a
    // sibling or an unwritable local edit deleted it.
    for await (const { key } of db.createReadStream({ gt: 'cons:note:', lt: 'cons:note:\xff' })) {
      const id = key.slice('cons:note:'.length)
      if (!id || liveNotes.has(id)) continue
      const viewNote = await readView(NS.privateNotes + id)
      const action = decideNoteDeletionConsolidation({ isPrimary, view: viewNote })
      if (action === 'clearMarker') {
        await db.del('cons:note:' + id).catch(() => {})
        continue
      }
      if (await personalBaseAppendNote(id, null).catch(() => false)) {
        await db.del('cons:note:' + id).catch(() => {})
        n++; c.noteDel++
      }
    }

    // (5) Personal calendars (TODO #189) - LWW rows, deletes are soft, so puts only.
    {
      const p = calendarsLib.CALENDAR_KEY_PREFIX
      for await (const { value } of db.createReadStream({ gt: p, lt: p + '\xff' })) {
        if (!value?.id) continue
        const marker = (await db.get('cons:cal:' + value.id).catch(() => null))?.value
        if ((marker?.updatedAt ?? -1) >= (value.updatedAt ?? 0)) continue
        const viewCal = await readView(calendarsLib.calendarKey(value.id))
        const action = decideLwwRowConsolidation({
          isPrimary, marker, local: value, view: viewCal, pickNewer: calendarsLib.newerCalendar,
        })
        if (action === 'skip') continue
        if (action === 'markOnly') {
          await db.put('cons:cal:' + value.id, { updatedAt: value.updatedAt ?? 0 }).catch(() => {})
          continue
        }
        if (await personalBaseAppendCalendar(value).catch(() => false)) {
          await db.put('cons:cal:' + value.id, { updatedAt: value.updatedAt ?? 0 }).catch(() => {})
          n++; c.cal++
        }
      }
    }
    // (6) Web calendar subscriptions (TODO #189 phase 2), same shape.
    {
      const p = webCalLib.SUBSCRIPTION_KEY_PREFIX
      for await (const { value } of db.createReadStream({ gt: p, lt: p + '\xff' })) {
        if (!value?.id) continue
        const marker = (await db.get('cons:sub:' + value.id).catch(() => null))?.value
        if ((marker?.updatedAt ?? -1) >= (value.updatedAt ?? 0)) continue
        const viewSub = await readView(webCalLib.subscriptionKey(value.id))
        const action = decideLwwRowConsolidation({
          isPrimary, marker, local: value, view: viewSub, pickNewer: webCalLib.newerSubscription,
        })
        if (action === 'skip') continue
        if (action === 'markOnly') {
          await db.put('cons:sub:' + value.id, { updatedAt: value.updatedAt ?? 0 }).catch(() => {})
          continue
        }
        if (await personalBaseAppendSubscription(value).catch(() => false)) {
          await db.put('cons:sub:' + value.id, { updatedAt: value.updatedAt ?? 0 }).catch(() => {})
          n++; c.sub++
        }
      }
    }

    if (n) {
      console.log(
        '[consolidate] (' + (isPrimary ? 'primary' : 'secondary') + ') published', n,
        'record(s) ev=' + c.ev + ' del=' + c.del + ' rem=' + c.rem +
        ' note=' + c.note + ' noteDel=' + c.noteDel + ' cal=' + c.cal + ' sub=' + c.sub
      )
    }
  } finally {
    _consolidating = false
    if (_consolidationPending) {
      _consolidationPending = false
      runPersonalConsolidation(true).catch(e => console.warn('[consolidate] rerun:', e.message))
    }
  }
}

async function personalBaseDeleteEvent (date, eventId) {
  if (!personalBase?.writable) return false
  const key = NS.events + date + ':' + eventId
  try { return await safeAppend(personalBase, { op: 'del', type: 'event', key }, 'personal:delEvent') }
  catch (e) { console.warn('[personal] del event failed:', e.message); return false }
}

async function personalBaseAppendReminders (eventId, value) {
  if (!personalBase?.writable) return false
  try { return await safeAppend(personalBase, { op: 'put', type: 'reminders', key: 'reminders:' + eventId, value }, 'personal:reminders') }
  catch (e) { console.warn('[personal] append reminders failed:', e.message); return false }
}

async function personalBaseAppendNote (eventId, value) {
  if (!personalBase?.writable) return false
  const key = NS.privateNotes + eventId
  const op = value == null
    ? { op: 'del', type: 'note', key }
    : { op: 'put', type: 'note', key, value }
  try { return await safeAppend(personalBase, op, 'personal:note') }
  catch (e) { console.warn('[personal] append/del note failed:', e.message); return false }
}

async function personalBaseAddGroup (group) {
  if (!personalBase?.writable) return
  if (!group?.id || !group?.groupKey) return
  if (await leaveIfLeftElsewhere(group.id)) return
  const joined = (await db.get('joinedAt:' + group.id).catch(() => null))?.value?.ts
  const leave = (await db.get(LEFT_PREFIX + group.id).catch(() => null))?.value
  const key = 'personalGroups:' + group.id
  // Carry enough metadata for sibling devices to seed a placeholder group
  // record + auto-open the Autobase. Once the group's view replicates,
  // mirrorToLocal overwrites these placeholder fields with canonical values.
  const value = {
    groupId:  group.id,
    groupKey: group.groupKey,
    // Carry the block-encryption key to the user's OWN paired devices so a
    // linked sibling can open the encrypted group. The personal base is shared
    // only among same-identity devices; omitted (undefined) for legacy groups.
    ...(group.encryptionKey ? { encryptionKey: group.encryptionKey } : {}),
    name:     group.name,
    color:    group.color,
    emoji:    group.emoji,
    icon:     group.icon,
    ownerId:  group.ownerId,
    joinedAt: joined ?? group.joinedAt ?? Date.now(),
    ...(leave ? { afterLeave: leave.leftAt } : {}),
  }
  try { await safeAppend(personalBase, { op: 'put', type: 'groupMembership', key, value }) }
  catch (e) { console.warn('[personal] append group failed:', e.message) }
}

async function personalBaseRemoveGroup (groupId) {
  if (!personalBase?.writable) return
  try { await safeAppend(personalBase, { op: 'del', type: 'groupMembership', key: 'personalGroups:' + groupId }) }
  catch (e) { console.warn('[personal] del group failed:', e.message) }
}

// ── Leaving on every linked device (TODO #229) ───────────────────────────────

async function storeLeave (groupId, leftAt) {
  if (!groupId || !leftAt) return
  const key = LEFT_PREFIX + groupId
  const prev = (await db.get(key).catch(() => null))?.value
  if ((prev?.leftAt ?? 0) < leftAt) await db.put(key, { groupId, leftAt })
}

async function recordLeave (groupId) {
  const joined = (await db.get('joinedAt:' + groupId).catch(() => null))?.value?.ts
  const leave = (await db.get(LEFT_PREFIX + groupId).catch(() => null))?.value
  if (hasLeft(leave, joined)) return
  _leaving.add(groupId) // until leaveGroup, which the UI calls next
  await storeLeave(groupId, leaveTime(joined, Date.now()))
  await sendLeaves()
}

// Leaves the personal base does not have yet, such as one made before this
// device could write to it.
async function sendLeaves () {
  if (!personalBase?.writable) return
  for await (const { key, value } of db.createReadStream({ gt: LEFT_PREFIX, lt: LEFT_PREFIX + '\xff' })) {
    const sent = (await personalBase.view.get(key).catch(() => null))?.value
    if ((sent?.leftAt ?? 0) >= value.leftAt) continue
    await safeAppend(personalBase, { op: 'put', type: 'groupMembership', key, value }, 'leave')
  }
}

const _leaving = new Set() // on this device or because of another

// True when this person left the calendar on another device. It then goes from
// this one too.
async function leaveIfLeftElsewhere (groupId) {
  const leave = (await db.get(LEFT_PREFIX + groupId).catch(() => null))?.value
  if (!leave) return false
  const joined = (await db.get('joinedAt:' + groupId).catch(() => null))?.value?.ts
  if (!hasLeft(leave, joined)) return false
  const group = await getGroup(groupId).catch(() => null)
  const me = (await getProfile().catch(() => null))?.id
  if (!group || group.ownerId === me) return false
  if (_leaving.has(groupId)) return true
  _leaving.add(groupId)
  // Not awaited: the caller can be the join this has to wait for.
  ;(async () => {
    console.log('[leave] left on another device:', groupId)
    await Promise.race([_joinInFlight.get(groupId), new Promise(resolve => setTimeout(resolve, 10000))]).catch(() => {})
    // This device may just have announced itself. Let that reach the owner first,
    // who would otherwise add this person after reading that they left.
    await new Promise(resolve => setTimeout(resolve, 3000))
    if (((await getGroup(groupId))?.members ?? []).some(m => m.id === me)) await syncMemberLeft(groupId, me)
    await deleteGroup(groupId)
    await leaveGroup(groupId, { leftElsewhere: true })
    send({ type: 'event', event: 'groupDeleted', data: groupId })
  })().catch(e => console.warn('[leave] left elsewhere:', groupId, e?.message))
    .finally(() => _leaving.delete(groupId))
  return true
}

// ── Multi-device group-writer redundancy (Phase A) ───────────────────────────
// Publishes THIS device's per-group Autobase writer key into the personal base
// so sibling devices (same identity = same mnemonic) that are already writers
// on the group can grant it write access. Makes linked devices functional write
// backups and lets one of the user's own devices re-authorize a wiped sibling
// without an external group member coming online. Keyed by the device's
// personal writer key so siblings never overwrite each other's rows. No-op
// until the personal base is writable; re-published by the periodic sweep once
// it is. Idempotent — skips when the published key is already current.
async function personalBaseAddGroupWriter (groupId, groupWriterKey) {
  if (!personalBase?.writable) return
  if (!groupId || !groupWriterKey) return
  const personalWriterKey = b4a.toString(personalBase.local.key, 'hex')
  const key = 'deviceGroupWriter:' + groupId + ':' + personalWriterKey
  const prev = (await db.get(key).catch(() => null))?.value
  if (prev && prev.groupWriterKey === groupWriterKey) return
  const value = { groupId, groupWriterKey, personalWriterKey, updatedAt: Date.now() }
  try { await safeAppend(personalBase, { op: 'put', type: 'deviceGroupWriter', key, value }) }
  catch (e) { console.warn('[personal] append deviceGroupWriter failed:', e.message) }
}

// Drop this device's group-writer advertisement when it leaves/loses a group.
async function personalBaseRemoveGroupWriter (groupId) {
  if (!personalBase?.writable) return
  const personalWriterKey = b4a.toString(personalBase.local.key, 'hex')
  const key = 'deviceGroupWriter:' + groupId + ':' + personalWriterKey
  try { await safeAppend(personalBase, { op: 'del', type: 'deviceGroupWriter', key }) }
  catch (e) { console.warn('[personal] del deviceGroupWriter failed:', e.message) }
}

// Grant a sibling device's per-group writer key write access on the group's
// Autobase. Safe without an extra identity proof: the sibling key was read from
// OUR personal base, which only our own devices can write to (apply gate). Still
// honors kick state — never re-grants a blocked writer or a group we were
// kicked from — and is idempotent via the durable knownWriter index.
async function maybeCrossGrantGroupWriter (groupId, groupWriterKey, siblingPersonalKey) {
  if (!groupId || !groupWriterKey) return
  const myPersonalKey = personalBase?.local?.key
    ? b4a.toString(personalBase.local.key, 'hex') : null
  // Our own row is granted via the normal owner / writer-announce path.
  if (siblingPersonalKey && myPersonalKey && siblingPersonalKey === myPersonalKey) return
  const base = bases.get(groupId)
  if (!base) return            // group not open on this device
  if (!base.writable) return   // we're not a writer here — can't grant anyone
  const blockedFromGroup = await db.get('blockedFromGroup:' + groupId).catch(() => null)
  if (blockedFromGroup?.value) return
  const blockedWriter = await db.get('blockedWriter:' + groupId + ':' + groupWriterKey).catch(() => null)
  if (blockedWriter?.value) return
  const knownKey = 'knownWriter:' + groupId + ':' + groupWriterKey
  const already = await db.get(knownKey).catch(() => null)
  if (already?.value) return
  try {
    if (!(await grantGroupWriter(base, groupId, groupWriterKey, 'xgrant'))) return
    await db.put(knownKey, { ts: Date.now() }).catch(() => {})
    console.log('[xgrant] granted sibling writer', groupWriterKey.slice(0, 16) + '…', 'on group', groupId)
  } catch (e) {
    console.warn('[xgrant] addWriter failed for', groupId, e?.message)
  }
}

// Periodic convergence sweep. (1) Re-publishes this device's open group writer
// keys — covers a freshly-paired secondary whose personal base wasn't writable
// when joinGroup ran and became writable later. (2) Cross-grants every sibling's
// advertised writer key on the groups we're a writer of. Piggybacks the existing
// realtime sync tick so there's no extra timer.
async function runGroupWriterRedundancyTick () {
  if (!personalBase?.writable) return
  for (const [groupId, base] of bases) {
    const gw = base?.local?.key ? b4a.toString(base.local.key, 'hex') : null
    if (gw) await personalBaseAddGroupWriter(groupId, gw).catch(() => {})
  }
  for await (const { value } of db.createReadStream({
    gt: 'deviceGroupWriter:', lt: 'deviceGroupWriter:\xff'
  })) {
    if (!value?.groupId || !value?.groupWriterKey) continue
    await maybeCrossGrantGroupWriter(value.groupId, value.groupWriterKey, value.personalWriterKey)
      .catch(() => {})
  }
}

// Drop stale personalGroups pointers (groups this device was kicked from or
// has locally deleted) so paired siblings don't auto-join into ghost groups.
// Runs on every personal-base open; only acts when this device is writable, so
// the entry is appended via this device's writer key. Idempotent — re-running
// is cheap because the iteration short-circuits when nothing matches.
// One-shot repair sweep for groups whose local record lost (or never received)
// the block-encryption key while the personal base still advertises it. Runs on
// every personal-base open and is a no-op once every group is keyed. Read-only
// unless something is actually broken. Deliberately NOT gated on
// `personalBase.writable` — a read-only secondary is exactly the device most
// likely to be holding a keyless record.
async function backfillMissingGroupEncryptionKeys () {
  if (!personalBase?.view) return
  let repaired = 0
  for await (const { value } of personalBase.view.createReadStream({
    gt: 'personalGroups:', lt: 'personalGroups:\xff'
  })) {
    if (!value?.groupId || !value.encryptionKey) continue
    const did = await reconcileGroupEncryptionKey(value.groupId, value.encryptionKey)
      .catch(e => { console.warn('[personal] backfill failed for', value.groupId, e?.message); return false })
    if (did) repaired++
  }
  if (repaired) console.log('[personal] encryptionKey backfill repaired', repaired, 'group(s)')
}

async function cleanupStalePersonalGroups () {
  if (!personalBase?.writable) return
  let dropped = 0
  for await (const { value } of personalBase.view.createReadStream({
    gt: 'personalGroups:', lt: 'personalGroups:\xff'
  })) {
    const groupId = value?.groupId
    if (!groupId) continue
    const blocked    = await db.get('blockedFromGroup:'  + groupId).catch(() => null)
    const localGroup = await db.get(NS.groups            + groupId).catch(() => null)
    const seen       = await db.get('personalSeenGroup:' + groupId).catch(() => null)
    // Left, then joined again on another device.
    const leave = (await db.get(LEFT_PREFIX + groupId).catch(() => null))?.value
    if (leave && isNewJoin(leave, value)) continue

    // Definitely-stale: this device was explicitly kicked from the group.
    // Probably-locally-deleted: we previously had the group locally (marker
    // stamped by personal-base apply) and now don't. Without the marker we
    // MUST NOT delete — a freshly-paired secondary mid-replication would see
    // personalGroups entries arrive ahead of the group autobases, and a naive
    // "no local group" check would sweep every entry, replicating del ops to
    // siblings and orphaning the entire identity from every group.
    const definitelyStale       = !!blocked?.value
    const probablyLocallyDeleted = !!seen?.value && !localGroup?.value
    if (definitelyStale || probablyLocallyDeleted) {
      await personalBaseRemoveGroup(groupId)
      // Phase A: also retract this device's group-writer advertisement so
      // siblings stop trying to cross-grant a group we've left/been kicked from.
      await personalBaseRemoveGroupWriter(groupId).catch(() => {})
      dropped++
    }
  }
  if (dropped) console.log('[personal] cleanup swept', dropped, 'stale personalGroups')
}

// Replicate identity-scoped profile fields (name, avatar) to sibling devices.
// Writer keypair stays per-device; only display fields sync.
async function personalBaseAppendIdentityProfile ({ name, avatar, updatedAt }) {
  if (!personalBase?.writable) return
  try {
    await safeAppend(personalBase, {
      op: 'put', type: 'identityProfile', key: 'identityProfile',
      value: { name: name ?? '', avatar: avatar ?? '', updatedAt: updatedAt ?? Date.now() }
    })
  } catch (e) { console.warn('[personal] append identityProfile failed:', e.message) }
}

// Idempotent one-shot seed of the local device's deviceMeta row. The
// 2026-04-26 decision dropped the original boot-seed because appending
// immediately after personalBase open could race the truncate-vs-prologue
// window on already-paired secondaries with un-indexed chain state. We
// reintroduce the seed on a deferred timer + at pair-completion (well past
// that race window) so peers see the new device's platform label without
// waiting for the user to manually rename it. Mirrors
// seedIdentityProfileIfNeeded — guarded by a local-only flag, skips if a
// deviceMeta row already exists for this writer (idempotent across reboots).
async function seedDeviceMetaIfNeeded () {
  if (!personalBase?.writable) return
  // replaceRetiredDeviceRow writes this device's row, with its name.
  const { retiredWriter, old } = (await db.get('personalMeta:bootstrap').catch(() => null))?.value ?? {}
  // After a move publishMoveRow does.
  if (retiredWriter || old) return
  const localKey = b4a.toString(personalBase.local.key, 'hex')
  const flagKey = 'personalMeta:deviceMetaSeeded:' + localKey
  const flag = await db.get(flagKey).catch(() => null)
  if (flag?.value) return
  const existing = await db.get('deviceMeta:' + localKey).catch(() => null)
  if (existing?.value) {
    // Row already populated (prior install seeded, or a sibling's apply branch
    // mirrored back). Stamp the flag so we don't re-check on every boot.
    await db.put(flagKey, { ts: Date.now() }).catch(() => {})
    return
  }
  // personalBaseAppendDeviceMeta with empty patch creates a fresh row using
  // the current `_platform` (set at init) and an empty nickname — the
  // user-rename path overwrites those later via setDeviceNickname.
  const nickname = (await db.get('personalMeta:deviceName').catch(() => null))?.value
  await personalBaseAppendDeviceMeta(nickname ? { nickname } : {})
  await db.del('personalMeta:deviceName').catch(() => {})
  await db.put(flagKey, { ts: Date.now() }).catch(() => {})
}

// After repairReusedPersonalCore this device has a new writer key. Carry its
// name over and drop the old row so it is not listed twice (TODO #210).
async function replaceRetiredDeviceRow () {
  const meta = (await db.get('personalMeta:bootstrap').catch(() => null))?.value
  if (!meta?.retiredWriter || !personalBase?.writable) return
  const old = (await db.get('deviceMeta:' + meta.retiredWriter).catch(() => null))?.value
  await personalBaseAppendDeviceMeta({ nickname: old?.nickname, pairedAt: old?.pairedAt })
  const removed = await removeDeviceFromList(meta.retiredWriter)
  if (!removed.ok) return
  const { retiredWriter, ...rest } = meta
  await db.put('personalMeta:bootstrap', rest)
}

// Per-device row in the linked-devices list (TODO #95). Self-write only:
// caller is always writing for the local writer key. Apply gate enforces this
// even if a misbehaving peer tries to write someone else's row.
async function personalBaseAppendDeviceMeta (patch) {
  if (!personalBase?.writable) return
  const writerKey = b4a.toString(personalBase.local.key, 'hex')
  const key = 'deviceMeta:' + writerKey
  const prev = (await db.get(key).catch(() => null))?.value ?? null
  const value = {
    writerKey,
    nickname: typeof patch?.nickname === 'string' ? patch.nickname : (prev?.nickname ?? ''),
    platform: patch?.platform ?? prev?.platform ?? _platform ?? '',
    pairedAt: prev?.pairedAt ?? patch?.pairedAt ?? Date.now(),
    updatedAt: Date.now(),
    // What a move to an encrypted store needs to know (TODO #268). `was`: the
    // writer key this device had on the store it moved off.
    ...(MOVE_LINKED_DEVICES ? { caps: [CAN_MOVE], sealKey: b4a.toString(personalBase.local.keyPair.publicKey, 'hex') } : {}),
    ...(patch?.was ?? prev?.was ? { was: patch?.was ?? prev.was } : {}),
    ...(patch?.refresh ? { refresh: true } : {}),
  }
  try {
    await safeAppend(personalBase, { op: 'put', type: 'deviceMeta', key, value })
  } catch (e) { console.warn('[personal] append deviceMeta failed:', e.message) }
}

// IPC: list every paired device known on this install. Reads the local-DB
// mirror (populated by the apply branch), then synthesises placeholder rows
// for any personal-base writer without a deviceMeta entry yet — covers the
// just-paired secondary that hasn't called setDeviceNickname (per DECISIONS
// 2026-04-26 the boot-seed was dropped to dodge an Autobase truncate bug).
// Skips writers whose deviceMetaHidden:{key} marker is set (cosmetic remove
// via removeDeviceFromList — see proposal 2026-04-27-devices-list-ux.md).
async function listLinkedDevices () {
  if (!db) return []
  const localKey = personalBase?.local?.key ? b4a.toString(personalBase.local.key, 'hex') : null
  const seen = new Set()
  const out = []

  async function isHidden (writerKey) {
    // Local writer is never hidden — defensive guard against a stale marker
    // landing on this device (e.g., from a sibling's remove that this device
    // applied before the apply-skip-self fix). Also the apply branch refuses
    // to write a hidden marker for the local writer, so this is belt-and-
    // suspenders.
    if (localKey && writerKey === localKey) return false
    const m = await db.get('deviceMetaHidden:' + writerKey).catch(() => null)
    return !!m?.value
  }

  for await (const { value } of db.createReadStream({ gt: 'deviceMeta:', lt: 'deviceMeta:ÿ' })) {
    if (!value || !value.writerKey) continue
    if (await isHidden(value.writerKey)) continue
    seen.add(value.writerKey)
    out.push({
      writerKey: value.writerKey,
      nickname: value.nickname ?? '',
      platform: value.platform ?? '',
      pairedAt: value.pairedAt ?? null,
      updatedAt: value.updatedAt ?? null,
      isThisDevice: !!localKey && value.writerKey === localKey,
    })
  }

  // Synthesise rows from pairedWriter:{key} markers — written by the primary
  // when it grants addWriter during pairing. Authoritative on the primary
  // immediately at handshake time, regardless of whether the secondary's
  // hypercore has connected yet. Other devices receive the new writer via
  // the activeWriters fallback below as Autobase replicates the addWriter op.
  for await (const { key, value } of db.createReadStream({ gt: 'pairedWriter:', lt: 'pairedWriter:ÿ' })) {
    const keyHex = key.slice('pairedWriter:'.length)
    if (!keyHex || seen.has(keyHex)) continue
    if (await isHidden(keyHex)) continue
    seen.add(keyHex)
    out.push({
      writerKey: keyHex,
      nickname: '',
      platform: '',
      pairedAt: value?.addedAt ?? null,
      updatedAt: null,
      isThisDevice: !!localKey && keyHex === localKey,
      synthetic: true,
    })
  }

  // Synthesise rows for active writers that haven't authored a deviceMeta yet
  // (and weren't covered by the pairedWriter loop above). Catches sibling
  // devices on installs that paired before the pairedWriter marker existed,
  // and on already-paired siblings where the new writer arrives via the
  // addWriter op replication rather than a local pair handshake.
  const writers = personalBase?.activeWriters || personalBase?.writers || []
  for (const w of writers) {
    const k = w?.core?.key
    if (!k) continue
    const keyHex = b4a.toString(k, 'hex')
    if (seen.has(keyHex)) continue
    if (await isHidden(keyHex)) continue
    seen.add(keyHex)
    out.push({
      writerKey: keyHex,
      nickname: '',
      platform: '',
      pairedAt: null,
      updatedAt: null,
      isThisDevice: !!localKey && keyHex === localKey,
      synthetic: true,
    })
  }

  // Belt-and-suspenders: if personalBase isn't open yet (rare boot race) but
  // we have a local writer key, ensure the UI still shows "This device".
  if (localKey && !seen.has(localKey) && !(await isHidden(localKey))) {
    out.push({
      writerKey: localKey,
      nickname: '',
      platform: _platform ?? '',
      pairedAt: null,
      updatedAt: null,
      isThisDevice: true,
      synthetic: true,
    })
  }

  // Devices that hold up the move to an encrypted store (TODO #268).
  const waiting = await devicesToWaitFor().catch(() => new Map())
  for (const [writerKey, waitsFor] of waiting) {
    const listed = out.find(d => d.writerKey === writerKey)
    if (listed) listed.waitsFor = waitsFor
    else out.push({ writerKey, nickname: '', platform: '', pairedAt: null, updatedAt: null, isThisDevice: false, synthetic: true, waitsFor })
  }

  // This device first; remaining devices oldest-paired first (synthetics with
  // null pairedAt sort to the start of the remaining list, then real rows).
  out.sort((a, b) => {
    if (a.isThisDevice && !b.isThisDevice) return -1
    if (!a.isThisDevice && b.isThisDevice) return 1
    return (a.pairedAt ?? 0) - (b.pairedAt ?? 0)
  })
  return out
}

// IPC: cosmetic removal of a paired device's row from every device's list.
// Appends `{ op: 'del', type: 'deviceMeta' }` to the personal Autobase. Apply
// removes the local row AND stamps `deviceMetaHidden:{key}` so the synthesise-
// from-activeWriters path doesn't resurrect it. Self-remove blocked. Does NOT
// revoke writer access — TODO #95 v2 covers true revocation.
async function removeDeviceFromList (writerKey) {
  if (!personalBase?.writable) return { ok: false, reason: 'not_writable' }
  if (typeof writerKey !== 'string' || !/^[0-9a-f]{64}$/i.test(writerKey)) {
    return { ok: false, reason: 'bad_writer_key' }
  }
  const localKey = personalBase?.local?.key ? b4a.toString(personalBase.local.key, 'hex') : null
  if (writerKey === localKey) return { ok: false, reason: 'cannot_remove_self' }
  try {
    // A device that is still on the old store is hidden there.
    const base = oldPersonalBase && !await personalBase.system.get(b4a.from(writerKey, 'hex')) ? oldPersonalBase : personalBase
    await safeAppend(base, { op: 'del', type: 'deviceMeta', key: 'deviceMeta:' + writerKey })
    return { ok: true }
  } catch (e) {
    return { ok: false, reason: e.message }
  }
}

// IPC: rename the local device. Trims whitespace, caps at 32 chars, allows
// empty (revert to platform-default label in the UI). Only ever writes the
// local writer's row — a benign shim against UI bugs; the apply gate is the
// real authority.
async function setDeviceNickname (nickname) {
  if (!personalBase?.writable) throw new Error('personal base not writable')
  const trimmed = typeof nickname === 'string' ? nickname.trim().slice(0, 32) : ''
  await personalBaseAppendDeviceMeta({ nickname: trimmed })
  return { nickname: trimmed }
}

async function closePersonalBase () {
  if (_moveRun) await Promise.race([_moveRun, new Promise(resolve => setTimeout(resolve, MOVE_CLOSE_MS))])
  if (oldPersonalBase) {
    try { await oldPersonalBase.close() } catch (e) { console.warn('[personal] close error:', e.message) }
    oldPersonalBase = null
  }
  if (personalBase) {
    try { await personalBase.close() } catch (e) { console.warn('[personal] close error:', e.message) }
    personalBase = null
  }
}

// ── Device-pair protocol (TODO #11 Phase 4, PR #B) ───────────────────────────
// Two-device onboarding under a single identity. Primary device generates a
// transient Hyperswarm topic + one-shot handshake token, displays the URL as a
// QR / shareable text (UI in PR #C). Secondary device redeems the URL via
// consumePairLink and both show the same number (src/lib/pairHandshake.js, over
// the `pearcal/device-pair` Protomux channel). Once the person taps Link on the
// primary, the secondary receives the mnemonic + personalBaseKey + group list,
// then sends its personal-base writerKey back so the primary can addWriter it.
//
// A session is `bound` to the one connection whose number is on both screens.
// Everything after that counts on that connection only.
//
// Per-group writerKeys stay on the writer-announce path (bare.js:~4243) — the
// primary can't pre-grant them from the pair handshake because corestore
// namespaces mint a distinct local writer key per group / per device.
//
// Links one device, or none after Cancel on the primary. 15-min expiry.
const PAIR_EXPIRY_MS    = 15 * 60 * 1000
// How long a secondary looks for the primary before it gives up. Once the number
// is on both screens it waits for the person, as long as the link is valid.
const PAIR_FIND_MS      = 90 * 1000
// At least this long for the handover once the person tapped Link.
const PAIR_HANDOVER_MS  = 2 * 60 * 1000
// How many tries one link gets on each device.
const PAIR_MAX_TRIES    = 10
// Phase B: how long the primary keeps the pair session alive after `complete`
// to receive + grant the secondary's per-group writer keys, and how long the
// secondary waits for the ack before giving up (falls back to Phase A / C).
const GROUP_WRITERS_WAIT_MS = 15 * 1000
const PAIR_CHANNEL_PROTO = 'pearcal/device-pair'
const PAIR_CHANNEL_ID    = Buffer.from('pearcal-device-pair-v1')
// What this version can do, sent with the reveal. encBase1: open an encrypted
// personal base.
const PAIR_CAPS = ['encBase1', ...(MOVE_LINKED_DEVICES ? [CAN_MOVE] : [])]
let _pairSession = null
// Live device-pair channels, one per open connection: { pm: the message sender,
// h: the connection's handshakeHash, remote: the other side's network key,
// mine / theirs: an open hello2 we sent / answered }.
const _pairChannels = new Set()

// Ask over every currently-open device-pair channel. A channel's onopen fires
// once, at connection-establishment time, so a secondary whose connection to the
// primary already existed (e.g. a shared group) had no _pairSession then
// (TODO #113). consumePairLink calls this right after arming the session.
function broadcastPairHello () {
  for (const chan of _pairChannels) _sendPairHello(chan)
}

function _pairSend (chan, m) {
  try { chan.pm.send(Buffer.from(JSON.stringify(m))) } catch (e) { console.warn('[pair] send error:', e.message) }
}
const _pairMacFor = (chan, parts) => pairMac(sodium, _pairSession.handshakeHex, chan.h, parts)
const _pairMacFits = (chan, parts, mac) => verifyPairMac(sodium, _pairSession.handshakeHex, chan.h, parts, mac)
const _refusePair = (chan, reason) => _pairSend(chan, { type: 'refused2', reason, mac: _pairMacFor(chan, ['refused2', reason]) })

// Same extra lookups as after a group join (src/lib/lookAgain.js).
const pairLookAgain = createLookAgain({
  getSwarm: () => swarm,
  hasPeer: () => !_pairSession || !!_pairSession.bound,
})

// Pair URL helpers inlined here so bare.js can build/parse without requiring
// src/invite.js — that file uses ES `export` syntax for the UI side and can't
// be loaded via CommonJS `require()` from the bare runtime.
function _buildPairLink ({ topic, handshake, identity, expiresMs }) {
  return 'pearcal://pair?topic=' + topic
    + '&handshake=' + handshake
    + '&identity=' + identity
    + '&expires=' + expiresMs
    + '&v=2'
}
function _parsePairLink (url) {
  if (typeof url !== 'string') return { ok: false, error: 'invalid_url' }
  const normalised = url.replace(/^pear:\/\/pearcal\/pair/, 'pearcal://pair')
  const m = normalised.match(/^pearcal:\/\/pair\?(.*)$/)
  if (!m) return { ok: false, error: 'wrong_scheme' }
  const params = {}
  for (const pair of m[1].split('&')) {
    const eq = pair.indexOf('=')
    if (eq < 0) continue
    params[decodeURIComponent(pair.slice(0, eq))] = decodeURIComponent(pair.slice(eq + 1))
  }
  const { topic, handshake, identity, expires } = params
  if (!topic || !handshake || !identity || !expires) return { ok: false, error: 'missing_params' }
  const hex64 = /^[0-9a-f]{64}$/i
  if (!hex64.test(topic))     return { ok: false, error: 'invalid_topic' }
  if (!hex64.test(handshake)) return { ok: false, error: 'invalid_handshake' }
  if (!hex64.test(identity))  return { ok: false, error: 'invalid_identity' }
  const expiresMs = Number(expires)
  if (!Number.isFinite(expiresMs) || expiresMs <= 0) return { ok: false, error: 'invalid_expires' }
  return { ok: true, topic, handshake, identity, expiresMs, v: Number(params.v) }
}

function _hex32 () {
  const b = b4a.alloc(32); sodium.randombytes_buf(b); return b4a.toString(b, 'hex')
}

// The id of a new shared calendar. Older ones are 'g' and 6 characters.
function makeGroupId () { return 'g' + _hex32().slice(0, 16) }

// Swarm topic for a group. ENCRYPTED groups (proposal 2026-07-15) use a
// domain-separated blake2b topic so OLD-code peers — which join on groupKey and
// can't decrypt — never even connect to an encrypted group, and so can't
// trigger owner-recovery on a false "owner offline" reading or emit member
// removals over the plaintext control channel (the EncTestv incident). Legacy
// (unencrypted) groups keep the plain groupKey topic so old + new interoperate.
function groupSwarmTopic (groupKey, encryptionKey) {
  if (encryptionKey) {
    const out = b4a.alloc(32)
    sodium.crypto_generichash(out, b4a.concat([b4a.from('pearcal-enc-topic-v1:'), b4a.from(groupKey, 'hex')]))
    return out
  }
  return b4a.from(groupKey.slice(0, 64).padEnd(64, '0'), 'hex')
}

function _clearPairSession () {
  if (!_pairSession) return
  const { expiryTimer, findTimer, groupWritersTimer, topicBuf: topic, confirm, approved, number } = _pairSession
  if (expiryTimer) clearTimeout(expiryTimer)
  if (findTimer) clearTimeout(findTimer)
  if (groupWritersTimer) clearTimeout(groupWritersTimer)
  pairLookAgain.stop('pair')
  _pairSession = null
  if (topic && swarm) swarm.leave(topic).catch(() => {})
  if (confirm && !approved) _emitPair('pairingConfirmGone', { id: confirm.id })
  if (number) _emitPair('pairingNumber', { number: null })
}

// Ends the session with a reason the UI knows (src/ui-shared/lib/pairError.js).
// On the secondary it also ends the waiting consumePairLink.
function _failPair (reason) {
  const { role, reject } = _pairSession
  _clearPairSession()
  _emitPair('pairingFailed', { role, reason })
  reject?.(new Error('pair_' + reason))
}

// (Re)starts the session's time limit.
function _limitPair (sess, ms) {
  clearTimeout(sess.expiryTimer)
  sess.expiryTimer = setTimeout(() => {
    if (_pairSession !== sess) return
    console.log('[pair] session expired')
    if (sess.approved || sess.granted) return _failPair('lost')
    if (sess.role === 'secondary') return _failPair('expired')
    _emitPair('pairingExpired', {})
    _clearPairSession()
  }, ms)
}

// The person tapped Link: the rest must not be cut off by a link that is about
// to expire.
const _limitHandover = (sess) => _limitPair(sess, Math.max(sess.expiresAt - Date.now(), PAIR_HANDOVER_MS))

// Secondary: give up when the primary is not found.
function _limitFind (sess) {
  clearTimeout(sess.findTimer)
  sess.findTimer = setTimeout(() => {
    if (_pairSession === sess && !sess.bound) _failPair('unreachable')
  }, PAIR_FIND_MS)
}

function _emitPair (event, data) {
  send({ type: 'event', event, data })
}

// Primary: mint topic+handshake, join the transient swarm, return the URL for
// the UI to encode as QR / share sheet (UI layer not in PR #B). Must be called
// after enablePersonalSync — the secondary needs a personalBaseKey to receive.
async function startPairing () {
  // Linked, only waiting for the group writer keys: this link is used up.
  if (_pairSession?.completed) _clearPairSession()
  if (_pairSession) {
    if (_pairSession.role === 'primary' && !_pairSession.approved) return _pairSessionSnapshot()
    throw new Error('startPairing: another pair session in progress (role=' + _pairSession.role + ')')
  }
  if (!swarm) throw new Error('startPairing: swarm not ready')
  await _moveRun
  await ensureIdentity()
  const personalMeta = await db.get('personalMeta:bootstrap').catch(() => null)
  if (!personalMeta?.value?.key) {
    throw new Error('startPairing: personal sync not enabled (call enablePersonalSync first)')
  }
  const topicHex     = _hex32()
  const handshakeHex = _hex32()
  const identityHex  = b4a.toString(_identity.identityPublicKey, 'hex')
  const expiresAt    = Date.now() + PAIR_EXPIRY_MS
  const topicBuf     = b4a.from(topicHex, 'hex')

  _pairSession = {
    role: 'primary',
    topicHex, handshakeHex, identityHex, expiresAt, topicBuf,
    personalBaseKey: personalMeta.value.key,
    personalBaseEnc: personalMeta.value.enc ?? null,
    tries: 0,
  }
  _limitPair(_pairSession, PAIR_EXPIRY_MS)

  try { swarm.join(topicBuf, { server: true, client: true }) }
  catch (e) {
    _clearPairSession()
    throw e
  }
  pairLookAgain.start('pair', topicBuf)
  _emitPair('pairingStarted', _pairSessionSnapshot())
  return _pairSessionSnapshot()
}

// Also what a page that was loaded again needs: the open question (primary) or the
// number (secondary), and whether the devices are linked already.
function _pairSessionSnapshot () {
  if (!_pairSession) return { active: false }
  const { role, topicHex, handshakeHex, identityHex, expiresAt, confirm, approved, number, completed } = _pairSession
  const url = role === 'primary'
    ? _buildPairLink({ topic: topicHex, handshake: handshakeHex, identity: identityHex, expiresMs: expiresAt })
    : null
  return {
    active: true, role, url, expiresAt,
    ...(confirm && !approved ? { confirm } : {}),
    ...(number ? { number } : {}),
    ...(completed ? { completed: true } : {}),
  }
}

async function cancelPairing () {
  const sess = _pairSession
  if (!sess) return { active: false }
  // Too late: the devices are handing over.
  if (sess.approved ? !sess.completed : sess.granted && !sess.installed) return _pairSessionSnapshot()
  if (sess.role === 'secondary' && !sess.completed) {
    if (sess.bound && !sess.granted) _pairSend(sess.bound, { type: 'bye' })
    // Once installed it is linked, and finishes by itself (resumePendingPair).
    _failPair(sess.installed ? 'lost' : 'stopped')
  } else {
    if (sess.confirm && !sess.completed) _refusePair(sess.bound, 'cancelled')
    _clearPairSession()
  }
  return { active: false, role: sess.role }
}

function getPairingStatus () { return _pairSessionSnapshot() }

// Secondary: called with the raw `pearcal://pair` URL. Validates, joins the
// pair swarm topic, and waits for the primary's `granted` reply to install the
// mnemonic + open the personal base. Returns when `complete` arrives from the
// primary (pair fully done) or rejects on expiry / mismatch / verify failure.
// That can take as long as the link is valid: a person answers on the primary.
async function consumePairLink (url) {
  if (_pairSession?.completed) _clearPairSession()
  if (_pairSession) throw new Error('consumePairLink: another pair session in progress')
  if (!swarm) throw new Error('consumePairLink: swarm not ready')
  const parsed = _parsePairLink(url)
  if (!parsed.ok) throw new Error('consumePairLink: ' + parsed.error)
  const { topic, handshake, identity, expiresMs, v } = parsed
  if (v !== 2) throw new Error(v > 2 ? 'pair_update_this' : 'pair_update_other')
  if (Date.now() >= expiresMs) throw new Error('consumePairLink: link expired')
  await refuseOtherIdentity(b4a.from(identity, 'hex'))
  await _moveRun
  const localKey = personalBase?.local?.key && b4a.toString(personalBase.local.key, 'hex')
  const nickname = localKey && (await db.get('deviceMeta:' + localKey).catch(() => null))?.value?.nickname
  if (_pairSession) throw new Error('consumePairLink: another pair session in progress')

  const topicBuf = b4a.from(topic, 'hex')
  const completionPromise = new Promise((resolve, reject) => {
    _pairSession = {
      role: 'secondary',
      topicHex: topic, handshakeHex: handshake, identityHex: identity,
      expiresAt: expiresMs, topicBuf,
      deviceName: cleanDeviceName(nickname || _deviceName),
      groupsReceived: null,
      tries: 0,
      resolve, reject,
    }
  })
  _limitPair(_pairSession, Math.max(0, expiresMs - Date.now()))
  _limitFind(_pairSession)

  try { swarm.join(topicBuf, { server: true, client: true }) }
  catch (e) {
    _clearPairSession()
    throw e
  }
  pairLookAgain.start('pair', topicBuf)
  _emitPair('pairingStarted', _pairSessionSnapshot())
  // Ask over any connection to the primary we ALREADY had open
  // (reused connection); the fresh-connection path is covered by onopen (#113).
  broadcastPairHello()
  return completionPromise
}

// Secondary: ask on this connection.
function _sendPairHello (chan) {
  const sess = _pairSession
  if (sess?.role !== 'secondary' || sess.bound || sess.granted || !chan.h) return
  const nS = _hex32()
  const commit = pairCommit(sodium, nS)
  chan.mine = { sess, nS, commit }
  _pairSend(chan, { type: 'hello2', commit, mac: _pairMacFor(chan, ['hello2', commit]) })
}

// Primary: a device that knows the link.
function _handlePairHello (m, chan) {
  const sess = _pairSession
  if (sess?.role !== 'primary' || Date.now() >= sess.expiresAt) return
  if (!HEX64.test(m.commit) || !_pairMacFits(chan, ['hello2', m.commit], m.mac)) return
  if (++sess.tries > PAIR_MAX_TRIES) return _failPair('tries')
  const nP = _hex32()
  chan.theirs = { sess, commit: m.commit, nP }
  _pairSend(chan, { type: 'ready', nP, mac: _pairMacFor(chan, ['ready', m.commit, nP]) })
}

// Primary: a version from before the number. It has to update first.
function _handleOldPairHello (parsed, chan) {
  const sess = _pairSession
  if (sess?.role !== 'primary' || sess.approved || parsed.handshake !== sess.handshakeHex) return
  _pairSend(chan, { type: 'error', reason: 'update_needed', message: 'Update PearCal on this device first.' })
  _failPair('update_needed')
}

// Secondary: the primary knows the link too. Show the number and say who we are.
function _handlePairReady (m, chan) {
  const sess = _pairSession
  const mine = chan.mine
  if (sess?.role !== 'secondary' || sess.bound || sess.granted || mine?.sess !== sess) return
  if (!HEX64.test(m.nP) || !_pairMacFits(chan, ['ready', mine.commit, m.nP], m.mac)) return
  if (++sess.tries > PAIR_MAX_TRIES) return _failPair('tries')
  clearTimeout(sess.findTimer)
  sess.bound = chan
  sess.nS = mine.nS
  sess.nP = m.nP
  sess.number = pairNumber(sodium, sess.handshakeHex, chan.h, mine.nS, m.nP)
  const name = sess.deviceName
  const platform = _platform ?? ''
  _pairSend(chan, {
    type: 'reveal', nS: mine.nS, name, platform, caps: PAIR_CAPS,
    mac: _pairMacFor(chan, ['reveal', mine.commit, m.nP, mine.nS, name, platform, PAIR_CAPS]),
  })
  _emitPair('pairingNumber', { number: sess.number })
}

// Primary: the number is known on both sides, so ask the person.
async function _handlePairReveal (m, chan) {
  const sess = _pairSession
  const theirs = chan.theirs
  if (sess?.role !== 'primary' || theirs?.sess !== sess || Date.now() >= sess.expiresAt) return
  if (!HEX64.test(m.nS) || pairCommit(sodium, m.nS) !== theirs.commit) return
  if (!_pairMacFits(chan, ['reveal', theirs.commit, theirs.nP, m.nS, m.name, m.platform, m.caps], m.mac)) return
  chan.theirs = null
  // An older version would open the encrypted base without its key, or stay
  // behind on one that the other devices are moving off.
  const moving = async () => (await movesOf(personalBase).catch(() => [null])).length > 0 // unreadable: maybe
  const needed = sess.personalBaseEnc ? 'encBase1' : await moving() ? CAN_MOVE : null
  if (_pairSession !== sess || !_pairChannels.has(chan)) return
  // The same device on a new connection takes over. Any other device is too late.
  if (sess.approved || (sess.bound && sess.bound.remote !== chan.remote)) return _refusePair(chan, 'busy')
  if (needed && !(Array.isArray(m.caps) && m.caps.includes(needed))) {
    _refusePair(chan, 'update_this')
    return _failPair('update_needed')
  }
  sess.bound = chan
  sess.nS = m.nS
  sess.nP = theirs.nP
  sess.confirm = {
    id: _hex32().slice(0, 16),
    name: cleanDeviceName(m.name),
    platform: cleanDeviceName(m.platform),
    number: pairNumber(sodium, sess.handshakeHex, chan.h, m.nS, theirs.nP),
  }
  _emitPair('pairingConfirm', sess.confirm)
}

// Primary: the person's answer to `pairingConfirm`. ok: false when the question is
// out of date. No closes the link for good.
async function answerPairing (id, yes) {
  const sess = _pairSession
  if (!sess?.confirm || sess.confirm.id !== id || sess.approved || Date.now() >= sess.expiresAt) return { ok: false }
  if (!yes) {
    _refusePair(sess.bound, 'cancelled')
    _failPair('closed')
    return { ok: true }
  }
  sess.approved = true
  _limitHandover(sess)
  await _sendPairGranted(sess, sess.bound)
  return { ok: true }
}

// Secondary: a refusal from a device that knows the link.
function _handlePairRefused (m, chan) {
  if (_pairSession?.role !== 'secondary' || _pairSession.granted) return
  if (typeof m.reason !== 'string' || !_pairMacFits(chan, ['refused2', m.reason], m.mac)) return
  _failPair(['busy', 'update_this'].includes(m.reason) ? m.reason : 'cancelled')
}

// The bound connection ended, or the secondary cancelled. Before the tap on Link
// the secondary may ask again with the same link and gets a new number.
function _unbindPair (chan) {
  const sess = _pairSession
  // Once granted, the secondary asks for write access by itself (TODO #209).
  if (!sess || sess.bound !== chan || sess.completed || sess.granted) return
  if (sess.approved) return _failPair('lost')
  sess.bound = null
  if (sess.role === 'primary') {
    const { id } = sess.confirm
    sess.confirm = null
    _emitPair('pairingConfirmGone', { id })
  } else {
    sess.number = null
    _emitPair('pairingNumber', { number: null })
    _limitFind(sess)
  }
  pairLookAgain.start('pair', sess.topicBuf)
  broadcastPairHello()
}

// Primary: hand over. Signs the connection and both numbers with our
// identityKeyPair so the secondary can verify we're the identity in the link, and
// sends the mnemonic + personal base key + group list in one message.
async function _sendPairGranted (sess, chan) {
  try {
    const mnemonic = await nativeRequest('getMnemonic')
    if (!mnemonic) throw new Error('no mnemonic on primary')

    await ensureIdentity()
    const identitySignature = signPair(sodium, chan.h, sess.nS, sess.nP, _identity.identityKeyPair.secretKey)

    const myProfile = await getProfile().catch(() => null)
    const myIdentityHex = b4a.toString(_identity.identityPublicKey, 'hex')
    const groups = []
    for await (const { value } of db.createReadStream({ gt: NS.groups, lt: NS.groups + 'ÿ' })) {
      if (!value?.id || !value?.groupKey) continue
      // Only share groups the primary actually belongs to (skip migrated or
      // forgotten groups). Conservative: require the primary's identity or
      // profile.id to appear in members[].
      const members = value.members ?? []
      const mine = members.some(m =>
        (m.identityPublicKey && m.identityPublicKey === myIdentityHex)
        || (myProfile?.id && m.id === myProfile.id)
      )
      if (!mine) continue
      groups.push({
        id:        value.id,
        name:      value.name,
        groupKey:  value.groupKey,
        // Newly-paired device needs the block-encryption key to open an
        // encrypted group. This pair channel runs between the user's own
        // devices over the mnemonic-authenticated pairing handshake.
        ...(value.encryptionKey ? { encryptionKey: value.encryptionKey } : {}),
        ownerId:   value.ownerId,
        color:     value.color,
        emoji:     value.emoji,
        icon:      value.icon,
        joinedAt:  value.joinedAt ?? Date.now(),
      })
    }

    // Snapshot of every sibling's deviceMeta — written straight to the
    // secondary's local DB on receipt so the linked-devices list shows
    // platform labels immediately, without waiting for hypercore replication
    // of each writer's chain to dial through Hyperswarm. Without this, late-
    // paired secondaries see "Unnamed device" for every sibling that hasn't
    // recently appended a block (each device's hypercore is fetched lazily
    // when its peer connects, which can take indefinitely on partial swarm
    // topologies).
    const siblings = []
    for await (const { value } of db.createReadStream({ gt: 'deviceMeta:', lt: 'deviceMeta:ÿ' })) {
      if (!value?.writerKey) continue
      siblings.push({
        writerKey: value.writerKey,
        nickname:  value.nickname  ?? '',
        platform:  value.platform  ?? '',
        pairedAt:  value.pairedAt  ?? null,
        updatedAt: value.updatedAt ?? null,
      })
    }

    const granted = {
      type: 'granted',
      mnemonic,
      personalBaseKey: sess.personalBaseKey,
      ...(sess.personalBaseEnc ? { personalBaseEnc: sess.personalBaseEnc } : {}),
      identitySignature,
      groups,
      siblings,
    }
    if (_pairSession !== sess) return
    _pairSend(chan, granted)
    console.log('[pair] granted sent: groups=' + groups.length + ' siblings=' + siblings.length)
  } catch (e) {
    console.error('[pair] grant error:', e.message)
    if (_pairSession !== sess) return
    _pairSend(chan, { type: 'error', reason: 'primary_grant_error', message: e.message })
    _emitPair('pairingFailed', { reason: 'primary_grant_error', message: e.message })
    _clearPairSession()
  }
}

// Secondary: handle granted from primary. Verifies the identity signature,
// persists the mnemonic, re-derives identity, seeds personalMeta:bootstrap,
// opens the personal base, and replies with this device's personal writer key.
async function _handlePairGranted (parsed, replySend) {
  const sess = _pairSession
  if (sess?.role !== 'secondary' || sess.granted) return
  if (!verifyPair(sodium, sess.bound.h, sess.nS, sess.nP, parsed.identitySignature, sess.identityHex)) {
    replySend({ type: 'bye' })
    return _failPair('identity')
  }
  sess.granted = true
  sess.groupsReceived = parsed.groups ?? []
  _limitHandover(sess)
  sess.number = null
  _emitPair('pairingNumber', { number: null })
  try {
    // Check the words before saving them: they belong to the identity in the
    // link, and this device has no calendars under another one.
    const granted = await IdentityKey.from({ mnemonic: parsed.mnemonic })
    if (b4a.toString(granted.identityPublicKey, 'hex') !== sess.identityHex.toLowerCase()) {
      throw new Error('identity mismatch vs recovery phrase')
    }
    await refuseOtherIdentity(granted.identityPublicKey)

    // Persist mnemonic + re-derive identity so profile.id matches across devices.
    await nativeRequest('setMnemonic', [parsed.mnemonic])
    _identity = null
    _writerProofs.clear()
    await ensureIdentity()
    const idHex  = b4a.toString(_identity.identityPublicKey, 'hex')
    const newId  = deriveProfileIdFromIdentity(_identity.identityPublicKey)
    const existing = await db.get(NS.profile).catch(() => null)
    if (existing?.value) {
      await db.put(NS.profile, {
        ...existing.value,
        id: newId,
        identityPublicKey: idHex,
        updatedAt: Date.now(),
      })
    }

    // Seed personal-base bootstrap to the primary's key, mark migration done
    // (no data to migrate — secondary is fresh), open the base, join the swarm.
    // A device that already has another personal base has to leave it first:
    // ensurePersonalBase returns whatever is open (TODO #210).
    const prevMeta = (await db.get('personalMeta:bootstrap').catch(() => null))?.value ?? null
    const joined = joinedMeta(prevMeta, parsed.personalBaseKey)
    if (parsed.personalBaseEnc) joined.meta.enc = parsed.personalBaseEnc
    await db.put('personalMeta:bootstrap', joined.meta)
    if (joined.switching) {
      await clearDeviceRows()
      await leavePersonalBase()
    }
    await db.put('personalMeta:migrated', { ts: Date.now(), counts: { events: 0, reminders: 0, notes: 0, groups: 0 }, skipped: 'secondary_pair' })
    await ensurePersonalBase()
    if (!personalBase) {
      // Roll back persisted bootstrap so the secondary doesn't boot into a
      // half-paired state on next launch (bootstrap set, base read-only because
      // primary never granted addWriter — every user write would silently
      // no-op via the personalBase*Append* writable guards). User can cleanly
      // retry pair after the rollback.
      if (joined.switching) await db.put('personalMeta:bootstrap', prevMeta).catch(() => {})
      else await db.del('personalMeta:bootstrap').catch(() => {})
      await db.del('personalMeta:migrated').catch(() => {})
      throw new Error('personal base did not open')
    }

    const newDeviceKey = b4a.toString(personalBase.local.key, 'hex')
    // Eager-write the siblings snapshot to local DB so the linked-devices
    // list shows the cohort immediately, without waiting for each writer's
    // hypercore to finish replicating. Apply branch's last-writer-wins guard
    // (incomingTs >= prevTs) keeps these in sync if a real apply lands later.
    const incomingSiblings = Array.isArray(parsed.siblings) ? parsed.siblings : []
    let siblingsWritten = 0
    for (const s of incomingSiblings) {
      if (!s?.writerKey || s.writerKey === newDeviceKey) continue
      const key = 'deviceMeta:' + s.writerKey
      const prev = (await db.get(key).catch(() => null))?.value
      if (prev && (prev.updatedAt ?? 0) >= (s.updatedAt ?? 0)) continue
      await db.put(key, s).catch(() => {})
      await db.del('deviceMetaHidden:' + s.writerKey).catch(() => {})
      siblingsWritten++
    }
    console.log('[pair] siblings received=' + incomingSiblings.length + ' written=' + siblingsWritten)
    if (siblingsWritten > 0) {
      send({ type: 'event', event: 'linkedDevicesChanged', data: null })
    }
    // Persist the group list so a crash between `granted` and `complete` leaves
    // the secondary with enough data to recover on next boot via
    // resumePendingPair(). Cleared in _handlePairComplete.
    await db.put('personalMeta:pendingGroups', {
      groups: sess.groupsReceived,
      ts: Date.now(),
    }).catch(() => {})
    sess.installed = true
    replySend({ type: 'personalWriter', newDeviceKey })
    console.log('[pair] granted processed; personalWriter sent')
  } catch (e) {
    console.error('[pair] granted handler error:', e.message)
    if (_pairSession !== sess) return
    replySend({ type: 'bye' })
    sess.reject?.(e)
    _emitPair('pairingFailed', { reason: 'secondary_grant_error', message: e.message })
    _clearPairSession()
  }
}

// Primary: handle secondary's personalWriter. Grants addWriter on the personal
// base and sends complete. Group addWriters flow via the existing
// writer-announce admission path once the secondary joins each group's swarm.
async function _handlePairPersonalWriter (parsed, replySend) {
  const sess = _pairSession
  if (sess?.role !== 'primary' || !sess.approved || sess.completed) return
  const newDeviceKey = parsed.newDeviceKey
  if (!/^[0-9a-f]{64}$/i.test(newDeviceKey ?? '')) {
    console.warn('[pair] personalWriter: invalid newDeviceKey')
    return
  }
  try {
    if (!personalBase) {
      const opened = await ensurePersonalBase()
      if (!opened) throw new Error('personal base not open on primary')
    }
    if (!personalBase.writable) throw new Error('personal base not writable on primary')
    await safeAppend(personalBase, { addWriter: newDeviceKey })
    console.log('[pair] addWriter on personal base:', newDeviceKey.slice(0, 16) + '…')
    // Local marker so listLinkedDevices can synthesise the new device's row
    // immediately, without waiting for the secondary's hypercore to open
    // (personalBase.activeWriters only populates `w.core` once a peer with
    // that writerKey actually connects — which can lag the addWriter append
    // by an arbitrary amount on the primary side).
    await db.put('pairedWriter:' + newDeviceKey, { addedAt: Date.now() }).catch(() => {})
    // Belt-and-suspenders: ensure the primary's own deviceMeta row exists so
    // the freshly-paired secondary sees this device by its platform label
    // (e.g. "Linux") rather than "Unnamed device" while the user hasn't
    // explicitly named it yet. No-op if already seeded.
    seedDeviceMetaIfNeeded().catch(e => console.warn('[pair] primary deviceMeta seed:', e.message))
    sess.completed = true
    replySend({ type: 'complete' })
    _emitPair('pairingCompleted', { role: 'primary' })
    send({ type: 'event', event: 'linkedDevicesChanged', data: null })
    // Phase B: pairing is functionally done, but keep the session briefly to
    // receive the secondary's per-group writer keys and grant them immediately
    // (deterministic fan-out). If the message never arrives — secondary on an
    // older build, dropped connection, crash — Phase A cross-grant and the
    // writer-announce path still authorize the device, so this is best-effort.
    if (_pairSession === sess) {
      sess.phase = 'awaitingGroupWriters'
      sess.groupWritersTimer = setTimeout(() => {
        if (_pairSession === sess) {
          console.log('[pair] groupWriters wait timed out; clearing session')
          _clearPairSession()
        }
      }, GROUP_WRITERS_WAIT_MS)
    }
  } catch (e) {
    console.error('[pair] personalWriter handler error:', e.message)
    replySend({ type: 'error', reason: 'primary_addwriter_error', message: e.message })
    _emitPair('pairingFailed', { reason: 'primary_addwriter_error', message: e.message })
    if (_pairSession === sess) _clearPairSession()
  }
}

// Phase B: primary grants the secondary's per-group writer keys the moment they
// arrive, so a freshly-paired device is a writer on every group the primary
// belongs to without waiting for cross-grant convergence or a writer-announce
// round-trip. Only grants on groups the primary is itself a writer of; honors
// kick blocks; idempotent via knownWriter. Acks so the secondary can stop.
async function _handlePairGroupWriters (parsed, replySend) {
  const sess = _pairSession
  if (sess?.role !== 'primary' || !sess.completed) return
  const writers = Array.isArray(parsed.writers) ? parsed.writers : []
  console.log('[pair] received groupWriters for', writers.length, 'groups')
  const granted = []
  for (const w of writers) {
    const groupId = w?.groupId
    const writerKey = w?.writerKey
    if (!groupId || !/^[0-9a-f]{64}$/i.test(writerKey ?? '')) continue
    const base = bases.get(groupId)
    if (!base?.writable) continue   // can't grant on a group we're not a writer of
    const blocked = await db.get('blockedWriter:' + groupId + ':' + writerKey).catch(() => null)
    if (blocked?.value) continue
    const knownKey = 'knownWriter:' + groupId + ':' + writerKey
    if ((await db.get(knownKey).catch(() => null))?.value) { granted.push(groupId); continue }
    try {
      if (!(await grantGroupWriter(base, groupId, writerKey, 'pair fan-out'))) continue
      await db.put(knownKey, { ts: Date.now() }).catch(() => {})
      granted.push(groupId)
      console.log('[pair] fan-out addWriter on group', groupId, 'for', writerKey.slice(0, 16) + '…')
    } catch (e) { console.warn('[pair] fan-out addWriter error for', groupId, e.message) }
  }
  try { replySend({ type: 'groupWritersAck', granted }) } catch (e) {}
  if (_pairSession === sess) _clearPairSession()
}

// Secondary: primary acked the group-writer fan-out. Nothing to apply locally
// (the grants ride each group's Autobase); just close out the session.
function _handlePairGroupWritersAck (parsed) {
  if (_pairSession?.role !== 'secondary' || !_pairSession.completed) return
  console.log('[pair] groupWriters granted on', (parsed?.granted ?? []).length, 'groups')
  _clearPairSession()
}

// A linked device skips the welcome screen, also when the page was not there to
// hear `pairingCompleted` (loaded again, or the app was in the background).
async function _skipWelcome () {
  const profile = (await db.get(NS.profile).catch(() => null))?.value
  if (profile && !profile.onboardingComplete) await db.put(NS.profile, { ...profile, onboardingComplete: true, encryptionNoticeSeen: true })
}

// Shared: seed local group records + start joinGroup for each entry in a
// pair `granted` payload's groups[]. Used by both _handlePairComplete (normal
// path) and resumePendingPair (post-crash boot). Idempotent — skips groups
// already present in local DB.
async function _seedGroupsFromPair (groups) {
  if (!Array.isArray(groups) || groups.length === 0) return 0
  let newCount = 0
  const profile = await getProfile().catch(() => null)
  const selfMember = profile ? {
    id: profile.id,
    name: profile.name,
    avatar: profile.avatar ?? '?',
    publicKey: profile.publicKey,
    ...(profile.identityPublicKey ? { identityPublicKey: profile.identityPublicKey } : {}),
  } : null
  for (const g of groups) {
    const existing = await getGroup(g.id).catch(() => null)
    if (existing) continue
    const seed = {
      id:       g.id,
      name:     g.name,
      color:    g.color,
      emoji:    g.emoji,
      icon:     g.icon,
      ownerId:  g.ownerId,
      groupKey: g.groupKey,
      ...(g.encryptionKey ? { encryptionKey: g.encryptionKey } : {}),
      members:  selfMember ? [selfMember] : [],
      joinedAt: g.joinedAt ?? Date.now(),
    }
    await putGroupRecord(g.id, seed, 'seedGroupsFromPair').catch(() => {})
    await db.put('joinedAt:' + g.id, { ts: seed.joinedAt }).catch(() => {})
    joinGroup(seed).catch(e => console.warn('[pair] seedGroups joinGroup error for', g.id, e.message))
    newCount++
  }
  return newCount
}

// Secondary: handle complete from primary. Persist group records + kick off
// joinGroup for each so Hyperswarm topics come online and writer-announce
// admission grants addWriter per group.
async function _handlePairComplete (replySend) {
  const sess = _pairSession
  if (sess?.role !== 'secondary' || !sess.installed || sess.completed) return
  sess.completed = true
  const groups = sess.groupsReceived ?? []
  const resolve = sess.resolve
  try {
    const newCount = await _seedGroupsFromPair(groups)
    await db.del('personalMeta:pendingGroups').catch(() => {})
    await _skipWelcome()
    // Belt-and-suspenders: seed the secondary's deviceMeta row now (well past
    // the post-open truncate-vs-prologue race window) so siblings see this
    // device by its platform label without waiting for the deferred boot
    // timer or a manual rename. No-op if already seeded.
    seedDeviceMetaIfNeeded().catch(e => console.warn('[pair] secondary deviceMeta seed:', e.message))
    _emitPair('pairingCompleted', { role: 'secondary', groups: newCount })
    // Resolve the consumePairLink promise now — pairing is done from the user's
    // perspective regardless of the Phase B fan-out below.
    resolve?.({ ok: true, groups: newCount })
    // Phase B (best-effort): once our group bases open, send their writer keys
    // so the primary grants us write access immediately. The session is cleared
    // by the ack handler or the fallback timer inside _sendGroupWritersToPrimary
    // — NOT here, so the round-trip can complete.
    if (typeof replySend === 'function') {
      _sendGroupWritersToPrimary(groups, replySend)
        .catch(e => console.warn('[pair] groupWriters send error:', e.message))
    } else {
      _clearPairSession()
    }
    return
  } catch (e) {
    console.error('[pair] complete handler error:', e.message)
    if (_pairSession !== sess) return
    _emitPair('pairingFailed', { reason: 'secondary_complete_error', message: e.message })
    sess.reject?.(e)
    _clearPairSession()
  }
}

// Phase B (secondary): wait for each group's Autobase to open (joinGroup runs
// async from _seedGroupsFromPair), then send our per-group writer keys to the
// primary so it can grant them immediately. Best-effort: a fallback timer
// clears the session if the ack never comes, so a lost message can't leave the
// session dangling. Pairing success does not depend on this completing.
async function _sendGroupWritersToPrimary (groups, replySend) {
  const sess = _pairSession
  if (sess) {
    sess.groupWritersTimer = setTimeout(() => {
      if (_pairSession === sess) {
        console.log('[pair] groupWriters ack timed out; clearing session')
        _clearPairSession()
      }
    }, GROUP_WRITERS_WAIT_MS)
  }
  try {
    const writers = []
    for (const g of (groups ?? [])) {
      if (!g?.id) continue
      // joinGroup opens the base asynchronously; poll briefly for it.
      let base = bases.get(g.id)
      for (let i = 0; i < 30 && !base; i++) {
        await new Promise(r => setTimeout(r, 150))
        base = bases.get(g.id)
      }
      const key = base?.local?.key ? b4a.toString(base.local.key, 'hex') : null
      if (key) writers.push({ groupId: g.id, writerKey: key })
    }
    if (writers.length && _pairSession === sess) {
      replySend({ type: 'groupWriters', writers })
      console.log('[pair] sent groupWriters for', writers.length, 'groups')
    } else if (_pairSession === sess) {
      _clearPairSession()  // nothing to send
    }
  } catch (e) {
    console.warn('[pair] groupWriters build error:', e.message)
    if (_pairSession === sess) _clearPairSession()
  }
}

// Boot-time recovery: if a pair handshake persisted pendingGroups but never
// received `complete` (crash, force-kill, network blip between steps 3 and 4),
// replay the group seeding + joinGroup fan-out now. Safe on every boot — the
// key is cleared on success, and _seedGroupsFromPair is idempotent so even a
// partially-processed pendingGroups list converges.
async function resumePendingPair () {
  const pending = await db.get('personalMeta:pendingGroups').catch(() => null)
  if (!pending?.value?.groups) return
  const groups = pending.value.groups
  console.log('[pair] resuming pending pair — groups=' + groups.length)
  try {
    const newCount = await _seedGroupsFromPair(groups)
    await db.del('personalMeta:pendingGroups').catch(() => {})
    await _skipWelcome()
    _emitPair('pairingCompleted', { role: 'secondary', resumed: true, groups: newCount })
  } catch (e) {
    console.error('[pair] resume error:', e.message)
    // Leave pendingGroups in place so the next boot tries again.
  }
}

// Phase 1 wrapper around src/lib/rekey.js. Owner-only. Builds a fresh
// Autobase in a new namespace mirroring the old group's canonical state.
// Persists the descriptor under pendingMigration: so Phase 2 can pick it up
// to write the signed groupMigration marker into the old base. Does NOT
// join the swarm, register with the blind peer, or mirror the new group
// to local DB — the old group stays live for the UI until Phase 2 flips.
async function rekeyGroup (oldGroupId, opts = {}) {
  const profile = await getProfile()
  if (!profile?.id) throw new Error('rekeyGroup: no profile')

  const oldGroup = await getGroup(oldGroupId)
  if (!oldGroup) throw new Error('rekeyGroup: unknown group ' + oldGroupId)
  if (oldGroup.ownerId !== profile.id) throw new Error('rekeyGroup: not owner of ' + oldGroupId)

  const oldBase = bases.get(oldGroupId) || null
  if (!oldBase && !opts.allowLocalFallback) throw new Error('rekeyGroup: base not open for ' + oldGroupId)

  const existing = await db.get('pendingMigration:' + oldGroupId).catch(() => null)
  if (existing?.value) return existing.value

  const newGroupId = makeGroupId()
  const encryptionKey = (opts.freshEncryptionKey && (oldGroup.encrypted || oldGroup.encryptionKey))
    ? _hex32()
    : null

  let fallbackSnapshot = null
  if (opts.allowLocalFallback) {
    const events = []
    for await (const { key, value } of db.createReadStream({ gt: NS.events, lt: NS.events + '\xff' })) {
      if (Array.isArray(value?.groups) && value.groups.includes(oldGroupId)) {
        events.push({ key, value })
      }
    }
    fallbackSnapshot = { avatars: [], events, rsvps: [] }
  }

  const { newBase, descriptor } = await _rekeyGroupLib({
    wakeup: _wakeup,
    oldBase,
    oldGroupId,
    newGroupId,
    store,
    encryptionKey,
    fallbackSnapshot,
    fallbackGroupRecord: opts.allowLocalFallback ? oldGroup : null,
  })

  bases.set(newGroupId, newBase)
  await db.put('pendingMigration:' + oldGroupId, descriptor)

  return descriptor
}

// Phase 2a: owner go-live. Consumes the pendingMigration descriptor left by
// rekeyGroup (Phase 1), signs a migration marker with the profile secret key,
// appends it into the OLD Autobase, then promotes the new base to live:
// closes the Phase-1 replay base (built with a minimal apply), persists a
// new local group record (carrying migratedFrom), marks the old group
// migratedTo locally, and re-opens the new base via joinGroup so the regular
// swarm + blind peer + full apply/mirror pipeline wires up.
//
// Idempotent: re-running after a crash with the marker already present skips
// the append and re-runs only the go-live steps.
//
// Scope: owner-side only. Member auto-pickup and old-group teardown are
// deferred to Phase 2b.
async function commitRekey (oldGroupId) {
  const profile = await getProfile()
  if (!profile?.id) throw new Error('commitRekey: no profile')
  if (!profile.secretKey || !profile.publicKey) {
    throw new Error('commitRekey: profile missing keypair')
  }

  const oldGroup = await getGroup(oldGroupId)
  if (!oldGroup) throw new Error('commitRekey: unknown group ' + oldGroupId)
  if (oldGroup.ownerId !== profile.id) {
    throw new Error('commitRekey: not owner of ' + oldGroupId)
  }

  const descNode = await db.get('pendingMigration:' + oldGroupId).catch(() => null)
  const descriptor = descNode?.value
  if (!descriptor) {
    throw new Error('commitRekey: no pendingMigration for ' + oldGroupId + ' — run rekeyGroup first')
  }

  const oldBase = bases.get(oldGroupId) || null

  const mKey = migrationMarkerKey(oldGroupId)
  let markerWritten = false
  let marker = null
  if (oldBase) {
    const existing = await oldBase.view.get(mKey).catch(() => null)
    if (existing?.value?.ownerId === profile.id) {
      marker = existing.value
    } else {
      marker = buildMigrationMarker(descriptor, profile)
      if (!existing?.value && await safeAppend(oldBase, { op: 'put', type: 'migration', key: mKey, value: marker })) {
        await oldBase.update().catch(() => {})
        markerWritten = true
      }
    }
  } else {
    marker = buildMigrationMarker(descriptor, profile)
  }
  // Persist signed marker so we keep delivering it over the control channel
  // during MIGRATION_GRACE_MS even when oldBase has lost quorum.
  const oldTopicHex = oldGroup.groupKey
    ? b4a.toString(groupSwarmTopic(oldGroup.groupKey, oldGroup.encryptionKey), 'hex')
    : null
  await db.put('migrationMarker:' + oldGroupId, {
    marker,
    oldGroupId,
    oldTopicHex,
    createdAt: Date.now(),
  }).catch(() => {})
  try {
    await sharedCalendars.watch(oldGroupId, oldGroup.groupKey)
    sendToGroup(oldGroupId, b4a.from(JSON.stringify({ groupMigration: marker })))
  } catch (e) {}
  // Apply should have added groupId to migratedGroups by now; belt-and-suspenders:
  migratedGroups.add(oldGroupId)

  // Close the Phase-1 replay base so we can re-open with the production apply.
  const preBuilt = bases.get(descriptor.newGroupId)
  if (preBuilt) {
    try { await preBuilt.close() } catch (e) { console.warn('[REKEY] preBuilt close:', e.message) }
    bases.delete(descriptor.newGroupId)
  }

  // New local group record inherits old metadata (name/emoji/color/members/
  // admins/etc.) with the new id + key and a migratedFrom tag.
  const {
    brokenAt: _bAt, brokenError: _bErr, keyless: _kl, syncHealth: _sh,
    indexers: _ix, rollout: _ro, recovery: _rc, recoveryVia: _rv,
    calendarHealth: _ch, ...cleanOld
  } = oldGroup
  const newGroupRec = {
    ...cleanOld,
    id:           descriptor.newGroupId,
    groupKey:     descriptor.newGroupKey,
    ...(descriptor.newEncryptionKey ? { encryptionKey: descriptor.newEncryptionKey, encrypted: true } : {}),
    migratedFrom: oldGroupId,
    joinedAt:     Date.now(),
    updatedAt:    Date.now(),
  }
  delete newGroupRec.migratedTo
  await putGroup(newGroupRec)

  // Mark old local group record as migrated (UI can hide / de-emphasize).
  const oldNode = await db.get(NS.groups + oldGroupId).catch(() => null)
  if (oldNode?.value) {
    await putGroupRecord(oldGroupId, {
      ...oldNode.value,
      migratedTo: descriptor.newGroupId,
      migratedAt: Date.now(),
      updatedAt:  Date.now(),
    }, 'commitRekey:mark-migrated')
  }

  // joinGroup runs full apply (mirrors events/rsvps to local DB), joins the
  // Hyperswarm topic for the new groupKey, and registers with the blind peer.
  await joinGroup(newGroupRec)

  // Autobase won't re-fire apply() for nodes already linearised in the
  // Phase-1 replay base, so the newly-opened production base doesn't mirror
  // events to local DB a second time — leaving local event records with
  // groups[oldGroupId]. Without this rewrite the owner's own delete/edit
  // UI would target the old base (whose ops are gated into no-ops).
  await rewriteLocalEventGroupIds(oldGroupId, descriptor.newGroupId)

  emitSync(oldGroupId)
  emitSync(descriptor.newGroupId)
  send({ type: 'event', event: 'groupMigrated', data: {
    oldGroupId,
    newGroupId:  descriptor.newGroupId,
    newGroupKey: descriptor.newGroupKey,
  }})

  return {
    ok:          true,
    markerWritten,
    oldGroupId,
    newGroupId:  descriptor.newGroupId,
    newGroupKey: descriptor.newGroupKey,
  }
}

// #156: Owner-run calendar reset for a permanently stuck shared calendar.
// Builds a fresh Autobase with a fresh encryption key (if encrypted), copies
// events and metadata, and delivers an owner-signed migration marker over both
// oldBase (best-effort) and the Hyperswarm control channel so surviving members
// auto-adopt even when the old base's quorum is permanently lost.
async function resetBrokenGroup (oldGroupId) {
  await rekeyGroup(oldGroupId, { freshEncryptionKey: true, allowLocalFallback: true })
  const res = await commitRekey(oldGroupId)
  await db.del('pendingMigration:' + oldGroupId).catch(() => {})
  return res
}

// Phase 2b: member-side auto-pickup. Called when a verified migration marker
// lands on our copy of the OLD base — either live via apply(), or via the
// marker preload on a later joinGroup. Non-owners inherit local metadata from
// the old group record, reuse profile.id as memberId, open the new Autobase
// via joinGroup (which handles swarm + blind peer + broadcastSelf so the
// owner re-adds us as a writer on the new base), and tombstone the old group
// locally so the UI can de-emphasize / hide it.
//
// Idempotent on every axis so apply() replays and marker preloads across
// restarts don't duplicate work:
//   - owner short-circuits (commitRekey already handled their side)
//   - if the new group record already exists locally, we just ensure the base
//     is open (handles crash between putGroup and joinGroup)
//   - re-writing migratedTo is skipped once set
async function adoptGroupMigration (oldGroupId, marker) {
  if (!marker || typeof marker !== 'object') return
  const profile = await getProfile().catch(() => null)
  if (!profile?.id) return
  if (marker.ownerId === profile.id) return

  const newGroupId  = marker.newGroupId
  const newGroupKey = marker.newGroupKey
  if (!newGroupId || !newGroupKey) return

  // User removed the old group — don't adopt the migration into a new record.
  if (await isForgottenGroup(oldGroupId)) return
  if (await isForgottenGroup(newGroupId)) return

  const oldGroup = await getGroup(oldGroupId)
  if (!oldGroup) return

  const existingNew = await db.get(NS.groups + newGroupId).catch(() => null)
  if (!existingNew?.value) {
    const {
      brokenAt: _bAt, brokenError: _bErr, keyless: _kl, syncHealth: _sh,
      indexers: _ix, rollout: _ro, recovery: _rc, recoveryVia: _rv,
      calendarHealth: _ch, ...cleanOld
    } = oldGroup
    const newGroupRec = {
      ...cleanOld,
      id:           newGroupId,
      groupKey:     newGroupKey,
      ...(marker.newEncryptionKey ? { encryptionKey: marker.newEncryptionKey, encrypted: true } : {}),
      ownerId:      marker.ownerId,
      migratedFrom: oldGroupId,
      joinedAt:     Date.now(),
      updatedAt:    Date.now(),
    }
    delete newGroupRec.migratedTo
    await putGroup(newGroupRec)
    await joinGroup(newGroupRec)
  } else if (!bases.has(newGroupId)) {
    await joinGroup(existingNew.value)
  }

  if (!oldGroup.migratedTo) {
    await putGroupRecord(oldGroupId, {
      ...oldGroup,
      migratedTo: newGroupId,
      migratedAt: Date.now(),
      updatedAt:  Date.now(),
    }, 'adoptMigration:mark-migrated')
  }

  // Belt-and-suspenders with the new base's own apply→mirror: ensure any
  // event record still carrying oldGroupId in groups[] is rewritten locally
  // so subsequent put/delete ops from this device target the new base.
  await rewriteLocalEventGroupIds(oldGroupId, newGroupId)

  emitSync(oldGroupId)
  emitSync(newGroupId)
  send({ type: 'event', event: 'groupMigrated', data: {
    oldGroupId,
    newGroupId,
    newGroupKey,
  }})
}

// Phase 3: grace period before an old (migrated) group's cores are purged
// from disk. During the grace window the tombstoned group stays dormant
// (not joined to the swarm, not mirrored) but its corestore is kept so a
// straggler member can still adopt the migration marker over a direct
// hyperswarm connection if they were offline at go-live time.
const MIGRATION_GRACE_MS = 14 * 24 * 60 * 60 * 1000

// Phase 3: purge the on-disk corestore footprint of a migrated (tombstoned)
// group. Closes the old Autobase if still open, leaves the swarm topic,
// enumerates every Hypercore in the old group's namespace and calls
// core.purge() to wipe it from storage, then deletes local DB side-metadata
// for the group and compacts RocksDB to release the freed blocks.
//
// Normally only runs once migratedAt is older than MIGRATION_GRACE_MS.
// `{ force: true }` skips the grace check (dev / explicit "Purge now").
async function purgeMigratedGroup (oldGroupId, opts = {}) {
  const force = !!opts.force
  const oldGroup = await getGroup(oldGroupId)
  if (!oldGroup) throw new Error('purgeMigratedGroup: unknown group ' + oldGroupId)
  if (!oldGroup.migratedTo) throw new Error('purgeMigratedGroup: group not migrated ' + oldGroupId)

  if (!force) {
    const migratedAt = oldGroup.migratedAt ?? 0
    const age = Date.now() - migratedAt
    if (age < MIGRATION_GRACE_MS) {
      const daysLeft = Math.ceil((MIGRATION_GRACE_MS - age) / (24 * 60 * 60 * 1000))
      throw new Error('purgeMigratedGroup: grace period not elapsed (' + daysLeft + 'd left)')
    }
  }

  console.log('[PURGE] starting purge of migrated group:', oldGroupId, 'force=' + force)

  // 1. Snapshot discovery keys held by the open base (writer cores, system,
  //    view, local). Must run BEFORE base.close() so we can enumerate the
  //    replicated-by-key cores that have no namespace alias. Namespace alias
  //    enumeration (store.list) only catches locally-named cores and misses
  //    writers adopted over replication.
  const dkSet = new Map() // hex → Buffer
  const addDk = (dk) => {
    if (!dk) return
    try {
      const buf = b4a.isBuffer(dk) ? dk : b4a.from(dk)
      dkSet.set(b4a.toString(buf, 'hex'), buf)
    } catch {}
  }
  const diag = { baseFound: false, fromLocal: 0, fromWriters: 0, fromSystem: 0, fromView: 0, fromNs: 0 }
  const base = bases.get(oldGroupId)
  if (base) {
    diag.baseFound = true
    try {
      const before = dkSet.size
      addDk(base.local?.discoveryKey)
      try {
        const hpc = require('hypercore-crypto')
        addDk(base.key && hpc.discoveryKey(base.key))
        addDk(base.bootstrap && hpc.discoveryKey(base.bootstrap))
      } catch {}
      diag.fromLocal = dkSet.size - before

      const beforeW = dkSet.size
      const writers = base.activeWriters || base.writers || []
      try {
        for (const w of writers) addDk(w?.core?.discoveryKey)
      } catch (e) { console.warn('[PURGE] writers iter:', e.message) }
      diag.fromWriters = dkSet.size - beforeW

      const beforeS = dkSet.size
      addDk(base.system?.core?.discoveryKey)
      addDk(base.core?.discoveryKey)
      diag.fromSystem = dkSet.size - beforeS

      const beforeV = dkSet.size
      addDk(base.view?.feed?.discoveryKey)
      addDk(base.view?.core?.discoveryKey)
      diag.fromView = dkSet.size - beforeV
    } catch (e) { console.warn('[PURGE] snapshot dks:', e.message) }
    try { await base.close() } catch (e) { console.warn('[PURGE] base close:', e.message) }
    bases.delete(oldGroupId)
    groupLookAgain.stop(oldGroupId)
  }
  // Step 2 below leaves the topic itself.
  groupTopics.forget(oldGroupId)

  // Also pull any cores alias-registered under the groupId namespace (covers
  // the auto-purge path where the base was never reopened this session).
  try {
    const beforeN = dkSet.size
    for (const ns of await groupNamespaces(oldGroupId)) {
      for await (const dk of store.list(store.namespace(ns).ns)) addDk(dk)
    }
    diag.fromNs = dkSet.size - beforeN
  } catch (e) { console.warn('[PURGE] namespace enumeration:', e.message) }

  // Fallback: peer writer cores have no namespace alias and only show up via
  // base.activeWriters, so when the base wasn't open this session we miss
  // them. The durable knownWriter index covers exactly that case — read it
  // and convert to discovery keys.
  diag.fromKnownWriter = 0
  try {
    const prefix = 'knownWriter:' + oldGroupId + ':'
    const hpc = require('hypercore-crypto')
    const beforeK = dkSet.size
    for await (const { key } of db.createReadStream({ gt: prefix, lt: prefix + '\xff' })) {
      const writerHex = key.slice(prefix.length)
      try { addDk(hpc.discoveryKey(b4a.from(writerHex, 'hex'))) } catch {}
    }
    diag.fromKnownWriter = dkSet.size - beforeK
  } catch (e) { console.warn('[PURGE] knownWriter enumeration:', e.message) }

  console.log('[PURGE] dk sources for', oldGroupId, diag)

  // 2. Leave the swarm topic for this group.
  if (swarm && oldGroup.groupKey) {
    try {
      const topic = groupSwarmTopic(oldGroup.groupKey, oldGroup.encryptionKey)
      await swarm.leave(topic).catch(() => {})
    } catch (e) { console.warn('[PURGE] swarm leave:', e.message) }
  }

  // 3. Purge every snapshotted core from storage. Hypercore 11.26 has a
  //    broken session.purge() (references undefined _closeAllSessions), so
  //    we open a session for each dk, capture the underlying core pointer,
  //    close the session, then call CorestoreStorage.deleteCore(ptr) (purgeCore).
  let purgedCores = 0
  const purgeErrors = []
  for (const buf of dkSet.values()) {
    try {
      await purgeCore(buf)
      purgedCores++
    } catch (e) { purgeErrors.push(e.message) }
  }
  if (purgeErrors.length) console.warn('[PURGE] core purge errors:', purgeErrors.length, purgeErrors[0])
  console.log('[PURGE] discovery keys enumerated:', dkSet.size, 'purged:', purgedCores)

  // 4. Delete local DB side-metadata keyed by the old groupId.
  const sideDels = [
    NS.groups  + oldGroupId,
    'joinedAt:' + oldGroupId,
    'selfBroadcasted:' + oldGroupId,
    'pendingMigration:' + oldGroupId,
    'pendingLeaveKey:' + oldGroupId,
  ]
  for (const k of sideDels) { await db.del(k).catch(() => {}) }

  // Range-scoped deletes
  const rangePrefixes = [
    'knownWriter:' + oldGroupId + ':',
    'blockedWriter:' + oldGroupId + ':',
    'blockedIdentity:' + oldGroupId + ':',
    NS.members + oldGroupId + ':',
    'pendingLeave:' + oldGroupId + ':',
    'author:' + oldGroupId + ':',
    'refused:' + oldGroupId + ':',
    'refusedPast:' + oldGroupId + ':',
  ]
  for (const prefix of rangePrefixes) {
    for await (const { key } of db.createReadStream({ gt: prefix, lt: prefix + '\xff' })) {
      await db.del(key).catch(() => {})
    }
  }

  migratedGroups.delete(oldGroupId)

  // 5. Scan the raw TL_DATA key-range and delete any stranded dataPointer
  //    sub-range that's no longer referenced by a live core. deleteCore(ptr)
  //    only clears dps listed in the current sessions[]; Autobase writer
  //    cores accumulate historical dps across truncations/snapshots that
  //    would otherwise leak on every rekey.
  const orphanDp = await purgeOrphanDataRanges({ dryRun: false }).catch(e => {
    console.warn('[PURGE] orphan-dp sweep failed:', e.message)
    return { errors: [e.message] }
  })

  // 6. Compact RocksDB to release the freed core blocks + blob bytes.
  const reclaim = await reclaimStorage().catch(e => {
    console.warn('[PURGE] reclaim failed:', e.message)
    return { errors: [e.message] }
  })

  console.log('[PURGE] done:', oldGroupId, 'cores=' + purgedCores, 'orphanDps=' + (orphanDp?.deleted ?? 0), 'freed=' + (reclaim?.freed ?? 0))
  send({ type: 'event', event: 'groupPurged', data: { oldGroupId, purgedCores, ...reclaim } })
  return { oldGroupId, purgedCores, diag, orphanDpsDeleted: orphanDp?.deleted ?? 0, firstErr: purgeErrors[0] ?? null, errCount: purgeErrors.length, ...reclaim }
}

// Scan every local group record (including tombstoned ones hidden from the
// UI) and purge any whose migration grace period has elapsed — or all of
// them unconditionally when force is set (dev override).
// Returns a per-group result array; failures are captured, not thrown.
async function purgeAllMigratedGroups (opts = {}) {
  const force = !!opts.force
  const results = []
  const candidates = []
  for await (const { value } of db.createReadStream({ gt: NS.groups, lt: NS.groups + '\xff' })) {
    if (value?.migratedTo && value?.id) candidates.push(value)
  }
  for (const g of candidates) {
    try {
      const res = await purgeMigratedGroup(g.id, { force })
      results.push({ ok: true, ...res })
    } catch (e) {
      results.push({ ok: false, oldGroupId: g.id, error: e.message })
    }
  }
  return results
}

// Persist every writer key autobase currently knows about for `groupId` to
// the knownWriter:{groupId}:{writerHex} index. This is the durable record
// orphan-sweep audit and migrated-group purge consult to identify peer writer
// cores (which have no namespace alias) without needing to crack open the
// base. Idempotent — already-recorded keys just get their ts refreshed.
async function snapshotKnownWriters (groupId, base) {
  if (!base) return
  const writerKeys = new Set()
  try { if (base.local?.key) writerKeys.add(b4a.toString(base.local.key, 'hex')) } catch {}
  try {
    for (const w of (base.activeWriters || base.writers || [])) {
      const k = w?.core?.key
      if (k) writerKeys.add(b4a.toString(k, 'hex'))
    }
  } catch {}
  for (const hex of writerKeys) {
    await db.put('knownWriter:' + groupId + ':' + hex, { ts: Date.now() }).catch(() => {})
  }
}

// Enumerate every core in store/db and classify as reachable (belongs to a
// tracked group) vs orphan. Optional `opts.purge` runs deleteCore(ptr) on
// every orphan. Returns a per-core report so the caller can sanity check
// before destroying anything.
async function auditStorage (opts = {}) {
  const purge = !!opts.purge
  const reachable = new Map() // dkHex → source tag
  const addDk = (dk, tag) => {
    if (!dk) return
    try {
      const buf = b4a.isBuffer(dk) ? dk : b4a.from(dk)
      const hex = b4a.toString(buf, 'hex')
      if (!reachable.has(hex)) reachable.set(hex, tag)
    } catch {}
  }

  const hpc = require('hypercore-crypto')
  const groups = []
  for await (const { value } of db.createReadStream({ gt: NS.groups, lt: NS.groups + '\xff' })) {
    if (value?.id) groups.push(value)
  }

  for (const g of groups) {
    const base = bases.get(g.id)
    const tag = (g.migratedTo ? 'migrated:' : '') + g.id
    if (base) {
      try {
        addDk(base.local?.discoveryKey, tag)
        if (base.key) addDk(hpc.discoveryKey(base.key), tag)
        if (base.bootstrap) addDk(hpc.discoveryKey(base.bootstrap), tag)
        for (const w of (base.activeWriters || base.writers || [])) addDk(w?.core?.discoveryKey, tag)
        addDk(base.system?.core?.discoveryKey, tag)
        addDk(base.core?.discoveryKey, tag)
        addDk(base.view?.feed?.discoveryKey, tag)
        addDk(base.view?.core?.discoveryKey, tag)
      } catch (e) { console.warn('[AUDIT] base dks for', g.id, e.message) }
    }
    try {
      if (g.groupKey) addDk(hpc.discoveryKey(b4a.from(g.groupKey, 'hex')), tag)
    } catch {}
    try {
      for (const ns of await groupNamespaces(g.id)) {
        for await (const dk of store.list(store.namespace(ns).ns)) addDk(dk, tag)
      }
    } catch (e) { console.warn('[AUDIT] namespace list for', g.id, e.message) }
    // Durable writer index — covers peer writer cores even when the base is
    // closed (or wasn't loaded this session, e.g. migrated groups under
    // grace). Without this, sweep can't tell unaliased peer writer cores
    // apart from genuine orphans and would happily delete live data.
    try {
      const prefix = 'knownWriter:' + g.id + ':'
      for await (const { key } of db.createReadStream({ gt: prefix, lt: prefix + '\xff' })) {
        const writerHex = key.slice(prefix.length)
        try {
          addDk(hpc.discoveryKey(b4a.from(writerHex, 'hex')), 'knownWriter:' + tag)
        } catch {}
      }
    } catch (e) { console.warn('[AUDIT] knownWriter for', g.id, e.message) }
  }

  // Personal Autobase reachability — multi-device installs (TODO #11). Without
  // this loop the personal base's cores (bootstrap, this device's writer,
  // every paired sibling's writer, view) appear as orphans and a confirmed
  // sweep would destroy personal events, identityProfile, and groupMembership
  // pointers — plus break the multi-device link by deleting the local writer.
  for (const base of [personalBase, oldPersonalBase]) {
    if (!base) continue
    const tag = 'personal'
    try {
      addDk(base.local?.discoveryKey, tag)
      if (base.key) addDk(hpc.discoveryKey(base.key), tag)
      if (base.bootstrap) addDk(hpc.discoveryKey(base.bootstrap), tag)
      for (const w of (base.activeWriters || base.writers || [])) addDk(w?.core?.discoveryKey, tag)
      addDk(base.system?.core?.discoveryKey, tag)
      addDk(base.core?.discoveryKey, tag)
      addDk(base.view?.feed?.discoveryKey, tag)
      addDk(base.view?.core?.discoveryKey, tag)
    } catch (e) { console.warn('[AUDIT] personal base dks:', e.message) }
    try {
      const meta = (await db.get('personalMeta:bootstrap').catch(() => null))?.value
      for (const ns of new Set(['personal', personalNamespace(meta), personalNamespace(meta?.old)])) {
        for await (const dk of store.list(store.namespace(ns).ns)) addDk(dk, tag)
      }
    } catch (e) { console.warn('[AUDIT] personal namespace list:', e.message) }
  }

  const storeStorage = store.storage
  const allCores = []
  for await (const { discoveryKey, core } of storeStorage.createCoreStream()) {
    const hex = b4a.toString(discoveryKey, 'hex')
    const reach = reachable.get(hex) || null
    allCores.push({
      dk: hex,
      corePointer: core.corePointer,
      dataPointer: core.dataPointer,
      alias: core.alias ? { namespace: b4a.toString(core.alias.namespace, 'hex'), name: core.alias.name } : null,
      reach,
    })
  }

  const orphans = allCores.filter(c => !c.reach)
  console.log('[AUDIT] total cores:', allCores.length, 'reachable:', reachable.size, 'orphans:', orphans.length)

  // Size each orphan by briefly opening the core to read byteLength. Needed
  // for the pre-purge confirmation report so the user can see how much disk
  // space will be reclaimed before committing.
  let orphanBytes = 0
  for (const o of orphans) {
    try {
      const c = store.get({ discoveryKey: b4a.from(o.dk, 'hex') })
      await c.ready()
      const bytes = c.byteLength ?? 0
      o.bytes = bytes
      o.length = c.length ?? 0
      orphanBytes += bytes
      try { await c.close() } catch {}
    } catch (e) {
      o.bytes = 0
      o.length = 0
    }
  }

  // Safety: refuse to purge if any live (non-migrated) group has no open base.
  // Without the base open we miss replicated writer cores that have no alias,
  // and purging would wipe live group data.
  const liveWithoutBase = groups
    .filter(g => !g.migratedTo && !bases.has(g.id))
    .map(g => g.id)

  // Same shape, for the personal Autobase: if multi-device sync is enabled
  // (`personalMeta:bootstrap` set) but the personal base isn't open, refuse
  // to purge — its cores would otherwise be misclassified as orphans.
  const personalMeta = await db.get('personalMeta:bootstrap').catch(() => null)
  const personalConfigured = !!personalMeta?.value?.key
  const personalWithoutBase = personalConfigured && (!personalBase || (!!personalMeta.value.old && !oldPersonalBase))

  let purged = 0
  let dataRangesCleared = 0
  const purgeErrors = []
  if (purge && (liveWithoutBase.length || personalWithoutBase)) {
    return {
      totalCores: allCores.length,
      reachableCount: reachable.size,
      groupCount: groups.length,
      orphans: orphans.length,
      orphanBytes,
      orphanList: orphans.slice(0, 50),
      liveWithoutBase,
      personalWithoutBase,
      purged: 0,
      purgeErrors: [],
      reclaim: null,
      abortedLiveWithoutBase: liveWithoutBase,
    }
  }
  if (purge && orphans.length) {
    const hsKeys = require('hypercore-storage/lib/keys.js')
    for (const o of orphans) {
      try {
        // 1. deleteCore clears auth, sessions, the core range, and any data
        //    ranges declared in the sessions list. If sessions is null the
        //    block-data keys keyed by dataPointer get left behind.
        await storeStorage.deleteCore({ corePointer: o.corePointer, dataPointer: o.dataPointer })
        purged++

        // 2. Belt-and-suspenders: delete the [core.data(dp), core.data(dp+1))
        //    range using the stream's dataPointer. Covers the sessions==null
        //    case and clears block/tree/bitfield/userData/local for that dp.
        const tx = storeStorage.db.write({ autoDestroy: true })
        const dStart = hsKeys.core.data(o.dataPointer)
        const dEnd = hsKeys.core.data(o.dataPointer + 1)
        tx.tryDeleteRange(dStart, dEnd)
        await tx.flush()
        dataRangesCleared++
      } catch (e) { purgeErrors.push(e.message) }
    }
    console.log('[AUDIT] purged orphans:', purged, 'data ranges:', dataRangesCleared, 'errors:', purgeErrors.length)
  }

  let reclaim = null
  if (purge && purged > 0) {
    reclaim = await reclaimStorage().catch(e => ({ errors: [e.message] }))
  }

  return {
    totalCores: allCores.length,
    reachableCount: reachable.size,
    groupCount: groups.length,
    orphans: orphans.length,
    orphanBytes,
    orphanList: orphans.slice(0, 50), // cap for IPC payload
    sampleReachable: allCores.filter(c => c.reach).slice(0, 5),
    liveWithoutBase,
    personalWithoutBase,
    purged,
    dataRangesCleared,
    purgeErrors: purgeErrors.slice(0, 5),
    reclaim,
  }
}

// Scan the raw TL_DATA key-range in store/db RocksDB and delete any
// [core.data(dp), core.data(dp+1)) sub-range whose dataPointer isn't
// referenced by any live core (via core.dataPointer, sessions[].dataPointer,
// or dependency.dataPointer). Catches block/tree/bitfield/userData keys that
// got orphaned when we wiped core metadata but left stale session-dp ranges
// behind.
async function purgeOrphanDataRanges (opts = {}) {
  const dryRun = !!opts.dryRun
  const { UINT } = require('index-encoder')
  const hsKeys = require('hypercore-storage/lib/keys.js')
  const { CoreRX } = require('hypercore-storage/lib/tx.js')
  const EMPTY = require('b4a').alloc(0)
  const storeStorage = store.storage

  // 1. Build live-dp set from every core currently in storage.
  const liveDps = new Set()
  const liveCores = []
  for await (const { discoveryKey, core } of storeStorage.createCoreStream()) {
    liveCores.push({ dk: b4a.toString(discoveryKey, 'hex'), corePointer: core.corePointer, dataPointer: core.dataPointer })
    liveDps.add(core.dataPointer)
  }
  for (const c of liveCores) {
    try {
      const rx = new CoreRX({ corePointer: c.corePointer, dataPointer: c.dataPointer }, storeStorage.db, EMPTY)
      const sessionsP = rx.getSessions()
      const depP = rx.getDependency()
      rx.tryFlush()
      const sessions = await sessionsP
      const dep = await depP
      if (sessions) for (const s of sessions) liveDps.add(s.dataPointer)
      if (dep) liveDps.add(dep.dataPointer)
    } catch (e) { /* best-effort */ }
  }

  // 2. Walk the TL_DATA range one unique-dp at a time. UINT-encoded TL_DATA
  //    = 4 (single byte); end of range = UINT(5) (single byte).
  const TL_DATA_START = b4a.from([4])
  const TL_DATA_END = b4a.from([5])
  const decodeDp = (key) => {
    const state = { buffer: key, start: 0, end: key.byteLength }
    UINT.decode(state) // ns
    return UINT.decode(state)
  }

  let pos = TL_DATA_START
  const uniqueDps = []
  const orphanDps = []
  let iterations = 0
  while (iterations++ < 200000) {
    let peeked = null
    for await (const entry of storeStorage.db.iterator({ gte: pos, lt: TL_DATA_END, limit: 1 })) {
      peeked = entry
      break
    }
    if (!peeked) break
    const dp = decodeDp(peeked.key)
    uniqueDps.push(dp)
    if (!liveDps.has(dp)) orphanDps.push(dp)
    pos = hsKeys.core.data(dp + 1)
  }

  console.log('[ORPHAN-DP] live dps:', liveDps.size, 'unique in TL_DATA:', uniqueDps.length, 'orphans:', orphanDps.length)

  let deleted = 0
  const errors = []
  if (!dryRun && orphanDps.length) {
    for (const dp of orphanDps) {
      try {
        const tx = storeStorage.db.write({ autoDestroy: true })
        tx.tryDeleteRange(hsKeys.core.data(dp), hsKeys.core.data(dp + 1))
        await tx.flush()
        deleted++
      } catch (e) { errors.push(e.message) }
    }
    console.log('[ORPHAN-DP] deleted ranges:', deleted, 'errors:', errors.length)
  }

  let reclaim = null
  if (!dryRun && deleted > 0) {
    reclaim = await reclaimStorage().catch(e => ({ errors: [e.message] }))
  }

  return {
    liveCoreCount: liveCores.length,
    liveDps: liveDps.size,
    uniqueDps: uniqueDps.length,
    orphanDps: orphanDps.length,
    orphanDpSample: orphanDps.slice(0, 10),
    deleted,
    errors: errors.slice(0, 5),
    reclaim,
  }
}

// Rewrite stale groups[] references on local event records after a
// group-rekey migration. Pure local cleanup — no base.append, no updatedAt
// bump — so LWW against the new base's mirror stays a no-op.
async function rewriteLocalEventGroupIds (oldGroupId, newGroupId) {
  let count = 0
  for await (const { key, value } of db.createReadStream({ gt: NS.events, lt: NS.events + '\xff' })) {
    if (!Array.isArray(value?.groups) || !value.groups.includes(oldGroupId)) continue
    const rewritten = value.groups.map(gid => gid === oldGroupId ? newGroupId : gid)
    await db.put(key, { ...value, groups: rewritten })
    count++
  }
  if (count > 0) console.log('[REKEY] rewrote', count, 'local event groupId refs:', oldGroupId, '→', newGroupId)
}

// Send a change the person made in a group. Without write access yet, as in the
// first seconds after joining, it cannot be sent and used to be dropped (TODO
// #214). It is kept instead, newest per event, and sent once access arrives.
async function appendOrHold (groupId, base, op) {
  const held = 'unsent:' + groupId + ':'
  if (await safeAppend(base, op)) {
    await db.del(held + op.key)
    return
  }
  const row = async key => (await db.get(held + key))?.value
  const prevKey = op.value?._prevDate && 'events:' + op.value._prevDate + ':' + op.value.id
  const earlier = await row(op.key) || (prevKey && await row(prevKey))
  if (prevKey) await db.del(held + prevKey)
  if (op.type === 'event' && earlier?.op === 'put') {
    // The day the others still have it on, from an earlier unsent move.
    const from = earlier.value._prevDate
    if (op.op === 'put' && from) op = { ...op, value: { ...op.value, _prevDate: from } }
    if (op.op === 'del') {
      await db.del(held + op.key)
      if (from) op = { ...op, key: 'events:' + from + ':' + earlier.value.id }
      // The others never had it: nothing to tell them.
      if (!await groupMayHave(groupId, op.key)) return
    }
  }
  await db.put(held + op.key, op)
  const now = bases.get(groupId)
  if (now?.writable) await sendHeld(groupId, now)
}

// Whether the group has this row. "Yes" when that cannot be read right now.
function groupMayHave (groupId, key) {
  // Right after joining the calendar can still be opening.
  const opening = bases.has(groupId) ? null : _joinInFlight.get(groupId)
  return Promise.race([
    Promise.resolve(opening).then(() => bases.get(groupId).view.get(key)).then(n => !!n, () => true),
    new Promise(resolve => setTimeout(resolve, 2000, true)),
  ])
}

async function sendHeld (groupId, base) {
  const held = 'unsent:' + groupId + ':'
  for await (const { key, value } of db.createReadStream({ gt: held, lt: held + '\xff' })) {
    if (!await safeAppend(base, value)) return
    await db.del(key)
  }
}

async function syncPutEvent (groupId, event) {
  const base = bases.get(groupId)
  // Just joined and still opening: the change is held.
  if (!base && !await getGroup(groupId)) throw new Error('Not in group: ' + groupId)
  // Carry _prevDate in the value so receiving devices can clean up the old key
  // calendarId / colorCustom are personal metadata and never reach a group.
  const { privateNote, ...shared } = calendarsLib.stripPersonalFields(event)
  const value = { ...shared, updatedAt: event.updatedAt || Date.now() }
  await appendOrHold(groupId, base, { op: 'put', type: 'event', key: 'events:' + event.date + ':' + event.id, value })
}

// `scope` distinguishes the two very different things this op has always meant:
//   undefined  — delete the event outright ("Delete for Everyone", recurrence
//                regeneration, shadow cleanup). Tombstoned globally.
//   'group'    — the user merely unshared the event FROM this group; it may well
//                still live in another group. Tombstoned per-group so the copy in
//                the other group is not destroyed (TODO #122).
// Old peers ignore the field and fall back to the global behavior.
async function syncDeleteEvent (groupId, eventId, date, updatedByName, updatedById, recurrenceId, eventTitle, scope) {
  const base = bases.get(groupId)
  // Just joined and still opening: the change is held.
  if (!base && !await getGroup(groupId)) throw new Error('Not in group: ' + groupId)
  // `ts` is the unshare's AUTHORED time. It rides every del so a later re-share
  // can tell whether it postdates the unshare (TODO #141); the tombstone's own
  // `ts` cannot answer that, being the applying device's clock. Additive: peers
  // on older builds ignore it, and its absence is handled explicitly.
  const payload = { op: 'del', type: 'event', key: 'events:' + date + ':' + eventId, ts: Date.now(), updatedByName: updatedByName || 'Someone', updatedById: updatedById || '' }
  if (recurrenceId) payload.recurrenceId = recurrenceId
  if (eventTitle) payload.eventTitle = eventTitle
  if (scope === 'group') payload.scope = 'group'
  await appendOrHold(groupId, base, payload)
}

async function syncPutGroup (group) {
  const base = bases.get(group.id)
  console.log('[SYNC_PUT_GROUP] groupId:', group.id, 'members:', JSON.stringify((group.members??[]).map(m=>m.name)), 'updatedAt:', group.updatedAt)
  if (!base) throw new Error('Not in group: ' + group.id)
  // #207: a local copy behind this device's own view must not drop members
  // the view already has.
  const inUse = await groupInUse(group.id, base.view).catch(() => null)
  const me = await getProfile().catch(() => null)
  await appendGroupWithAvatarSplit(base, outgoingLook(withViewMembers(group, inUse?.members), inUse, me?.id))
}

async function syncDeleteGroup (groupId) {
  // Fix (TODO #117 d): write an AUTHORITATIVE, owner-authenticated deletion
  // record to the group's Autobase BEFORE the local purge. apply() verifies the
  // op's Autobase-attested author (node.from.key) is the owner and marks a
  // `deleted` tombstone that replicates to every member — and, via the blind
  // seeder, to offline ones. Deletion no longer relies on the forgeable plaintext
  // broadcast below (which stays as a fast-path nudge + for old-code peers). The
  // owner keeps its base open here (the UI purges local state via db.deleteGroup,
  // not leaveGroup), so this op flushes to peers + the seeder before any teardown.
  const groupKey = (await getGroup(groupId).catch(() => null))?.groupKey
  const base = bases.get(groupId)
  if (base) {
    await safeAppend(base, { op: 'deleteGroup', groupId, ts: Date.now() }).catch(() => {})
  }
  pendingGroupDeletes.add(groupId)
  // Durable delete tombstone: the best-effort send below only reaches seeders
  // connected right now, so record the deletion so a seeder that's offline (or on
  // a dropped connection) is still told to leave on its next connect
  // (_replaySeederLeaves). TTL-bounded; see _deletedGroupIds.
  await db.put('deletedGroup:' + groupId, { deletedAt: Date.now(), groupKey }).catch(() => {})
  sendToGroup(groupId, Buffer.from(JSON.stringify({ groupDeleted: groupId })))
  // A blind seeder never sees the groupDeleted broadcast (it only listens for
  // writer announces), so also tell trusted seeders to leave the group directly.
  await _tellSeedersGroupDeleted(groupId).catch(() => {})
}

async function syncMemberLeft (groupId, memberId) {
  // Seeder rows (proposals/2026-12-04-new-calendars-via-seeder.md). Leaving:
  // turn off this person's own rows BEFORE telling the others, since once the
  // owner drops this member from `members` the apply rule refuses their
  // changes. The owner removing someone: turn off that member's rows.
  const me = (await getProfile().catch(() => null))?.id
  if (me && memberId === me) await recordLeave(groupId)
  if (me && memberId === me) await plsLeaveRows(groupId).catch((e) => console.warn('[pls] leave rows:', e?.message))
  else await plsRemoveMemberRows(groupId, memberId).catch((e) => console.warn('[pls] remove member rows:', e?.message))
  const key = JSON.stringify({ groupId, memberId })
  pendingMemberLeaves.add(key)
  // Persist including groupKey and topicHex so we can rejoin swarm after restart to deliver.
  // topicHex is the topic the group actually joined (encrypted groups hash the
  // groupKey), stored so the encryption key need not be copied
  // (src/lib/pendingLeaveTopic.js).
  const group = await getGroup(groupId).catch(() => null)
  const topicHex = group?.groupKey ? b4a.toString(groupSwarmTopic(group.groupKey, group.encryptionKey), 'hex') : null
  await db.put('pendingLeave:' + groupId + ':' + memberId, { groupId, memberId, groupKey: group?.groupKey, topicHex, ts: Date.now() }).catch(() => {})
  if (topicHex) await db.put('pendingLeaveKey:' + groupId, { topicHex }).catch(() => {})
  for (const [ch, mux] of channelsFor(groupId)) {
    try { ch.send(await memberLeftNotice(groupId, memberId, mux)) } catch(e) {}
  }
}

async function syncPurgeMember (groupId, memberId) {
  const base = bases.get(groupId)
  if (!base) return
  await safeAppend(base, { op: 'purgeMember', groupId, memberId, purgedAt: Date.now() })
}

async function syncReinviteMember (groupId, memberId) {
  const base = bases.get(groupId)
  if (!base) return
  await safeAppend(base, { op: 'reinviteMember', groupId, memberId, ts: Date.now() })
}

// Phase 2 pending-rejoin queue. The writer-announce handler stores
// `pendingRejoin:{groupId}:{identityPublicKey}` whenever a kicked member
// returns with a valid identity proof. The owner UI approves or denies each
// request.
async function listPendingRejoins () {
  const out = []
  for await (const { value } of db.createReadStream({ gt: 'pendingRejoin:', lt: 'pendingRejoin:\xff' })) {
    if (value) out.push(value)
  }
  return out
}

// Approve a pending rejoin: move the member back into members[], clear the
// block + pending keys, and grant write access to the stored writerKey. The
// peer's next writer-announce retry (or a stored writerKey addWriter here)
// takes effect. Runs the same LWW group append so peers converge.
async function approveRejoin (groupId, identityPublicKey) {
  const node = await db.get('pendingRejoin:' + groupId + ':' + identityPublicKey).catch(() => null)
  if (!node?.value) return { ok: false, error: 'not_found' }
  const pending = node.value
  const group = await getGroup(groupId)
  if (!group) return { ok: false, error: 'group_gone' }
  const removed = group.removedMembers ?? []
  const match = removed.find(m => m.identityPublicKey === identityPublicKey)
    || removed.find(m => (m.id ?? m) === pending.memberId)
  // If the joiner's handleInviteLink broadcastSelf has already landed, prefer
  // its fresh name/avatar/avatarHash over the stale tombstone snapshot —
  // pre-wipe the user may have had different name or avatar fields.
  const existingMember = (group.members ?? []).find(m => m.id === pending.memberId)
  const baseRestored = match
    ? { ...match, id: pending.memberId, identityPublicKey, updatedAt: Date.now() }
    : { id: pending.memberId, identityPublicKey, name: pending.name || '', avatarHash: pending.avatarHash || null, updatedAt: Date.now() }
  // Merge order: tombstone restore first, then existingMember overrides fresh
  // profile fields (name/avatar/avatarHash), then bookkeeping fields get the
  // authoritative values.
  const restored = existingMember
    ? {
        ...baseRestored,
        ...existingMember,
        id: pending.memberId,
        identityPublicKey,
        updatedAt: Date.now(),
      }
    : baseRestored
  const members = existingMember
    ? (group.members ?? []).map(m => m.id === pending.memberId ? restored : m)
    : [...(group.members ?? []), restored]
  // Drop the matching identity entry + legacy tombstones: pre-Phase 2 kicks
  // carry no identityPublicKey and a different UUID, so they'd survive an
  // identity-based filter. Strip any removed row with matching name that
  // lacks identityPublicKey — it represents the same user under an older id.
  const pendName = (pending.name || '').trim().toLowerCase()
  const removedMembers = removed.filter(m => {
    if (m.identityPublicKey === identityPublicKey) return false
    if ((m.id ?? m) === pending.memberId) return false
    if (!m.identityPublicKey && pendName && (m.name || '').trim().toLowerCase() === pendName) return false
    return true
  })
  const updated = { ...group, members, removedMembers, updatedAt: Date.now() }
  await putGroup(updated).catch(() => {})
  const base = bases.get(groupId)
  if (base) await appendGroupWithAvatarSplit(base, updated).catch(() => {})
  await db.del('pendingRejoin:' + groupId + ':' + identityPublicKey).catch(() => {})
  await db.del('deniedRejoin:' + groupId + ':' + identityPublicKey).catch(() => {})
  // Phase 5: clear the identity-level block AND every per-writer block bound
  // to this identity, so all of the rejoiner's devices regain admission.
  await db.del('blockedIdentity:' + groupId + ':' + identityPublicKey).catch(() => {})
  for await (const { value: wiVal, key: wiKey } of db.createReadStream({
    gt: 'writerIdentity:' + groupId + ':',
    lt: 'writerIdentity:' + groupId + ':\xff',
  })) {
    if (wiVal?.identityPublicKey !== identityPublicKey) continue
    const wk = wiKey.slice(('writerIdentity:' + groupId + ':').length)
    await db.del('blockedWriter:' + groupId + ':' + wk).catch(() => {})
  }
  if (pending.writerKey) {
    await db.del('blockedWriter:' + groupId + ':' + pending.writerKey).catch(() => {})
    const alreadyGranted = await db.get('knownWriter:' + groupId + ':' + pending.writerKey).catch(() => null)
    if (alreadyGranted?.value?.granted !== true && base) {
      grantGroupWriter(base, groupId, pending.writerKey, 'approve rejoin')
        .then((ok) => { if (ok) db.put('knownWriter:' + groupId + ':' + pending.writerKey, { ts: Date.now(), granted: true }).catch(() => {}) })
        .catch(e => console.error('[APPROVE_REJOIN] addWriter error:', e.message))
    }
  }
  return { ok: true }
}

// Deny a pending rejoin: persist the decision so the next retry short-circuits
// straight to the blocked path, and surface a blocked message now if the peer
// is still reachable via a stored writerKey.
async function denyRejoin (groupId, identityPublicKey) {
  const node = await db.get('pendingRejoin:' + groupId + ':' + identityPublicKey).catch(() => null)
  await db.put('deniedRejoin:' + groupId + ':' + identityPublicKey, { ts: Date.now() }).catch(() => {})
  if (node?.value?.writerKey) {
    await db.put('blockedWriter:' + groupId + ':' + node.value.writerKey, { memberId: node.value.memberId, ts: Date.now() }).catch(() => {})
  }
  await db.del('pendingRejoin:' + groupId + ':' + identityPublicKey).catch(() => {})
  return { ok: true }
}

// Ownership transfer — append a promoteOwner op. Both entry points (owner
// hand-off and non-owner inactivity claim) share the same op shape; the real
// security boundary lives in apply() so a tampered client can't bypass it.
async function transferOwnership (groupId, targetProfileId) {
  const profile = await getProfile()
  if (!profile?.id) throw new Error('transferOwnership: no profile')
  const group = await getGroup(groupId)
  if (!group) throw new Error('transferOwnership: group not found')
  if (group.ownerId !== profile.id) throw new Error('transferOwnership: not the owner')
  if (!targetProfileId) throw new Error('transferOwnership: missing target')
  if (!(group.members ?? []).some(m => m.id === targetProfileId)) {
    throw new Error('transferOwnership: target is not a member')
  }
  const base = bases.get(groupId)
  if (!base) throw new Error('transferOwnership: group base not open')
  if (!(await safeAppend(base, {
    promoteOwner: targetProfileId,
    promotedBy: profile.id,
    ts: Date.now(),
  }))) throw new Error('transferOwnership: append failed')
  return { ok: true }
}

async function claimOwnership (groupId) {
  const profile = await getProfile()
  if (!profile?.id) throw new Error('claimOwnership: no profile')
  const group = await getGroup(groupId)
  if (!group) throw new Error('claimOwnership: group not found')
  if (group.ownerId === profile.id) throw new Error('claimOwnership: already owner')
  if (!(group.members ?? []).some(m => m.id === profile.id)) {
    throw new Error('claimOwnership: not a member')
  }
  const base = bases.get(groupId)
  if (!base) throw new Error('claimOwnership: group base not open')
  // Fix 2 gate (TODO #117): judge owner-absence from the AUTHORITATIVE view,
  // never the local mirror. A stale local lastOwnerActivityTs can mean the owner
  // is genuinely gone (a legit claim) OR merely that we can't read the owner's
  // recent activity — an undecryptable encrypted view, or a base that hasn't
  // caught up. Catch up and read the view; canClaimOwnership refuses on an
  // unreadable view rather than seize the group on stale local state (the
  // owner-recovery landmine). apply() re-enforces the same rule against the view.
  await base.update().catch(() => {})
  const decision = canClaimOwnership({
    viewGroup: await groupInUse(groupId, base.view).catch(() => null),
    selfId: profile.id,
    now: Date.now(),
    inactivityMs: CLAIM_OWNERSHIP_INACTIVITY_MS,
  })
  if (!decision.ok) throw new Error('claimOwnership: ' + decision.reason)
  if (!(await safeAppend(base, {
    promoteOwner: profile.id,
    promotedBy: profile.id,
    ts: Date.now(),
  }))) throw new Error('claimOwnership: append failed')
  return { ok: true }
}

// Joiner-side: list groupIds for which the owner has queued our rejoin. Used
// by the UI to show a "waiting for approval" banner on the affected group.
async function listPendingApprovals () {
  const out = []
  for await (const { key } of db.createReadStream({ gt: 'pendingApproval:', lt: 'pendingApproval:\xff' })) {
    out.push(key.slice('pendingApproval:'.length))
  }
  return out
}

let _swarmBouncing = null

// iPhones: go to sleep with the app, so iOS does not end it (iosSleep.js). Null
// elsewhere.
const _sleeper = typeof Bare !== 'undefined' && Bare.platform === 'ios'
  ? require('./iosSleep.js').sleepWithApp(Bare, () => swarm, { log: (m) => console.log('[sleep] ' + m) })
  : null

// Force Hyperswarm to rebuild every connection from scratch.
//
// `swarm.flush()` alone does NOT do this and is why an iPhone took 2-4 minutes to
// show events after a long background. flush() is passive: it awaits discovery
// sessions that are already scheduled plus dials already in flight, then returns
// `true` the moment the queue is empty (hyperswarm/index.js `async flush`). It
// never re-announces, never re-looks-up and never re-dials. Meanwhile iOS has
// frozen the process long enough for the NAT mappings behind every holepunched
// UDP path to expire, so the sockets are zombies: dead on the wire, still `open`
// as far as the swarm is concerned. Nothing moves until each stream's own
// keep-alive finally gives up, and only THEN does hyperswarm requeue and redial.
// That expiry wait is the multi-minute delay.
//
// suspend()/resume() is hyperswarm's own answer to exactly this and was never
// called anywhere in the codebase. suspend() destroys every connection, aborts
// discovery, closes the DHT socket and resets the retry backoff; resume() rebinds
// the socket, re-announces the server, refreshes discovery on every topic and
// redials immediately with a clean attempt counter. Running them back to back on
// resume gets the whole recovery without needing anything to execute during the
// background transition, which on iOS is racy - the JS thread is being frozen.
async function bounceSwarm (reason) {
  if (!swarm) return
  if (_swarmBouncing) return _swarmBouncing
  _swarmBouncing = (async () => {
    const t0 = Date.now()
    try {
      await swarm.suspend()
      await swarm.resume()
      console.log('[swarm] bounced (' + reason + ') in ' + (Date.now() - t0) + 'ms')
    } catch (e) {
      console.warn('[swarm] bounce failed (' + reason + '):', e?.message)
      // Never leave the swarm parked. A suspend that lands and a resume that
      // throws would strand every group offline until the next app restart.
      try { if (swarm.suspended) await swarm.resume() } catch (e2) {}
    }
  })()
  try { await _swarmBouncing } finally { _swarmBouncing = null }
}

// Called by iOS BGAppRefreshTask to process any replicated blocks while backgrounded.
// Rebuilds the peer connections, waits for replication, then runs base.update()
// on every active group.
async function bgSync () {
  if (swarm) {
    // This only ever runs after iOS has had the app suspended, so the connections
    // are dead by definition. Rebuild rather than flush, unless the app was
    // asleep and has just opened them again itself.
    const reopened = _sleeper && _sleeper.settled()
    if (reopened) await reopened
    else await bounceSwarm('bgSync')
    // Give peers a few seconds to connect and replicate cores
    await new Promise(r => setTimeout(r, 5000))
  }
  const updates = []
  for (const [, base] of bases) {
    updates.push(base.update().catch(e => console.warn('[BGSYNC] update error:', e.message)))
  }
  await Promise.all(updates)
  // iOS puts the app to sleep once this answers, so not after a delay.
  await refreshReminders().catch(e => console.warn('[BGSYNC] reminders:', e.message))
  emitSync(null)
}

// Called when app returns to foreground — reconnect peers and update all
// Autobases so the UI shows fresh data immediately.
//
// `opts` comes from the RN shell's AppState handler: `bgMs` is how long we were
// away, `platform` is 'ios' | 'android'. Both are optional so older callers (and
// the desktop shell, which doesn't send them) keep the old flush-only behaviour.
// A local copy can hold a joiner's placeholder colour and emoji while the view
// has the real ones (TODO #227).
async function takeViewLook (groupId, base) {
  await viewCopied(groupId)
  const view = await groupInUse(groupId, base.view).catch(() => null)
  const local = (await db.get(NS.groups + groupId).catch(() => null))?.value
  if (!view || view.deleted || !local) return
  const next = withViewLook(local, view)
  if (['name', 'color', 'emoji', 'icon'].every(k => (next[k] ?? null) === (local[k] ?? null))) return
  await putGroupRecord(groupId, next, 'takeViewLook')
  emitSync(groupId, { groupChanged: true })
}

async function foregroundSync (opts = {}) {
  const bgMs = Number(opts?.bgMs) || 0
  // An iPhone that slept opens them again itself.
  const reopened = _sleeper && _sleeper.settled()
  if (reopened) await reopened
  const bounce = swarm && !reopened && shouldBounceSwarm({
    bgMs,
    platform: opts?.platform,
    connections: swarm.connections?.size ?? 0
  })
  if (bounce) await bounceSwarm('foreground after ' + Math.round(bgMs / 1000) + 's')
  else if (swarm) await swarm.flush().catch(() => {})
  for (const [groupId, base] of bases) {
    try {
      if (await isForgottenGroup(groupId)) continue
      await base.update()
      // Re-mirror group record from Autobase view to local DB to catch any
      // membership changes that mirrorToLocal may have missed during apply()
      await viewCopied(groupId)
      const gNode = { value: await groupInUse(groupId, base.view) }
      if (gNode.value) {
        const localNode = await db.get(NS.groups + groupId).catch(() => null)
        const localMembers = localNode?.value?.members ?? []
        const viewMembers = gNode.value.members ?? []
        // If the view has fewer members (removal happened), update local DB
        if (viewMembers.length !== localMembers.length ||
            !viewMembers.every(vm => localMembers.some(lm => lm.id === vm.id))) {
          const lv = localNode?.value
          await putGroupRecord(groupId, {
            ...gNode.value,
            color: gNode.value.color || lv?.color,
            name:  gNode.value.name  || lv?.name,
            emoji: gNode.value.emoji || lv?.emoji,
            icon:  gNode.value.icon  ?? lv?.icon,
            joinedAt: lv?.joinedAt || gNode.value.joinedAt,
            nickname: lv?.nickname || gNode.value.nickname,
            // Fourth view-to-local write that dropped the local-only key. Fires
            // whenever the view's member set has drifted from local, so a single
            // foreground sync after such a drift would silently disable the
            // group's encryption and strip `enc` from every later invite.
            encryptionKey: lv?.encryptionKey || gNode.value.encryptionKey,
          }, 'foregroundSync:re-mirror')
          emitSync(groupId, { groupChanged: true })
        }
      }
      await takeViewLook(groupId, base)
    } catch (e) { console.warn('[FGSYNC] error:', e.message) }
  }
  scheduleMorningDigest().catch(e => console.warn('morning digest fg:', e.message))
}

async function resyncGroup (groupId) {
  const base = bases.get(groupId)
  if (!base) return
  send({ type: 'event', event: 'syncing', data: { groupId } })
  try {
    // Bounce Hyperswarm on this group's topic — forces fresh peer discovery,
    // recovering from silently-dropped connections (backgrounded sockets, stale DHT).
    const group = await getGroup(groupId).catch(() => null)
    if (swarm && group?.groupKey) {
      try {
        const topic = groupSwarmTopic(group.groupKey, group.encryptionKey)
        await swarm.leave(topic).catch(() => {})
        swarm.join(topic, { server: true, client: true })
        await swarm.flush().catch(() => {})
      } catch (e) { console.warn('[RESYNC] swarm bounce:', e?.message) }
    }

    // Re-broadcast writer-announce on open channels — if the owner has come
    // online since the last handshake, this is how they learn to grant addWriter.
    try {
      const profile = await getProfile().catch(() => null)
      const writerKey = b4a.toString(base.local.key, 'hex')
      sendToGroup(groupId, await buildWriterAnnounce(groupId, writerKey, profile?.id))
    } catch (e) { console.warn('[RESYNC] announce:', e?.message) }

    // Eagerly download every writer's core to tip. Hypercore's default is
    // lazy-pull (only fetch blocks apply() needs); this forces "pull everything
    // any connected peer will serve" so future events / membership tips land
    // even when the local apply loop wouldn't have asked for them.
    const writers = base.activeWriters || base.writers || []
    const deadline = Date.now() + 8000
    const downloads = []
    for (const w of writers) {
      const core = w?.core
      if (!core) continue
      try {
        if (typeof core.update === 'function') {
          await core.update().catch(() => {})
        }
        const end = core.length
        if (end > 0 && typeof core.download === 'function') {
          const range = core.download({ start: 0, end })
          if (range && typeof range.done === 'function') {
            downloads.push(range.done().catch(() => {}))
          }
        }
      } catch (e) {}
    }
    if (downloads.length) {
      const remaining = Math.max(0, deadline - Date.now())
      await Promise.race([
        Promise.all(downloads),
        new Promise(r => setTimeout(r, remaining)),
      ])
    }

    // Force Autobase to re-run apply() over anything that arrived.
    await base.update().catch(e => console.warn('[RESYNC] base.update:', e?.message))

    const view = base.view
    if (!view) {
      send({ type: 'event', event: 'synced', data: { groupId, ts: Date.now() } })
      return
    }
    const changedEvents = []
    let groupChanged = false
    await viewCopied(groupId)
    for await (const { key, value } of rowsInUse(groupId, view)) {
      if (key.startsWith('events:')) {
        // Respect local delete tombstone - never resurrect user-deleted events.
        // Scoped by group so an unshare from ANOTHER group doesn't block this
        // group's copy (TODO #122).
        const eventId = eventIdFromKey(key)
        if (await isEventTombstoned(eventId, groupId)) continue
        const existing = await db.get(key).catch(() => null)
        let mergedEvent = value
        if (existing?.value) {
          const mergedGroups = [...new Set([...(existing.value.groups ?? []), ...(value.groups ?? []), groupId])]
          if ((existing.value.updatedAt ?? 0) > (value.updatedAt ?? 0)) {
            mergedEvent = { ...existing.value, groups: mergedGroups }
          } else {
            mergedEvent = { ...value, groups: mergedGroups }
          }
          if (sameExceptUpdatedAt(existing.value, mergedEvent)) continue
        }
        await putStreamedRecord(key, mergedEvent, 'resyncGroup:event')
        if (!existing?.value) noteArrivedEvent(mergedEvent)
        changedEvents.push(mergedEvent)
      } else if (key.startsWith(NS.avatars)) {
        // Repair missing avatar bytes. apply() mirrors avatars via mirrorToLocal
        // on the first pass, but if the op was already linearised when this peer
        // joined and mirror silently dropped it, the hash is referenced in member
        // records with no local bytes — UI renders "?". Put-if-absent matches
        // mirrorToLocal's avatar branch.
        const existing = await db.get(key).catch(() => null)
        if (!existing) await putStreamedRecord(key, value, 'resyncGroup:avatar')
      } else if (isGroupRecordKey(key)) {
        const existing = await db.get(key).catch(() => null)
        const localJoinedAt  = existing?.value?.joinedAt  ?? 0
        const viewUpdatedAt  = value?.updatedAt ?? 0
        // If the Autobase view state pre-dates our current join, the local members
        // written by handleInviteLink are fresher — don't let stale pre-leave data
        // (e.g. old keypair entries from a previous install) pollute the member list.
        const existingMembers = existing?.value?.members ?? []
        const incomingMembers = value.members ?? []
        const mergedMap = new Map()
        for (const m of existingMembers) mergedMap.set(m.id, m)
        for (const m of incomingMembers) {
          const prev = mergedMap.get(m.id)
          if (viewUpdatedAt < localJoinedAt) {
            // Autobase is older than our join — only replace Inviter placeholders,
            // don't add new IDs (prevents stale entries from old profiles on rejoin)
            if (prev && prev.name === 'Inviter' && m.name !== 'Inviter')
              mergedMap.set(m.id, { ...m, avatar: prev.avatar || m.avatar, nickname: m.nickname || prev?.nickname || '' })
          } else {
            if (!prev) {
              mergedMap.set(m.id, m)
            } else if (prev.name === 'Inviter' && m.name !== 'Inviter') {
              mergedMap.set(m.id, { ...m, avatar: prev.avatar || m.avatar, nickname: m.nickname || prev?.nickname || '' })
            } else {
              // Existing member — prefer local avatar (may be newer than view)
              mergedMap.set(m.id, { ...m, avatar: prev.avatar || m.avatar, nickname: prev.nickname || m.nickname || '' })
            }
          }
        }
        const dedupRemoved = deduplicateReinstalls(mergedMap, existingMembers, incomingMembers)
        // Combine removedMembers from all sources
        const removedMap = new Map()
        for (const m of (existing?.value?.removedMembers ?? [])) removedMap.set(m.id ?? m, m)
        for (const m of (value.removedMembers ?? []))           removedMap.set(m.id ?? m, m)
        for (const m of dedupRemoved)                           removedMap.set(m.id, m)
        for (const id of removedMap.keys()) mergedMap.delete(id)
        // Preserve group metadata (color/name/emoji/icon) from local DB when
        // the Autobase view record has none (e.g. joiner's broadcastSelf on rejoin)
        const ev = existing?.value
        const { members: splitMembers } = await splitMembersInline([...mergedMap.values()])
        const mergedGroup = {
          ...value,
          color:   value.color   || ev?.color,
          name:    value.name    || ev?.name,
          emoji:   value.emoji   || ev?.emoji,
          icon:    value.icon    ?? ev?.icon,
          joinedAt: ev?.joinedAt || value.joinedAt,
          // FIFTH view-to-local write that dropped the local-only key, and the
          // only one ever observed firing in the wild (TODO #123). The view copy
          // is keyless by construction - appendGroupWithAvatarSplit strips the
          // key on every append - so merging it over the local record silently
          // disables the group's encryption unless the local key is carried
          // across, exactly as the foregroundSync re-mirror does. This site is
          // reached on every join (App.jsx:744) and on the TODO #124 keyless
          // repair (App.jsx:1346), so it destroyed the key moments after the
          // repair had restored it, which is why the banner kept coming back.
          encryptionKey: ev?.encryptionKey || value.encryptionKey,
          // Carried for the same reason as the key, and specifically so the
          // equality check below still works now that the view record no longer
          // holds the latch (TODO #147). Without it every resync would rewrite
          // the group and emit a change that changed nothing.
          encrypted: ev?.encrypted ?? value.encrypted,
          removedMembers: [...removedMap.values()],
          members: splitMembers,
        }
        if (ev && sameExceptUpdatedAt(ev, mergedGroup)) continue
        // Through the dispatcher, not db.put: writing the key back above is
        // belt, this is braces, and it means a future regression here logs a
        // BLOCKED line naming this site instead of failing silently.
        await putStreamedRecord(key, mergedGroup, 'resyncGroup:view-merge')
        groupChanged = true
      }
    }
    if (changedEvents.length || groupChanged) {
      emitSync(groupId, { changedEvents, groupChanged })
    }
    if (changedEvents.length) scheduleWidgetCacheRefresh()
    send({ type: 'event', event: 'synced', data: { groupId, ts: Date.now() } })
  } catch(e) {
    console.error('[RESYNC] error:', e.message)
    send({ type: 'event', event: 'synced', data: { groupId, ts: Date.now(), error: e.message } })
  }
}

async function resyncAll () {
  const ids = [...bases.keys()]
  for (const gid of ids) {
    await resyncGroup(gid).catch(e => console.warn('[RESYNC_ALL]', gid, e?.message))
  }
  send({ type: 'event', event: 'synced', data: { groupId: null, ts: Date.now() } })
}

function isInvitedToEvent (event, profileId, ownedGroupIds) {
  if (!event.invitees || event.invitees.length === 0) return true
  if (event.creatorId === profileId) return true
  if (event.invitees.includes(profileId)) return true
  // Owner bypass: a group owner has full visibility into their own group,
  // independent of invitees[]. Without this, a mnemonic-restored owner whose
  // restored profile.id differs from the legacy creatorId/invitees baked into
  // pre-recovery events sees nothing on their own device. See TODO #86.
  if (ownedGroupIds && ownedGroupIds.size && (event.groups ?? []).some(g => ownedGroupIds.has(g))) return true
  return false
}

async function listOwnedGroupIds (profileId) {
  const owned = new Set()
  if (!profileId) return owned
  for await (const { value } of db.createReadStream({ gt: NS.groups, lt: NS.groups + '\xff' })) {
    if (value?.ownerId === profileId) owned.add(value.id)
  }
  return owned
}

// ── Who wrote what in a shared calendar (TODO #272, #273, #274) ──────────────
// The rules and what is kept about a device are in lib/whoWrote.js. Here: where
// that knowledge comes from, and what this device uses instead of a stored row.

const _authors = new Map()          // groupId -> promise of writer key -> author
const _writersNoted = new Set()     // groups whose earlier writers are on record
const _groupIdOf = new WeakMap()    // group base -> groupId
const _introduced = new Set()       // groups this device signed an entry in since it started
const _signing = new Map()          // groupId -> the entry being signed, so they are sent in order
const _copying = new Map()          // groupId -> copy of the view now under way, if any

// After skipping entries, what this device had is compared with the view first.
// Anything that changes its own copy waits for that, but not forever.
const viewCopied = (groupId) => {
  const copying = _copying.get(groupId)?.()
  return copying && Promise.race([copying, new Promise(resolve => setTimeout(resolve, 10000))])
}

const rowsUnder = (prefix) => db.createReadStream({ gt: prefix, lt: prefix + '\xff' })
const myIdentityHex = () => _identity ? b4a.toString(_identity.identityPublicKey, 'hex') : null

function authorsOf (groupId) {
  if (!_authors.has(groupId)) _authors.set(groupId, loadAuthors(groupId))
  return _authors.get(groupId)
}

async function loadAuthors (groupId) {
  const authors = new Map()
  const prefix = 'author:' + groupId + ':'
  for await (const { key, value } of rowsUnder(prefix)) authors.set(key.slice(prefix.length), value)
  // Introductions heard by earlier versions, and this person's own devices.
  const add = (writerKey, identity) => {
    const known = authors.get(writerKey)
    if (identity && !known?.ids?.length) authors.set(writerKey, { ...known, ids: [identity] })
  }
  const heard = 'writerIdentity:' + groupId + ':'
  for await (const { key, value } of rowsUnder(heard)) add(key.slice(heard.length), value?.identityPublicKey)
  for await (const { value } of rowsUnder('deviceGroupWriter:' + groupId + ':')) add(value?.groupWriterKey, myIdentityHex())
  return authors
}

async function saveAuthor (groupId, writerKey, more) {
  if (!isWriterKey(writerKey)) return
  const authors = await authorsOf(groupId)
  const known = authors.get(writerKey) ?? {}
  const union = (a, b) => [...new Set([...(a ?? []), ...(b ?? [])])]
  const next = { ...known, ...more }
  if (more.ids) next.ids = union(known.ids, more.ids)
  if (more.as) next.as = union(known.as, more.as)
  if (JSON.stringify(next) === JSON.stringify(known)) return
  authors.set(writerKey, next)
  await db.put('author:' + groupId + ':' + writerKey, next).catch(() => {})
  if (more.ids) setTimeout(() => useNowAllowed(groupId, writerKey).catch(e => console.warn('[author]', groupId, e?.message)), 0)
}

// The devices that already wrote here when this one starts keeping track, or
// after it skipped entries. Not from apply(): the list cannot be read there.
async function noteEarlierWriters (groupId, base) {
  const done = 'writersNoted:' + groupId
  if (!_writersNoted.has(groupId) && !await db.get(done)) {
    const authors = await authorsOf(groupId)
    const members = (await base.view.get(NS.groups + groupId))?.value?.members ?? []
    for await (const { key } of base.system.list()) {
      const writerKey = b4a.toString(key, 'hex')
      if (authors.get(writerKey)?.ids?.length || authors.get(writerKey)?.says) continue
      const says = members.find(m => m?.writerKey === writerKey)?.id
      await saveAuthor(groupId, writerKey, { early: true, ...(says && { says }) })
    }
    await db.put(done, { ts: Date.now() })
  }
  _writersNoted.add(groupId)
}

function identityFromProof (proofHex, writerKey) {
  try {
    const found = IdentityKey.verify(b4a.from(proofHex, 'hex'), null, { expectedDevice: b4a.from(writerKey, 'hex') })
    return found ? b4a.toString(found.identityPublicKey, 'hex') : null
  } catch { return null }
}

// A member id from before 1.0.22 is a public key. Its owner signs their identity
// with it, which shows that both belong to one person.
function oldIdProof (profile) {
  if (!profile?.secretKey || profile.id !== profile.publicKey || !_identity) return null
  return { id: profile.id, sig: signMessage({ id: profile.id, identity: myIdentityHex() }, profile.secretKey) }
}
const ownsOldId = (old, identity) => typeof old?.id === 'string' && verifySignature({ id: old.id, identity }, old.sig, old.id)

// Add who wrote it to an entry. Older versions ignore the field and it is not
// stored in the shared view. The first entry after a start also vouches for this
// person's other devices, which may be on an older version.
async function withAuthor (groupId, base, op) {
  if (!op || Array.isArray(op) || op.type === 'avatar') return op
  const first = !_introduced.has(groupId)
  if (!first && op.op === 'put' && op.type === 'event' && !isLocked(op.value)) return op
  const writerKey = b4a.toString(base.local.key, 'hex')
  const proof = await getOrCreateWriterProof(groupId, writerKey)
  if (!proof) return op
  const who = { p: b4a.toString(proof, 'hex') }
  const old = oldIdProof(await getProfile())
  if (old) who.old = old
  if (first) {
    const mine = myIdentityHex()
    for (const [other, author] of await authorsOf(groupId)) {
      if (other === writerKey || !author.ids?.includes(mine)) continue
      const theirs = await IdentityKey.bootstrap({ identity: _identity.identityKeyPair }, b4a.from(other, 'hex'))
      who.d = { ...who.d, [other]: b4a.toString(theirs, 'hex') }
    }
  }
  return { ...op, who }
}

function signed (groupId, base, op) {
  const next = (_signing.get(groupId) ?? Promise.resolve())
    .then(() => withAuthor(groupId, base, op))
    .catch(e => { console.warn('[author] not signed:', groupId, e?.message); return op })
  _signing.set(groupId, next)
  return next
}

async function noteAuthor (groupId, writerKey, who) {
  const known = (await authorsOf(groupId)).get(writerKey)
  if (known?.sure && !who.d && (!who.old || known.old)) return
  const identity = identityFromProof(who.p, writerKey)
  if (!identity) return
  await saveAuthor(groupId, writerKey, {
    ids: [identity], sure: true, ...(ownsOldId(who.old, identity) && { old: who.old.id }),
  })
  for (const [other, proof] of Object.entries(who.d ?? {}).slice(0, 20)) {
    if (isWriterKey(other) && identityFromProof(proof, other) === identity) await saveAuthor(groupId, other, { ids: [identity] })
  }
}

// `refused:{groupId}:{key}` holds what this device uses instead of a stored row
// that has a change it did not take over. It counts only while exactly that row
// is stored, so it can never hide something newer. Entries that arrive late can
// bring back a row stored before: `refusedPast:` keeps those until they cannot.
const refusedKey = (groupId, key) => 'refused:' + groupId + ':' + key
const refusedPastKey = (groupId, key, digest) => 'refusedPast:' + groupId + ':' + digest + ':' + key

async function rowInUse (groupId, key, stored) {
  const row = (await db.get(refusedKey(groupId, key)))?.value
  if (!row) return stored ?? null
  const digest = rowDigest(stored)
  const refused = row.stored === digest ? row : (await db.get(refusedPastKey(groupId, key, digest)))?.value
  return refused ? refused.use : stored ?? null
}

async function groupInUse (groupId, view) {
  const key = NS.groups + groupId
  return rowInUse(groupId, key, (await view.get(key))?.value ?? null)
}

// After a skipped change of owner the owner known before can still take the
// calendar back, so this device does not leave it on the new one's word yet.
const OWNER_SETTLES_MS = 7 * 24 * 60 * 60 * 1000
async function ownerJustChanged (groupId, ownerId) {
  const before = (await db.get('ownerBefore:' + groupId))?.value
  return !!before && before.id !== ownerId && Date.now() - before.ts < OWNER_SETTLES_MS
}

async function setRowInUse (groupId, key, stored, use, more) {
  if (!rowType(key)) return
  const row = refusedKey(groupId, key)
  const before = (await db.get(row))?.value
  const same = sameRow(key, stored, use)
  if (same && !before) return
  const digest = rowDigest(stored)
  if (before?.stored !== undefined && before.stored !== digest) await db.put(refusedPastKey(groupId, key, before.stored), before)
  await db.del(refusedPastKey(groupId, key, digest))
  await db.put(row, same ? {} : { by: before?.by, as: before?.as, ...more, use: use ?? null, stored: digest })
}

// Once the rows stored before cannot come back.
async function forgetPastRefusals (groupId) {
  for await (const { key } of rowsUnder('refusedPast:' + groupId + ':')) await db.del(key)
  for await (const { key, value } of rowsUnder(refusedKey(groupId, ''))) if (value.stored === undefined) await db.del(key)
}

// Every row of a calendar as this device uses it.
async function * rowsInUse (groupId, view) {
  const prefix = refusedKey(groupId, '')
  for await (const { key, value } of view.createReadStream()) {
    const use = await rowInUse(groupId, key, value)
    if (use && fitsCalendar(rowType(key), key, use, groupId)) yield { key, value: use }
  }
  for await (const { key: row } of rowsUnder(prefix)) {
    const key = row.slice(prefix.length)
    const use = await rowInUse(groupId, key, null)
    if (use && !await view.get(key)) yield { key, value: use }
  }
}

// What the device that wrote an entry may do here. `asked` collects the members
// it was accepted as.
async function whoMay (groupId, writerKey, view) {
  const authors = await authorsOf(groupId)
  const group = await groupInUse(groupId, view)
  if (writerKey && !_writersNoted.has(groupId)) {
    if (await db.get('writersNoted:' + groupId)) _writersNoted.add(groupId)
    else if (!authors.get(writerKey)?.ids?.length) await saveAuthor(groupId, writerKey, { early: true })
  }
  const asked = new Set()
  const may = (memberId) => {
    if (!writerKey) return true
    const ok = mayActAs(memberId, writerKey, { authors, group })
    if (ok && memberId && !hasProof(memberId, authors)) asked.add(memberId)
    return ok
  }
  // An event that is not in this calendar: someone from a calendar it is in.
  const mayEditIn = async (event) => {
    for (const id of event.groups ?? []) {
      const other = (await db.get(NS.groups + id))?.value
      if ((other?.members ?? []).some(m => personOf(m.id, writerKey, { authors, group: other }) !== 'no')) return true
    }
    return false
  }
  // The owner copied a calendar into this one, with everyone's events and answers.
  const isCopy = () => !!group?.migratedFrom && may(group.ownerId)
  // The owner this device knew before it skipped entries can take it back.
  const ownerBefore = (await db.get('ownerBefore:' + groupId))?.value?.id
  const takesBack = () => !!ownerBefore && group?.ownerId !== ownerBefore && may(ownerBefore)
  return { group, may, mayEditIn, isCopy, ownerBefore, takesBack, asked }
}

// What this device uses of a row put in a shared calendar, or null for nothing.
// `before` is what it used until now.
async function takePut (groupId, view, { type, key, value }, before, who) {
  if (!fitsCalendar(type, key, value, groupId)) return null
  if (type === 'group') {
    return value.ownerId === who.ownerBefore && who.takesBack() ? value : takeGroup(value, before, who.may)
  }
  if (type === 'groupMembers') return mayManage(who.group, who.may) ? value : null
  if (type === 'rsvp') return who.may(value.memberId) || (!before && who.isCopy()) ? value : null
  if (type !== 'event') return value
  // Moved from another day: that row is the event it changes.
  const movedFrom = value._prevDate && value._prevDate !== value.date ? NS.events + value._prevDate + ':' + value.id : null
  const shared = before ?? (movedFrom && await rowInUse(groupId, movedFrom, (await view.get(movedFrom))?.value))
  if (shared) return takeEvent(value, shared, { may: who.may, mayEdit: () => true })
  if (who.isCopy()) return value
  // Not in this calendar yet, but this device can have it from elsewhere.
  const local = (await db.get(key))?.value ?? (movedFrom && (await db.get(movedFrom))?.value)
  const mayEdit = !local || local.groups?.includes(groupId) || await who.mayEditIn(local)
  return takeEvent(value, local, { may: who.may, mayEdit: () => mayEdit })
}

async function mayDelete (groupId, { type, key }, before, who) {
  if (type !== rowType(key)) return false
  if (type === 'rsvp') return who.may(key.slice(key.lastIndexOf(':') + 1))
  if (type !== 'event') return false
  let event = before ?? (await db.get(key))?.value
  if (!event) {
    // Not on that day. It can still be here on another one.
    const id = eventIdFromKey(key)
    for await (const { value } of rowsUnder(NS.events)) {
      if (value?.id === id) { event = value; break }
    }
  }
  if (!event || who.may(event.creatorId)) return true
  return !isLocked(event) && (!!before || !!event.groups?.includes(groupId) || await who.mayEditIn(event))
}

// Who could have made a change that was not taken over: when the device turns
// out to be theirs, it is used after all.
const allowedAuthors = (type, use, stored, group) => type === 'event' ? [(use ?? stored)?.creatorId]
  : type === 'rsvp' ? [(use ?? stored)?.memberId] : [group?.ownerId, ...(group?.admins ?? [])]

async function useNowAllowed (groupId, writerKey) {
  const base = bases.get(groupId)
  if (!base) return
  const prefix = refusedKey(groupId, '')
  const { may } = await whoMay(groupId, writerKey, base.view)
  const allowed = (r) => r.by === writerKey && (r.as ?? []).filter(Boolean).some(may)
  for await (const { key, value } of rowsUnder('refusedPast:' + groupId + ':')) if (allowed(value)) await db.del(key)
  for await (const { key: row, value } of rowsUnder(prefix)) {
    if (!allowed(value)) continue
    const key = row.slice(prefix.length)
    const stored = (await base.view.get(key))?.value ?? null
    await db.put(row, {})
    if (value.stored !== rowDigest(stored)) continue
    if (stored && fitsCalendar(rowType(key), key, stored, groupId)) {
      if (!stored.deleted) await mirrorToLocal(rowType(key), key, stored, groupId)
    } else if (rowType(key) === 'event') await unshareEventFromGroup(key, groupId)
    else await deleteFromLocal(rowType(key), key)
    emitSync(groupId, { fullReload: true })
  }
}

// Is every other device that writes here known to be someone else's?
async function onlyDeviceOfMine (groupId, base, me) {
  const authors = await authorsOf(groupId)
  const group = (await db.get(NS.groups + groupId))?.value
  const own = b4a.toString(base.local.key, 'hex')
  // What is known here first: the list can need blocks from others.
  const known = [group?.members?.find(m => m.id === me)?.writerKey, ...authors.keys()].filter(Boolean)
  if (known.some(w => w !== own && personOf(me, w, { authors, group }) === 'yes')) return false
  for await (const { key } of base.system.list()) {
    const writerKey = b4a.toString(key, 'hex')
    if (writerKey !== own && personOf(me, writerKey, { authors, group }) !== 'no') return false
  }
  return true
}

// After skipping entries this device cannot see who wrote what. What belongs to
// this person and was changed meanwhile, while `onlyMe()` says that no other
// device of theirs can have done it, stays as it is here and is put back. An
// event also keeps the creator it has here: that never changes.
async function keepMine (groupId, key, stored, onlyMe) {
  const me = (await getProfile())?.id
  const mine = (await db.get(key))?.value
  if (!me || !mine) return stored
  const type = rowType(key)
  const others = (memberId) => memberId !== me
  let use = stored
  if (type === 'event' && mine.groups?.includes(groupId)) {
    const newCreator = !!mine.creatorId && mine.creatorId !== stored.creatorId
    if (!newCreator && mine.creatorId !== me) return stored
    const { privateNote, ...shared } = calendarsLib.stripPersonalFields(mine)
    const { _prevDate, ...now } = stored
    if (sameExceptUpdatedAt(shared, now)) return stored
    use = takeEvent(stored, shared, { may: newCreator ? () => false : others, mayEdit: () => true }) ?? shared
    if (newCreator) onlyMe = () => true
  } else if (type === 'rsvp' && mine.memberId === me && mine.status !== stored.status) {
    use = mine
  } else if (type === 'group' && mine.ownerId === me) {
    const away = Date.now() - (mine.lastOwnerActivityTs ?? mine.updatedAt ?? 0)
    if (stored.ownerId !== me && away > CLAIM_OWNERSHIP_INACTIVITY_MS) return stored
    const { deleted, deletedAt, ...before } = stored
    for (const field of ['ownerId', 'admins', 'members', 'removedMembers', 'name', 'color', 'emoji', 'icon']) before[field] = mine[field]
    use = takeGroup(stored, before, others)
    if (!groupLooksDifferent(use, stored)) return stored
  }
  if (use === stored || !await onlyMe()) return stored
  await setRowInUse(groupId, key, stored, use)
  schedulePutBack(groupId)
  return use
}

// Put back what someone else changed: this device writes its own version again,
// as an ordinary change, so every version follows. Only the event's creator, the
// person an answer belongs to and the calendar's owner do this.
const PUT_BACK_PER_DAY = 5
const WRITER_LIST_TIMEOUT_MS = 3000
const _putBackTimers = new Map()
function schedulePutBack (groupId) {
  if (_putBackTimers.has(groupId)) return
  // Not all of a person's devices at the same moment.
  const timer = setTimeout(() => {
    _putBackTimers.delete(groupId)
    putBack(groupId).catch(e => console.warn('[putback]', groupId, e?.message))
  }, 2000 + Math.random() * 4000)
  if (timer.unref) timer.unref()
  _putBackTimers.set(groupId, timer)
}

async function putBack (groupId) {
  const base = bases.get(groupId)
  const me = (await getProfile())?.id
  if (!base?.writable || !me || leftGroups.has(groupId) || !await db.get(NS.groups + groupId)) return
  const prefix = refusedKey(groupId, '')
  const dels = []
  const puts = []
  const now = Date.now()
  for await (const { key: row, value: { use: inUse, stored: digest } } of rowsUnder(prefix)) {
    const key = row.slice(prefix.length)
    const type = rowType(key)
    const stored = (await base.view.get(key))?.value ?? null
    if (digest !== rowDigest(stored)) continue
    let use = inUse
    if (type === 'group') {
      // A removal can be in the owner's own copy only, when it came in late.
      const gone = (await db.get(key))?.value?.removedMembers ?? []
      const goneIds = new Set(gone.map(m => m.id ?? m))
      if (use?.members) {
        use = {
          ...use,
          members: use.members.filter(m => !goneIds.has(m.id)),
          removedMembers: [...(use.removedMembers ?? []).filter(m => !goneIds.has(m.id ?? m)), ...gone],
        }
      }
      if (use?.ownerId !== me || use.deleted || !groupLooksDifferent(use, stored)) continue
      // Also clears them from the removed members each device keeps for itself.
      const removed = new Set((stored?.removedMembers ?? []).map(m => m.id ?? m))
      const listed = new Set((stored?.members ?? []).map(m => m.id))
      for (const { id } of use.members ?? []) {
        if (removed.has(id) || !listed.has(id)) dels.push({ op: 'purgeMember', groupId, memberId: id, purgedAt: now })
      }
    } else {
      if (allowedAuthors(type, use, stored)[0] !== me) continue
      if (type === 'event' && !isLocked(use) && !isLocked(stored)) continue
      if (!use) {
        dels.push({ op: 'del', type, key, ts: now, updatedById: me, ...(type === 'event' && { scope: 'group' }) })
        continue
      }
    }
    // Without a time it also replaces a row dated in the future.
    const { updatedAt, ...value } = type === 'group' ? fullGroup(use) : use
    const ahead = (stored?.updatedAt ?? 0) > now
    if (ahead && type === 'rsvp') dels.push({ op: 'del', type, key, ts: now, updatedById: me })
    puts.push({ op: 'put', type, key, value: ahead ? value : { ...value, updatedAt: now + 1 } })
  }
  if (!dels.length && !puts.length) return
  const count = 'putBack:' + groupId
  const today = (await db.get(count))?.value
  const spent = today && now - today.since < 24 * 60 * 60 * 1000 ? today : { since: now, n: 0 }
  if (spent.n >= PUT_BACK_PER_DAY) { console.warn('[putback] enough for today:', groupId); return }
  await db.put(count, { ...spent, n: spent.n + 1 })
  console.log('[putback]', groupId, dels.length + puts.length, 'entries')
  for (const op of [...dels, ...puts]) await safeAppend(base, op, 'put back')
}

// Phase 5: identity-level kick mirror. For every removed member with a known
// identity (skip the owner defensively), set a blockedIdentity entry, and
// backfill blockedWriter for any of their already-known writer keys via the
// writerIdentity index. Idempotent - safe on every group-put. Approving a rejoin
// clears these in approveRejoin. Goes by the stored record: these decide who can
// write, which has to come out the same on every version.
async function blockRemovedMembers (groupId, group) {
  for (const rm of group.removedMembers ?? []) {
    const idHex = rm?.identityPublicKey
    if (!idHex) continue
    if (rm.id && rm.id === group.ownerId) continue
    await db.put('blockedIdentity:' + groupId + ':' + idHex, {
      memberId: rm.id ?? null,
      ts: Date.now(),
    }).catch(() => {})
    for await (const { value: wiVal, key: wiKey } of db.createReadStream({
      gt: 'writerIdentity:' + groupId + ':',
      lt: 'writerIdentity:' + groupId + ':\xff',
    })) {
      if (wiVal?.identityPublicKey !== idHex) continue
      const wk = wiKey.slice(('writerIdentity:' + groupId + ':').length)
      await db.put('blockedWriter:' + groupId + ':' + wk, {
        memberId: rm.id ?? wiVal.memberId ?? null,
        identityPublicKey: idHex,
        ts: Date.now(),
      }).catch(() => {})
    }
  }
}

// Reinvite or purge a member. Stored on every version; used here only when the
// owner or an admin of this calendar wrote it.
async function manageMembers (groupId, view, val, writerKey, stored, change, tag, ts, changeUsed = change) {
  const key = NS.groups + val.groupId
  const next = change(stored)
  if (val.groupId !== groupId) { await view.put(key, next); return false }
  const before = await rowInUse(groupId, key, stored)
  const who = await whoMay(groupId, writerKey, view)
  await view.put(key, next)
  const allowed = !!before && (mayManage(before, who.may) || who.takesBack())
  const use = allowed ? changeUsed(before) : before
  await setRowInUse(groupId, key, next, use, !allowed && { by: writerKey, as: allowedAuthors('group', null, null, before) })
  if (!allowed) {
    console.warn('[group] member change not taken over:', groupId)
    schedulePutBack(groupId)
    return false
  }
  if (who.asked.size) await saveAuthor(groupId, writerKey, { as: [...who.asked] })
  // View records never carry the local-only encryptionKey - merge it back
  // from the local record so a reinvite doesn't strip it (see the group
  // LWW merge below).
  await putGroupRecord(groupId, use, tag)
  // Mark member as reinstated so mirrorToLocal won't re-add them to removedMembers
  await db.put('reinstated:' + groupId + ':' + val.memberId, { ts }).catch(() => {})
  return true
}

function makeApply (groupId) {
  return async function apply (nodes, view, host) {
    await viewCopied(groupId)
    const base = bases.get(groupId)
    const localKey = base ? b4a.toString(base.local.key, 'hex') : null
    for (const node of nodes) {
      let val = node.value
      if (!val) continue
      const bad = badEntry(val)
      if (bad) { console.warn('[group] skipped a damaged entry:', groupId, bad); continue }
      const nodeWriterKey = node.from?.key ? b4a.toString(node.from.key, 'hex') : null
      if (nodeWriterKey && val.who) await noteAuthor(groupId, nodeWriterKey, val.who)

      // Writer announcement — add them as a writer
      if (val.addWriter) {
        // Swallow addWriter on a migrated old base — new writers belong on the new base.
        if (migratedGroups.has(groupId)) continue
        // `indexer: false` (#159 release N+1) means two different things, told
        // apart by `demote`:
        //
        // - A GRANT (no `demote`): add this device as a plain writer. For a key
        //   that is already a writer it changes nothing. A device that has not
        //   caught up can re-grant a writer it does not know about yet, and if
        //   that op linearised after a promotion it would otherwise demote a
        //   signer the policy just chose. Seen in signer-policy-e2e.js.
        // - A DEMOTION (`demote: true`, written only by the signer policy):
        //   take signing away from an existing writer and nothing else. It must
        //   not go through the block checks below. Those read this device's
        //   local records, so a peer that blocked the writer would skip it while
        //   every other peer applied it, and the group would disagree about who
        //   signs. Losing privilege is always safe to apply.
        //
        // Both read only base state, so every peer decides the same way.
        if (val.indexer === false) {
          const keyBuf = b4a.from(val.addWriter, 'hex')
          const existing = await host.system.get(keyBuf).catch(() => null)
          if (val.demote === true) {
            if (!existing) continue
            // Never demote the last signer: nothing could ever be finalised
            // again (harness scenario H). Autobase guards this for
            // removeWriter but not for a demotion through add.
            const idx = host.system.indexers || []
            if (idx.length === 1 && b4a.equals(idx[0].key, keyBuf)) continue
            await host.addWriter(keyBuf, { indexer: false })
            continue
          }
          if (existing) continue
        }
        // Check if this writer was blocked by the owner — if so skip granting access
        const writerBlocked = await db.get('blockedWriter:' + groupId + ':' + val.addWriter).catch(() => null)
        if (writerBlocked) continue
        // Multi-device kick (Phase 5): if we know which identity owns this
        // writerKey via writer-announce, refuse if that identity is blocked.
        // Race window: addWriter may arrive before writer-announce, in which
        // case we admit; the writer-announce branch below back-fills
        // blockedWriter if the identity turns out to be blocked, so future
        // addWriter ops for the same writerKey are denied even though this
        // op slipped through.
        const wi = await db.get('writerIdentity:' + groupId + ':' + val.addWriter).catch(() => null)
        if (wi?.value?.identityPublicKey) {
          const idBlocked = await db.get('blockedIdentity:' + groupId + ':' + wi.value.identityPublicKey).catch(() => null)
          if (idBlocked) continue
        }
        // Release N reader, same as the personal base above and for the same
        // reasons: read an explicit `indexer` field, DEFAULT TRUE when absent so
        // this release still agrees with peers on old code about every grant
        // they author. From release N+1 grantGroupWriter writes the field, and
        // only once every member of the group runs N+1 (rolloutGate.js).
        // proposals/2026-08-07-non-indexer-writers.md (TODO #159)
        await host.addWriter(b4a.from(val.addWriter, 'hex'), { indexer: val.indexer !== false })
        continue
      }

      // Group-migration marker — verify signature and gate further writes.
      // The marker itself is the one write we allow past a migrated gate;
      // everything after it (put/del/addWriter) becomes a local no-op for
      // this old base.
      if (val.op === 'put' && val.type === 'migration' && val.key === migrationMarkerKey(groupId)) {
        const existing = await view.get(val.key).catch(() => null)
        if (!existing) {
          const groupNode = await view.get(NS.groups + groupId).catch(() => null)
          const expectedOwnerId = groupNode?.value?.ownerId
          const ok = verifyMigrationMarker(val.value, {
            expectedOwnerId,
            expectedOldGroupId: groupId,
          })
          if (ok) {
            // Read first: the owner this device uses decides whether it follows.
            const follow = (await groupInUse(groupId, view))?.ownerId === val.value.ownerId
            await view.put(val.key, val.value)
            migratedGroups.add(groupId)
            if (!follow) { console.warn('[REKEY] not followed:', groupId); continue }
            console.log('[REKEY] marker applied for', groupId, '→', val.value.newGroupId)
            send({ type: 'event', event: 'groupMigrationMarkerSeen', data: {
              oldGroupId:  groupId,
              newGroupId:  val.value.newGroupId,
              newGroupKey: val.value.newGroupKey,
              ownerId:     val.value.ownerId,
            }})
            // Defer so we don't spin up a new Autobase from inside apply().
            const _markerCopy = val.value
            setTimeout(() => adoptGroupMigration(groupId, _markerCopy).catch(e =>
              console.error('[REKEY] adopt error:', e.message)), 0)
          } else {
            console.warn('[REKEY] rejected invalid migration marker for', groupId)
          }
        }
        continue
      }

      // Migration gate: old base is dead, swallow any further ops locally.
      if (migratedGroups.has(groupId)) continue

      // Detect remote writes via node.from.key
      const isRemote = localKey && nodeWriterKey && nodeWriterKey !== localKey
      // Something arrived from another device: this group is demonstrably still
      // talking to someone (#155).
      if (isRemote) stampGroupSync(groupId)

      // Ownership transfer — update group.ownerId. Two paths converge here:
      //   (a) current owner promotes any member (always accepted),
      //   (b) non-owner claims ownership after 30d+ of owner inactivity.
      // Enforcement lives at apply() so a client that bypasses the UI and
      // appends a premature claim is rejected by every peer, not just the
      // promoter's own device.
      if (val.promoteOwner) {
        try {
          const gKey = NS.groups + groupId
          const gNode = await view.get(gKey).catch(() => null)
          if (!gNode?.value) { console.warn('[PROMOTE] no group record'); continue }
          const promoter = val.promotedBy
          const target = val.promoteOwner
          const opTs = val.ts || Date.now()
          const change = { to: target, by: promoter, ts: opTs, inactivityMs: CLAIM_OWNERSHIP_INACTIVITY_MS, logMax: PROMOTION_LOG_MAX }
          const writerInfo = nodeWriterKey
            ? await db.get('writerIdentity:' + groupId + ':' + nodeWriterKey).catch(() => null)
            : null
          const otherWriter = writerInfo?.value?.memberId && writerInfo.value.memberId !== promoter
          const stored = otherWriter ? { error: 'writerIdentity does not match promotedBy' } : changeOwner(gNode.value, { ...change, at: opTs })
          // What this device uses: the promoter wrote it, and a claim counts the
          // days that have really passed.
          const who = await whoMay(groupId, nodeWriterKey, view)
          const g = await rowInUse(groupId, gKey, gNode.value)
          const used = !g ? { error: 'no group record' }
            : !who.may(promoter) ? { error: 'written by someone else' }
            : stored.error && g === gNode.value ? stored
            : changeOwner(g, { ...change, at: Math.min(opTs, Date.now()) })
          if (stored.group) await view.put(gKey, stored.group)
          await setRowInUse(groupId, gKey, stored.group ?? gNode.value, used.group ?? g, used.error && { by: nodeWriterKey, as: promoter === g?.ownerId ? [promoter] : [] })
          if (used.error) {
            console.warn('[PROMOTE] rejected - ' + used.error, { promoter, target })
            if (stored.group) schedulePutBack(groupId)
            continue
          }
          if (who.asked.size) await saveAuthor(groupId, nodeWriterKey, { as: [...who.asked] })
          await db.del('ownerBefore:' + groupId)
          const updated = used.group
          const fromOwnerId = g.ownerId
          const promoterIsOwner = used.byOwner
          const promoterMember = g.members.find(m => m.id === promoter)
          const targetMember = g.members.find(m => m.id === target)
          await mirrorToLocal('group', gKey, updated, groupId)
          // Notify every member about the ownership change (cheap, high-value
          // for transparency — matches the admin-role-change pattern above).
          if (isRemote && fromOwnerId !== target) {
            try {
              const profile = await getProfile().catch(() => null)
              const byName = promoterMember.nickname || promoterMember.name || 'Someone'
              const toName = targetMember.nickname || targetMember.name || 'a member'
              const groupName = updated.name || 'a group'
              let title
              if (profile?.id === target) {
                title = 'You are now the owner of ' + groupName
              } else if (profile?.id === fromOwnerId) {
                title = (promoterIsOwner ? 'Transferred ownership' : (byName + ' claimed ownership'))
                  + ' of ' + groupName
              } else {
                title = toName + ' is now the owner of ' + groupName
              }
              send({ type: 'event', event: 'syncNotify', data: {
                title,
                body: promoterIsOwner
                  ? byName + ' transferred ownership to ' + toName
                  : byName + ' claimed ownership after inactivity',
                tab: 'groups',
              }})
            } catch (e) { console.warn('[PROMOTE] notify error:', e.message) }
          }
          emitSync(groupId, { groupChanged: true })
        } catch (e) {
          console.error('[PROMOTE] apply error:', e.message)
        }
        continue
      }

      // Write to the shared Autobase view
      // PeerLoom Seeder rows (proposals/2026-10-13-peerloom-seeder.md): signed,
      // and only the owner or whoever added the seeder may change one.
      if (val.op === 'put' && val.type === 'pseeder') {
        const existingRow = await view.get(val.key).catch(() => null)
        const gRow = await view.get(NS.groups + groupId).catch(() => null)
        if (plsRecord.acceptRecord({ key: val.key, incoming: val.value, existing: existingRow?.value || null, group: gRow?.value || null })) {
          await view.put(val.key, val.value)
        }
        continue
      }

      if (val.op === 'put') {
        // Last-write-wins: only apply if newer than existing. This part stores the
        // entry, the same on every version.
        const stored = (await view.get(val.key))?.value ?? null
        const before = await rowInUse(groupId, val.key, stored)
        if (val.type === 'group' && nodeWriterKey && !(await authorsOf(groupId)).get(nodeWriterKey)?.says) {
          const says = (val.value.members ?? []).find(m => m.writerKey === nodeWriterKey)?.id
          if (says) await saveAuthor(groupId, nodeWriterKey, { says })
        }
        const who = await whoMay(groupId, nodeWriterKey, view)
        const storedNext = putRow(stored, val)
        console.log('[APPLY]', val.type, val.op, 'incoming:', val.value.updatedAt, 'existing:', stored?.updatedAt, 'win:', !!storedNext)
        if (storedNext) {
          await view.put(val.key, storedNext)
          if (val.type === 'group') await blockRemovedMembers(groupId, storedNext)
        }
        // From here on: what this device uses of it.
        const value = await takePut(groupId, view, val, before, who)
        const asBefore = value === val.value && before === stored
        const next = !value ? null : asBefore ? storedNext : putRow(before, { ...val, value })
        const viewValue = next && storedNext && sameRow(val.key, storedNext, next) ? storedNext : next
        if (!asBefore) {
          await setRowInUse(groupId, val.key, storedNext ?? stored, viewValue ?? before,
            value !== val.value && { by: nodeWriterKey, as: allowedAuthors(val.type, before, val.value, who.group) })
        }
        if (value !== val.value && !sameRow(val.key, storedNext ?? stored, viewValue ?? before)) schedulePutBack(groupId)
        if (value && who.asked.size && (val.type !== 'event' || isLocked(before) || isLocked(value))) {
          await saveAuthor(groupId, nodeWriterKey, { as: [...who.asked] })
        }
        const existing = before ? { value: before } : null
        if (!value) {
          console.warn('[group] change not taken over:', groupId, val.type)
        } else if (viewValue) {
          val = { ...val, value }
          // The owner is back: whom the other one removed is a member again.
          if (val.type === 'group' && value.ownerId === who.ownerBefore && who.takesBack()) {
            const local = (await db.get(val.key))?.value
            if (local) await putGroupRecord(groupId, { ...local, removedMembers: value.removedMembers ?? [] }, 'apply:catchup')
          }
          // Snapshot local DB group record BEFORE mirrorToLocal so the member-join
          // notification diff sees pre-mirror state (prevents false "already known" on new joins)
          let localGroupBeforeMirror = null
          if (isRemote && val.type === 'group') {
            localGroupBeforeMirror = await db.get(NS.groups + groupId).catch(() => null)
          }
          // Fetch prev from local DB BEFORE mirroring so we can diff in notifySyncChange
          // If date changed, the old entry lives under _prevDate key, not the new key
          let localPrev = null
          if (isRemote && val.type === 'event') {
            localPrev = await db.get(val.key).then(n => n?.value ?? null).catch(() => null)
            if (!localPrev && val.value._prevDate) {
              localPrev = await db.get('events:' + val.value._prevDate + ':' + val.value.id).then(n => n?.value ?? null).catch(() => null)
            }
          }
          // Capture previous RSVP state so we only notify on status change
          let localPrevRsvp = null
          if (isRemote && val.type === 'rsvp') {
            localPrevRsvp = await db.get(val.key).then(n => n?.value ?? null).catch(() => null)
          }
          // TODO #141 - a put into this group IS a re-share into it, so lift the
          // group-scoped unshare block before mirroring rather than after. Until
          // this, nothing anywhere deleted that key, and because it is written
          // only inside the `isRemote` guard below, the author of the unshare
          // kept the event while every other member lost it for good.
          if (val.type === 'event') {
            await clearScopedTombstoneOnReshare(groupId, eventIdFromKey(val.key), viewValue?.updatedAt)
          }
          // Always mirror so local DB has latest invitees list — listEvents filters at read time.
          await mirrorToLocal(val.type, val.key, viewValue, groupId)
          // Joiner-side: clear the "waiting for approval" flag if the owner's
          // latest authoritative group record now includes us as an active member.
          if (val.type === 'group' && viewValue.members) {
            const pendingKey = 'pendingApproval:' + groupId
            const pending = await db.get(pendingKey).catch(() => null)
            if (pending?.value) {
              const profile = await getProfile().catch(() => null)
              if (profile?.id && viewValue.members.some(m => m.id === profile.id)) {
                await db.del(pendingKey).catch(() => {})
                send({ type: 'event', event: 'pendingApprovalCleared', data: groupId })
              }
            }
          }
          // Invitee filter: skip notifications for uninvited events (mirrorToLocal already sent sync).
          // Owner of this group bypasses the filter (see TODO #86).
          if (isRemote && val.type === 'event') {
            const profile = await getProfile()
            const localGroup = await db.get(NS.groups + groupId).catch(() => null)
            const ownedSet = (profile?.id && localGroup?.value?.ownerId === profile.id)
              ? new Set([groupId])
              : null
            if (!isInvitedToEvent(val.value, profile?.id, ownedSet)) continue
          }
          // RSVP response — notify the event creator only
          if (isRemote && val.type === 'rsvp') {
            try { await maybeNotifyRsvp(val.value, localPrevRsvp, groupId) }
            catch (e) { console.warn('[RSVP-NOTIFY]', e?.message) }
          }
          // Notify when a new member joins — detected by diffing member lists on group update
          // Guard: if existing is null, this is first-time sync — skip to avoid spurious notifications
          if (isRemote && val.type === 'group' && existing) {
            try {
              const profile = await getProfile()
              // Skip notifications for group updates that predate our join —
              // these are historical replays during initial Autobase catch-up
              const joinedAtEntry = await db.get('joinedAt:' + groupId).catch(() => null)
              const joinedAt = joinedAtEntry?.value?.ts ?? 0
              if (val.value.updatedAt && val.value.updatedAt < joinedAt) {
                // Historical replay — skip but still track members as seen
                if (!notifiedMemberJoins.has(groupId)) notifiedMemberJoins.set(groupId, new Set())
                const notifiedSet = notifiedMemberJoins.get(groupId)
                for (const m of (val.value.members ?? [])) notifiedSet.add(m.id)
              } else {
              // Use local DB snapshot (captured before mirrorToLocal) as authoritative source —
              // Autobase view may have stale/partial member lists during view rebuilds.
              // Falls back to Autobase view, then empty (owner's first joiner case).
              const existingMembers = localGroupBeforeMirror?.value?.members ?? existing?.value?.members ?? []
              const incomingMembers = val.value.members ?? []
              const existingIds = new Set(existingMembers.map(m => m.id))
              // Dedup: seed notified set from local DB members on first encounter per group
              // so members already known before app restart don't trigger duplicate notifications.
              // Fresh-join case: after wipe+rejoin the local record is just {self, Inviter placeholder}
              // and Autobase catch-up will deliver the full owner roster — seeding from the tiny
              // local list would mark every pre-existing member as "new". Detect fresh-join and
              // seed from the incoming authoritative list so we silently absorb the historical roster.
              if (!notifiedMemberJoins.has(groupId)) {
                const localMembers = localGroupBeforeMirror?.value?.members ?? []
                const hasInviterPlaceholder = localMembers.some(m => m.name === 'Inviter' || m.name === '? Inviter')
                const isFreshJoin = localMembers.length <= 2 && hasInviterPlaceholder
                const seedIds = isFreshJoin
                  ? incomingMembers.map(m => m.id)
                  : localMembers.map(m => m.id)
                notifiedMemberJoins.set(groupId, new Set(seedIds))
              }
              const notifiedSet = notifiedMemberJoins.get(groupId)
              const newMembers = incomingMembers.filter(m =>
                m.id !== profile?.id &&
                m.name !== 'Inviter' &&
                !existingIds.has(m.id) &&
                !notifiedSet.has(m.id) &&
                m.id !== val.value.ownerId  // owner was always there, never a "new" joiner
              )
              for (const m of newMembers) {
                notifiedSet.add(m.id)
                const groupName = val.value.name || existing?.value?.name || localGroupBeforeMirror?.value?.name || 'a group'
                send({ type: 'event', event: 'syncNotify', data: {
                  title: (m.nickname || m.name || 'Someone') + ' joined ' + groupName,
                  body: 'Tap to view the group',
                  tab: 'groups'
                }})
                // If rejoining member was in pendingInvites, remove them
                const localGroup = await db.get(NS.groups + groupId).catch(() => null)
                if (localGroup?.value?.pendingInvites?.some(p => p.id === m.id)) {
                  const updatedPending = { ...localGroup.value,
                    pendingInvites: (localGroup.value.pendingInvites ?? []).filter(p => p.id !== m.id) }
                  await putGroupRecord(groupId, updatedPending, 'clear-pendingInvite').catch(() => {})
                  emitSync(groupId, { groupChanged: true })
                }
              }
              } // end else (non-historical)
            } catch(e) { console.error('[MEMBER_JOIN_NOTIF] error:', e.message) }
          }
          // Admin role change - notify only the affected member (self-check)
          if (isRemote && val.type === 'group' && existing) {
            try {
              const profile = await getProfile()
              const existingAdmins = new Set(existing?.value?.admins ?? [])
              const incomingAdmins = new Set(viewValue?.admins ?? [])
              const groupName = viewValue?.name || existing?.value?.name || 'a group'
              if (!existingAdmins.has(profile?.id) && incomingAdmins.has(profile?.id)) {
                send({ type: 'event', event: 'syncNotify', data: {
                  title: 'You’re now an admin of ' + groupName,
                  body: 'You can remove members and manage reinvites',
                  tab: 'groups'
                }})
              } else if (existingAdmins.has(profile?.id) && !incomingAdmins.has(profile?.id)) {
                send({ type: 'event', event: 'syncNotify', data: {
                  title: 'Admin access removed in ' + groupName,
                  body: 'You’ve been returned to regular member status',
                  tab: 'groups'
                }})
              }
            } catch(e) { console.error('[ADMIN_NOTIF] error:', e.message) }
          }
          // Self-removal auto-leave (TODO #74). If the owner kicks me while my app
          // is already connected to the swarm, no fresh writer-announce fires, so the
          // protomux `{ blocked: true }` path (bare.js:3227) never triggers. We'd
          // otherwise linger in the group with ourselves absent from members[] and
          // no notification. Detect that state here in the group-put path.
          if (isRemote && val.type === 'group') {
            try {
              const profile = await getProfile()
              const selfId = profile?.id
              const isOwner = selfId && viewValue.ownerId === selfId
              const inRemoved = selfId && (viewValue.removedMembers ?? []).some(m => (m.id ?? m) === selfId)
              // Skip historical replay during initial Autobase catch-up — we may have
              // been removed AND reinstated before coming online; the final view state
              // (post-replay) is what matters, and a later reinstate op clears us.
              const joinedAtEntry = await db.get('joinedAt:' + groupId).catch(() => null)
              const joinedAt = joinedAtEntry?.value?.ts ?? 0
              const isHistorical = val.value.updatedAt && val.value.updatedAt < joinedAt
              if (inRemoved && !isOwner && !isHistorical && !await ownerJustChanged(groupId, viewValue.ownerId)) {
                // Defer so any immediately-following reinstate op in the same apply
                // batch can first clear removedMembers. Re-check before acting.
                setTimeout(async () => {
                  const recheck = await db.get(NS.groups + groupId).catch(() => null)
                  if (!recheck?.value) return
                  const stillRemoved = (recheck.value.removedMembers ?? []).some(m => (m.id ?? m) === selfId)
                  if (!stillRemoved) return
                  const allMembers = [...(recheck.value.members ?? []), ...(recheck.value.removedMembers ?? [])]
                  const ownerName = allMembers.find(m => m.id === recheck.value.ownerId)?.name || 'The owner'
                  const kickedGroupName = recheck.value.name || 'a group'
                  send({ type: 'event', event: 'syncNotify', data: {
                    title: ownerName + ' removed you from ' + kickedGroupName,
                    body: 'You no longer have access to this group',
                    tab: 'groups'
                  }})
                  await db.put('blockedFromGroup:' + groupId, { ts: Date.now() }).catch(() => {})
                  await deleteGroup(groupId).catch(() => {})
                  await leaveGroup(groupId).catch(() => {})
                  // `groupDeleted` actually filters the group out of the UI list
                  // via onGroupDeleted in App.jsx. `inviteBlocked` only shows a
                  // toast. Mirror the memberLeft protomux self-kick path
                  // (bare.js:3232) which uses groupDeleted for the same reason.
                  send({ type: 'event', event: 'groupDeleted', data: groupId })
                }, 100)
              }
            } catch(e) { console.error('[SELF_REMOVAL] error:', e.message) }
          }
          if (isRemote && val.type === 'event') {
            // Shadow (busy-time) events carry no invitation/commitment — silent
            if (val.value.isShadow) continue
            // Multi-device: suppress notifications for ops authored by any
            // sibling device of MY identity (TODO #11 Phase 4). Without this,
            // creating an event on one paired device fires a notification on
            // every other paired device.
            if (await isSelfAuthoredOp(groupId, nodeWriterKey)) continue
            // Skip notification if user locally deleted this event
            const notifTombstone = await db.get(NS.deleted + val.value.id).catch(() => null)
            if (notifTombstone) continue
            // Skip notification for past events (prevents overnight flood from background sync replay).
            // Compare against LOCAL date, not UTC, since event.date is a local YYYY-MM-DD string.
            const eventDate = val.value.date
            const localToday = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0') })()
            if (eventDate && eventDate < localToday) continue
            // Skip notifications for events that predate our join (initial sync flood)
            const joinNode = await db.get('joinedAt:' + groupId).catch(() => null)
            const joinedAt = joinNode?.value?.ts ?? 0
            if (joinedAt && val.value.updatedAt && val.value.updatedAt < joinedAt) continue
            // Skip notification if only color changed
            const onlyColorChanged = localPrev &&
              val.value.color !== localPrev.color &&
              val.value.title === localPrev.title &&
              val.value.date === localPrev.date &&
              val.value.start === localPrev.start &&
              val.value.end === localPrev.end &&
              val.value.desc === localPrev.desc &&
              JSON.stringify(val.value.groups) === JSON.stringify(localPrev.groups)
            if (!onlyColorChanged) {
              const rid = val.value.recurrenceId
              if (rid) {
                // Deduplicate across apply() calls: only fire once per series per op within a 5s window
                const deupKey = rid + ':put'
                if (!recentSeriesNotifs.has(deupKey)) {
                  recentSeriesNotifs.set(deupKey, setTimeout(() => recentSeriesNotifs.delete(deupKey), 5000))
                  notifySyncChange({ op: 'put', value: val.value, prev: localPrev, groupId, isSeries: true })
                }
              } else if (!recentPutNotifs.has(val.value.id || eventIdFromKey(val.key))) {
                // Deduplicate across groups (TODO #126). An event shared into N
                // groups is appended to N Autobases, whose apply() loops run
                // concurrently and independently. Each reads localPrev before any
                // of them has mirrored the event, so all N see prev === null and
                // fire an identical "X added <title>": one logical change, N
                // notifications at the same instant. notifySyncChange's noChange
                // guard can't catch it: it only fires once a mirror has landed,
                // which is why serialised appends collapse to one and concurrent
                // ones do not. Same shape and TTL as the delete side above.
                // Fall back to the key's id segment so a value missing `id` can
                // never key the guard as `undefined` and swallow an unrelated event.
                const putId = val.value.id || eventIdFromKey(val.key)
                if (putId) recentPutNotifs.set(putId, setTimeout(() => recentPutNotifs.delete(putId), 5000))
                notifySyncChange({ op: 'put', value: val.value, prev: localPrev, groupId })
              }
            }
          }
        } else {
          // Timestamp lost — mirror the winning (existing) value to local DB.
          // BUT for groups, always merge members from the losing incoming record
          // so a joiner's broadcastSelf is never silently dropped by a timestamp race.
          val = { ...val, value }
          if (val.type === 'group' && val.value?.members?.length > 0) {
            const winningValue = existing.value
            const existingMembers = winningValue.members ?? []
            const incomingMembers = val.value.members ?? []
            // Read local DB to preserve nicknames that may not be in the Autobase view yet
            const localGroup = await db.get(val.key).catch(() => null)
            const localMembersMap = new Map()
            for (const m of (localGroup?.value?.members ?? [])) localMembersMap.set(m.id, m)
            const mergedMap = new Map()
            // Seed from winning VIEW value, overlaying local DB nickname if VIEW lacks it
            for (const m of existingMembers) {
              const localM = localMembersMap.get(m.id)
              mergedMap.set(m.id, { ...m, nickname: m.nickname || localM?.nickname || '' })
            }
            // Merge incoming (losing) members, also consulting local DB for nickname.
            // Since this is the LOSING record, prefer the winning member's properties
            // (especially avatar) and only fill in gaps from the incoming member.
            for (const m of incomingMembers) {
              const prev = mergedMap.get(m.id)
              const localM = localMembersMap.get(m.id)
              if (!prev) {
                // Brand new member not in winning record — take incoming entirely
                mergedMap.set(m.id, { ...m, nickname: m.nickname || localM?.nickname || '' })
              } else if (prev.name === 'Inviter' && m.name !== 'Inviter') {
                // Replace Inviter placeholder with real data, but keep winning avatar if it exists
                mergedMap.set(m.id, { ...m, avatar: prev.avatar || m.avatar, nickname: m.nickname || localM?.nickname || prev.nickname || '' })
              } else {
                // Existing member already in winning record — preserve winning properties,
                // only backfill nickname from incoming/local if missing
                mergedMap.set(m.id, { ...prev, nickname: prev.nickname || m.nickname || localM?.nickname || '' })
              }
            }

            // Dedup reinstalls: local DB has the full member list (including stale entry)
            const localMembers = localGroup?.value?.members ?? []
            const allIncoming = [...new Map([...incomingMembers, ...existingMembers].map(m => [m.id, m])).values()]
            const dedupRemoved = deduplicateReinstalls(mergedMap, localMembers, allIncoming)
            // Combine removedMembers from all sources so removals propagate
            const removedMap = new Map()
            for (const m of (localGroup?.value?.removedMembers ?? [])) removedMap.set(m.id ?? m, m)
            for (const m of (winningValue.removedMembers ?? []))      removedMap.set(m.id ?? m, m)
            for (const m of (val.value.removedMembers ?? []))         removedMap.set(m.id ?? m, m)
            for (const m of dedupRemoved)                             removedMap.set(m.id, m)
            // Exclude reinstated members (reinvited or purged via Autobase op).
            // Compare timestamps so a later re-kick supersedes the earlier reinstate;
            // otherwise a second kick is silently filtered out (sticky reinstated key).
            const groupUpdatedAt = Math.max(winningValue.updatedAt ?? 0, val.value.updatedAt ?? 0)
            for (const id of [...removedMap.keys()]) {
              const reinstated = await db.get('reinstated:' + groupId + ':' + id).catch(() => null)
              if (reinstated && (reinstated.value?.ts ?? 0) > groupUpdatedAt) {
                removedMap.delete(id)
              }
            }
            for (const id of removedMap.keys()) mergedMap.delete(id)

            // Preserve metadata: winning record (view) → local DB → losing record
            // The winning record may lack metadata (e.g. joiner's broadcastSelf on
            // rejoin). Fall back to local DB then the losing record which may carry
            // the owner's full group metadata.
            const lv = localGroup?.value
            const { members: splitMembers } = await splitMembersInline([...mergedMap.values()])
            const merged = {
              ...winningValue,
              color:   winningValue.color   || lv?.color   || val.value.color,
              name:    winningValue.name    || lv?.name    || val.value.name,
              emoji:   winningValue.emoji   || lv?.emoji   || val.value.emoji,
              icon:    winningValue.icon    ?? lv?.icon    ?? val.value.icon,
              // Local-only block-encryption key. NEITHER side of this merge can
              // carry it — appendGroupWithAvatarSplit strips it before the view
              // append, so winningValue (a view record) and the incoming op are
              // both keyless. Without this line the first join-triggered merge
              // silently wipes the owner's key: later invites lose `&enc=`, the
              // base reopens unencrypted on the wrong swarm topic, and the group
              // stops syncing. Same preserve rule as mirrorToLocal's group branch.
              encryptionKey: lv?.encryptionKey || winningValue.encryptionKey || val.value.encryptionKey,
              removedMembers: [...removedMap.values()],
              members: splitMembers,
            }
            await putGroupRecord(groupId, merged, 'apply:group-LWW-merge')
            emitSync(groupId, { groupChanged: true })
          } else {
            await mirrorToLocal(val.type, val.key, existing.value, groupId)
          }
        }
      } else if (val.op === 'del') {
        const before = await rowInUse(groupId, val.key, (await view.get(val.key))?.value)
        const who = await whoMay(groupId, nodeWriterKey, view)
        await view.del(val.key)
        const allowed = await mayDelete(groupId, val, before, who)
        await setRowInUse(groupId, val.key, null, allowed ? null : before,
          !allowed && { by: nodeWriterKey, as: allowedAuthors(val.type, before) })
        if (!allowed) {
          console.warn('[group] delete not taken over:', groupId, val.type)
          schedulePutBack(groupId)
        } else {
          if (who.asked.size && (val.type !== 'event' || isLocked(before))) {
            await saveAuthor(groupId, nodeWriterKey, { as: [...who.asked] })
          }
          // A group-scoped del (TODO #122) means "unshared from THIS group", not
          // "deleted". Drop this group from the event's groups[] instead of
          // removing the row, so a copy that also lives in another group survives.
          // Only when the last group is gone is the local row actually removed.
          const isGroupScopedDel = isGroupScopedDelete(val)
          if (isGroupScopedDel && isRemote) {
            await unshareEventFromGroup(val.key, groupId)
          } else if (isRemote || val.type !== 'event') {
            // Skip local delete for the writer's own event del ops —
            // owner may still hold the event locally (e.g. unshared from a group).
            // For "Delete for Everyone", db.deleteEvent already ran before sync.deleteEvent.
            await deleteFromLocal(val.type, val.key)
          }
          // A group-scoped del is an UNSHARE, not a deletion: the event usually
          // still exists locally with one group fewer, and on the AUTHORING
          // device it was never touched at all (the isRemote guard above skips
          // both branches). Emitting `removedIds` there tells the UI to drop an
          // event that is still in the DB, so it vanishes from the calendar and
          // comes back on the next restart — the reported symptom. Emit the
          // surviving record instead, and fall back to removedIds only when the
          // row really is gone (a true delete, or an unshare that left the event
          // with no groups at all).
          let _delDelta = null
          if (val.type === 'event') {
            const _survivor = isGroupScopedDel
              ? (await db.get(val.key).catch(() => null))?.value
              : null
            _delDelta = _survivor
              ? { changedEvents: [_survivor] }
              : { removedIds: [eventIdFromKey(val.key)] }
          }
          emitSync(groupId, _delDelta ?? { rsvpsChanged: true })
          if (isRemote && val.type === 'event') {
            const eventId = eventIdFromKey(val.key)
            // Cancel any scheduled notification for this deleted event
            send({ type: 'event', event: 'cancelNotification', data: eventId })
            // Shadow (busy-time) deletes are silent — mirror the put side
            const isShadowKey = val.key.includes(':shadow:')
            // Multi-device: suppress notifications for ops authored by any
            // sibling device of MY identity (TODO #11 Phase 4).
            const selfAuthoredDel = await isSelfAuthoredOp(groupId, nodeWriterKey)
            const delTombstone = await db.get(NS.deleted + eventId).catch(() => null)
            // An unshare is not a deletion — telling members "X deleted an event"
            // when it merely moved to another group is misleading (TODO #122).
            if (!delTombstone && !isShadowKey && !selfAuthoredDel && !isGroupScopedDel && !recentDeleteNotifs.has(eventId)) {
              recentDeleteNotifs.set(eventId, setTimeout(() => recentDeleteNotifs.delete(eventId), 5000))
              const delRid = val.recurrenceId || val.value?.recurrenceId || null
              if (delRid) {
                const dedupKey = delRid + ':del'
                if (!recentSeriesNotifs.has(dedupKey)) {
                  recentSeriesNotifs.set(dedupKey, setTimeout(() => recentSeriesNotifs.delete(dedupKey), 5000))
                  notifySyncChange({ op: 'del', key: val.key, updatedByName: val.updatedByName, updatedById: val.updatedById, groupId, isSeries: true, eventTitle: val.eventTitle })
                }
              } else {
                notifySyncChange({ op: 'del', key: val.key, updatedByName: val.updatedByName, updatedById: val.updatedById, groupId, eventTitle: val.eventTitle })
              }
            }
            // Write tombstone AFTER notification check so re-linearization (foregroundSync, bgSync) won't re-fire.
            // Applies to shadows too — without it, a peer receiving the shadow delete op on initial
            // sync replay has no guard against a later re-put resurrecting the shadow.
            // Group-scoped unshares tombstone per-group: the global key would also
            // block the copy this event still has in whatever group it moved TO,
            // which is exactly the data loss TODO #122 fixes.
            await db.put(
              isGroupScopedDel ? groupDeletedKey(groupId, eventId) : NS.deleted + eventId,
              {
                ts: Date.now(),
                // Authored unshare time, so a later re-share can be ordered against
                // it without comparing two devices' clocks (TODO #141). Absent when
                // the del came from a build predating it.
                ...(isGroupScopedDel && typeof val.ts === 'number' ? { delAt: val.ts } : {}),
                ...(isGroupScopedDel ? { groupId } : {}),
              },
            ).catch(() => {})
          }
        }
      } else if (val.op === 'reinviteMember') {
        const gKey = NS.groups + val.groupId
        const gNode = await view.get(gKey)
        if (gNode?.value) {
          const memberRecord = (gNode.value.removedMembers ?? []).find(m => (m.id ?? m) === val.memberId)
          const reinvite = (g) => {
            const removed = (g.removedMembers ?? []).find(m => (m.id ?? m) === val.memberId)
            return {
              ...g,
              removedMembers: (g.removedMembers ?? []).filter(m => (m.id ?? m) !== val.memberId),
              pendingInvites: [...(g.pendingInvites ?? []).filter(p => (p.id ?? p) !== val.memberId),
                ...(removed ? [removed] : [])],
            }
          }
          await manageMembers(groupId, view, val, nodeWriterKey, gNode.value, reinvite, 'apply:reinviteMember', val.ts)
          // Clear blockedWriter and knownWriter keys for this member so they can rejoin
          for await (const { key, value } of db.createReadStream({ gt: 'blockedWriter:' + val.groupId + ':', lt: 'blockedWriter:' + val.groupId + ':ÿ' })) {
            if (value?.memberId === val.memberId) {
              await db.del(key).catch(() => {})
              // Also clear the corresponding knownWriter key so addWriter fires on rejoin
              const writerHex = key.split(':').pop()
              await db.del('knownWriter:' + val.groupId + ':' + writerHex).catch(() => {})
            }
          }
          // Phase 5: clear the identity-level block so paired siblings of the
          // reinvited member regain admission too.
          const idHex = memberRecord?.identityPublicKey
          if (idHex) {
            await db.del('blockedIdentity:' + val.groupId + ':' + idHex).catch(() => {})
          }
        }
        emitSync(val.groupId, { groupChanged: true })
      } else if (val.op === 'purgeMember') {
        const gKey = NS.groups + val.groupId
        const gNode = await view.get(gKey)
        if (gNode?.value) {
          const purgedRemoved = (gNode.value.removedMembers ?? []).find(m => (m.id ?? m) === val.memberId)
          const purge = (g) => ({
            ...g,
            members: (g.members ?? []).filter(m => m.id !== val.memberId),
            removedMembers: (g.removedMembers ?? []).filter(m => (m.id ?? m) !== val.memberId),
          })
          // Here it only takes someone off the list of removed members.
          const purgeUsed = (g) => (g.removedMembers ?? []).some(m => (m.id ?? m) === val.memberId) ? purge(g) : g
          if (await manageMembers(groupId, view, val, nodeWriterKey, gNode.value, purge, 'apply:purgeMember', val.purgedAt, purgeUsed)) {
            await db.del(NS.members + val.groupId + ':' + val.memberId).catch(() => {})
          }
          // Phase 5: forget the identity block + per-writer blocks tied to it.
          // Purge means the kick is being undone — let every device of this
          // identity rejoin cleanly via the normal admission path.
          const idHex = purgedRemoved?.identityPublicKey
          if (idHex) {
            await db.del('blockedIdentity:' + val.groupId + ':' + idHex).catch(() => {})
            for await (const { value: wiVal, key: wiKey } of db.createReadStream({
              gt: 'writerIdentity:' + val.groupId + ':',
              lt: 'writerIdentity:' + val.groupId + ':\xff',
            })) {
              if (wiVal?.identityPublicKey !== idHex) continue
              const wk = wiKey.slice(('writerIdentity:' + val.groupId + ':').length)
              await db.del('blockedWriter:' + val.groupId + ':' + wk).catch(() => {})
            }
          }
        }
        emitSync(val.groupId, { groupChanged: true })
      } else if (val.op === 'deleteGroup') {
        // Fix (TODO #117 d): a group deletion is an OWNER-ONLY, destructive
        // action. Authenticate it by the Autobase-attested author
        // (node.from.key) — NOT the forgeable plaintext `groupDeleted` broadcast.
        // Same owner resolution the activity heartbeat below uses: fast path =
        // ownerMember.writerKey; identity path resolves a paired owner device via
        // writerIdentity:{group}:{writerKey} → ownerMember.identityPublicKey. A
        // non-owner writer's deleteGroup op is rejected. On success we mark an
        // authoritative `deleted` tombstone (LWW by ts) so the plaintext handler
        // + other peers can corroborate, then purge locally. We deliberately do
        // NOT leaveGroup() here — that calls base.close() on the very base being
        // applied; the owner keeps its base open to replicate this op, and remote
        // peers close their base from the (safe, out-of-apply) plaintext handler.
        const gid = val.groupId
        const gKey = NS.groups + gid
        const gNode = await view.get(gKey).catch(() => null)
        const g = gNode?.value
        if (g && g.ownerId && nodeWriterKey) {
          const ownerMember = (g.members ?? []).find(m => m.id === g.ownerId)
          let isOwner = !!(ownerMember?.writerKey && ownerMember.writerKey === nodeWriterKey)
          if (!isOwner && ownerMember?.identityPublicKey) {
            const wi = await db.get('writerIdentity:' + gid + ':' + nodeWriterKey).catch(() => null)
            if (wi?.value?.identityPublicKey === ownerMember.identityPublicKey) isOwner = true
          }
          // The owner as this device knows it can differ from the stored record.
          const before = gid === groupId ? await rowInUse(groupId, gKey, g) : null
          const who = await whoMay(groupId, nodeWriterKey, view)
          const allowed = !!before && who.may(before.ownerId) && (isOwner || before !== g)
          const ts = val.ts || Date.now()
          const deleted = (group) => !group.deleted || ts > (group.deletedAt || 0)
            ? { ...group, deleted: true, deletedAt: ts, updatedAt: ts } : group
          const next = isOwner ? deleted(g) : g
          if (next !== g) await view.put(gKey, next)
          if (before) {
            await setRowInUse(groupId, gKey, next, !allowed ? before : before === g ? next : deleted(before),
              !allowed && { by: nodeWriterKey, as: [before.ownerId] })
          }
          if (!allowed) {
            console.warn('[deleteGroup] rejected — not owner-authored for', gid)
            if (isOwner) schedulePutBack(groupId)
          } else {
            await deleteGroup(gid).catch(() => {})
            send({ type: 'event', event: 'groupDeleted', data: gid })
            emitSync(null, { fullReload: true })
          }
        }
      }

      // Owner-activity heartbeat: if this op was authored by any device
      // belonging to the current owner's identity, refresh the group's
      // lastOwnerActivityTs. The value is consulted by the non-owner claim
      // path; "activity" is deliberately Autobase-writes only (no protomux
      // or connection heartbeats), so a truly absent owner's clock decays.
      // Skip for promoteOwner ops (we already set lastOwnerActivityTs above)
      // and for addWriter/migration ops (already continued above before here).
      //
      // Multi-device (TODO #11): an owner may have several writerKeys, one
      // per paired device. Fast path matches ownerMember.writerKey (the first
      // device's key, stamped at createGroup). Identity path resolves the
      // node's writerKey via writerIdentity:{groupId}:{writerKey} — populated
      // by every verified writer-announce (bare.js:~4113) — and matches any
      // writer whose identity equals ownerMember.identityPublicKey.
      try {
        if (nodeWriterKey) {
          const gKey = NS.groups + groupId
          const gNode = await view.get(gKey).catch(() => null)
          const g = gNode?.value
          if (g && g.ownerId) {
            const ownerMember = (g.members ?? []).find(m => m.id === g.ownerId)
            let isOwnerActivity = !!(ownerMember?.writerKey && ownerMember.writerKey === nodeWriterKey)
            if (!isOwnerActivity && ownerMember?.identityPublicKey) {
              const wi = await db.get('writerIdentity:' + groupId + ':' + nodeWriterKey).catch(() => null)
              if (wi?.value?.identityPublicKey === ownerMember.identityPublicKey) {
                isOwnerActivity = true
              }
            }
            if (isOwnerActivity) {
              const now = Date.now()
              // Coarse throttle — no need to re-write on every op in a burst.
              if (now - (g.lastOwnerActivityTs ?? 0) > 60 * 1000) {
                const bumped = { ...g, lastOwnerActivityTs: now }
                const before = await rowInUse(groupId, gKey, g)
                const { may } = await whoMay(groupId, nodeWriterKey, view)
                await view.put(gKey, bumped)
                const use = before === g ? bumped
                  : before && may(before.ownerId) ? { ...before, lastOwnerActivityTs: now } : before
                await setRowInUse(groupId, gKey, bumped, use)
                if (!use) continue
                // Mirror so non-owner peers see fresh value when computing
                // the claim gate. Doesn't touch updatedAt, so the mirror's
                // sameExceptUpdatedAt check still writes (lastOwnerActivityTs
                // differs) but nothing about the visible group state
                // changed — emitSync below is informational.
                await mirrorToLocal('group', gKey, use, groupId)
              }
            }
          }
        }
      } catch (e) { /* best-effort */ }
    }
  }
}

async function maybeNotifyRsvp (rsvp, prevRsvp, groupId) {
  if (!rsvp || !rsvp.eventId || !rsvp.memberId) return
  if (rsvp.status !== 'going' && rsvp.status !== 'declined') return
  if (prevRsvp && prevRsvp.status === rsvp.status) return
  const dedup = rsvp.eventId + ':' + rsvp.memberId + ':' + (rsvp.updatedAt ?? 0)
  if (notifiedRsvps.has(dedup)) return
  notifiedRsvps.add(dedup)
  // Find the event (RSVP record doesn't carry the date)
  let event = null
  for await (const { key, value } of db.createReadStream({ gt: 'events:', lt: 'events:\xff' })) {
    if (key.endsWith(':' + rsvp.eventId)) { event = value; break }
  }
  if (!event) return
  // Only the creator gets notified
  const profile = await getProfile().catch(() => null)
  if (!profile?.id || event.creatorId !== profile.id) return
  // Skip replays that predate our join (initial sync flood on rejoin)
  const joinedAtEntry = groupId ? await db.get('joinedAt:' + groupId).catch(() => null) : null
  const joinedAt = joinedAtEntry?.value?.ts ?? 0
  if (rsvp.updatedAt && joinedAt && rsvp.updatedAt < joinedAt) return
  // Resolve member name via group.members[] (nickname-aware, same as notifySyncChange)
  let name = 'Someone'
  if (groupId) {
    const gNode = await db.get(NS.groups + groupId).catch(() => null)
    const m = (gNode?.value?.members ?? []).find(x => x.id === rsvp.memberId)
    if (m && m.name !== 'Inviter') name = m.nickname || m.name || name
  }
  // Coalesce into a per-event burst. One entry per memberId — if the same
  // member flips status inside the window, overwrite so only the final state
  // counts (a single user can't appear as "2 responses").
  const entry = rsvpCoalesce.get(rsvp.eventId) ?? { timeout: null, entries: new Map(), title: event.title || 'your event' }
  entry.entries.set(rsvp.memberId, { name, status: rsvp.status })
  entry.title = event.title || entry.title
  if (entry.timeout) clearTimeout(entry.timeout)
  entry.timeout = setTimeout(() => flushRsvpCoalesce(rsvp.eventId), 5000)
  rsvpCoalesce.set(rsvp.eventId, entry)
}

function flushRsvpCoalesce (eventId) {
  const entry = rsvpCoalesce.get(eventId)
  rsvpCoalesce.delete(eventId)
  if (!entry || entry.entries.size === 0) return
  const responders = [...entry.entries.values()]
  let title, body
  const quoted = '“' + entry.title + '”'
  if (responders.length === 1) {
    const { name, status } = responders[0]
    title = status === 'going' ? name + ' is going to ' + quoted : name + ' declined ' + quoted
    body = ''
  } else {
    const going = responders.filter(e => e.status === 'going').length
    const declined = responders.filter(e => e.status === 'declined').length
    title = responders.length + ' responses to ' + quoted
    const parts = []
    if (going) parts.push(going + ' going')
    if (declined) parts.push(declined + ' declined')
    body = parts.join(' · ')
  }
  send({ type: 'event', event: 'syncNotify', data: { title, body, tab: 'calendar' } })
}

async function notifySyncChange ({ op, value, key, prev, updatedByName, updatedById, groupId, isSeries = false, eventTitle = '' }) {
  try {
    let title = 'Calendar updated'
    let body  = ''
    // Resolve sender name: prefer the nickname this receiver knows them by in the shared group.
    // Look up in the group's members[] array (kept current by mirrorToLocal) rather than the
    // members: namespace, which may still hold the 'Inviter' placeholder from join time.
    const _senderId = value?.updatedById || updatedById || null
    let who = updatedByName || value?.updatedByName || 'Someone'
    if (_senderId && groupId) {
      const _groupNode = await db.get(NS.groups + groupId).catch(() => null)
      const _member = (_groupNode?.value?.members ?? []).find(m => m.id === _senderId)
      if (_member && _member.name !== 'Inviter') {
        who = _member.nickname || _member.name || who
      }
    }

    if (op === 'del') {
      const parts = (key ?? '').split(':')
      const date  = parts[1] ?? ''
      title = who + ' removed ' + (eventTitle || 'an event')
      body  = date ? 'On ' + formatDate(date) : ''

    } else if (op === 'put' && value) {
      const what = value.title || 'An event'

      if (!prev) {
        // Brand new event
        title = who + ' added ' + what
        body  = value.date ? 'On ' + formatDate(value.date) : ''

      } else {
        // Diff fields in priority order
        const titleChanged = prev.title && prev.title !== value.title
        const dateChanged  = prev.date !== value.date || prev.start !== value.start || prev.end !== value.end || prev.allDay !== value.allDay
        const notesAdded   = !prev.desc && value.desc
        const notesEdited  = prev.desc && value.desc && prev.desc !== value.desc
        const newGroups    = (value.groups ?? []).filter(gid => !(prev.groups ?? []).includes(gid))

        if (titleChanged) {
          title = who + ' renamed “' + prev.title + '”'
          body  = 'Now called “' + value.title + '”'

        } else if (newGroups.length > 0) {
          const names = []
          for (const gid of newGroups) {
            const g = await db.get('groups:' + gid).catch(() => null)
            if (g?.value?.name) names.push(g.value.name)
          }
          title = who + ' shared ' + what
          body  = names.length > 0 ? 'With ' + names.join(', ') : 'With a new group'

        } else if (dateChanged) {
          title = who + ' rescheduled ' + what
          body  = value.date ? 'Now on ' + formatDate(value.date) + (value.allDay ? '' : ' at ' + formatTime(value.start)) : ''

        } else if (notesAdded) {
          title = 'Notes added to ' + what
          body  = value.desc

        } else if (notesEdited) {
          title = 'Notes for ' + what + ' updated by ' + who
          body  = value.desc

        } else if (!prev.location && value.location) {
          title = who + ' set location for ' + what
          body  = value.location

        } else if (prev.location && value.location && prev.location !== value.location) {
          title = who + ' updated location for ' + what
          body  = value.location

        } else if (prev.editPermission !== value.editPermission) {
          // Permission-only change — no notification needed
          return

        } else {
          // No meaningful fields changed (e.g. reminder-only edit) — skip notification
          const noChange =
            prev.title === value.title &&
            prev.date === value.date &&
            prev.start === value.start &&
            prev.end === value.end &&
            prev.allDay === value.allDay &&
            prev.desc === value.desc &&
            prev.location === value.location &&
            prev.color === value.color &&
            JSON.stringify(prev.groups) === JSON.stringify(value.groups)
          if (noChange) return
          title = who + ' updated ' + what
          body  = value.date ? formatDate(value.date) : ''
        }
      }
    }

    if (isSeries && body) body = body + ' · Recurring series'
    else if (isSeries) body = 'Recurring series'
    send({ type: 'event', event: 'syncNotify', data: { title, body, tab: 'calendar' } })
  } catch (e) {
    console.error('notifySyncChange error:', e.message)
    send({ type: 'event', event: 'syncNotify', data: { title: 'Calendar updated', body: '', tab: 'calendar' } })
  }
}
function formatTime (t) {
  if (!t) return ''
  const [hStr, mStr] = t.split(':')
  const h = parseInt(hStr, 10)
  const ampm = h >= 12 ? 'pm' : 'am'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return h12 + ':' + mStr + ampm
}

function formatDate (dateStr) {
  try {
    const [y, m, d] = dateStr.split('-').map(Number)
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
    return months[m - 1] + ' ' + d
  } catch (e) { return dateStr }
}

// Detect reinstall/wipe: a newly-added member with the same name as an existing
// member likely represents the same person with a fresh keypair.  Replace the stale
// entry so the member doesn't appear twice.  Carry over nickname from the old entry.
// Returns array of removed member objects (for adding to removedMembers).
function deduplicateReinstalls (mergedMap, existingMembers, incomingMembers) {
  const removed = []
  const existingIds = new Set(existingMembers.map(m => m.id))
  const incomingIds = new Set(incomingMembers.map(m => m.id))
  // Only look at members that are brand-new (from incoming, not already in existing)
  for (const [id, m] of mergedMap) {
    if (!incomingIds.has(id) || existingIds.has(id)) continue
    if (!m.name || m.name === 'Inviter') continue
    for (const [oldId, oldM] of mergedMap) {
      if (oldId === id) continue
      if (oldM.name === m.name && existingIds.has(oldId)) {
        // Two distinct people with different identity keys can share a display name.
        if (oldM.identityPublicKey && m.identityPublicKey && oldM.identityPublicKey !== m.identityPublicKey) continue
        // Same name, different ID - carry over nickname, remove stale entry
        if (oldM.nickname) {
          mergedMap.set(id, { ...mergedMap.get(id), nickname: oldM.nickname })
        }
        removed.push(oldM)
        mergedMap.delete(oldId)
        break
      }
    }
  }
  return removed
}

// Two mirrored records are "the same" if they differ only in `updatedAt`.
// Hypercore is append-only, so rewriting an unchanged record wastes a block
// (and the trailing sync emit triggers a pointless UI refetch). JSON compare
// is safe because both sides are built from the same merge code paths — key
// order is stable.
function sameExceptUpdatedAt (a, b) {
  if (a === b) return true
  if (!a || !b) return false
  const { updatedAt: _a, ...ac } = a
  const { updatedAt: _b, ...bc } = b
  return JSON.stringify(ac) === JSON.stringify(bc)
}

// A linked device that missed a deletion published the event again (TODO #233).
// Let consolidation send the deletion once more. Once per event and base, since
// apply() can run over the same put many times.
async function resendPersonalDelete (event) {
  const tomb = (await db.get(NS.deleted + event.id).catch(() => null))?.value
  if (!tomb?.date || (event.updatedAt ?? 0) > (tomb.ts ?? 0)) return
  if (await db.get('cons:redel:' + event.id).catch(() => null)) return
  await db.put('cons:redel:' + event.id, { ts: Date.now() })
  await db.del('cons:del:' + event.id)
}

async function mirrorToLocal (type, key, value, groupId) {
  try {
    // User removed this group — don't resurrect any of its records from sync.
    if (groupId && (leftGroups.has(groupId) || await isForgottenGroup(groupId))) return
    if (type === 'avatar') {
      const existing = await db.get(key).catch(() => null)
      if (!existing) await db.put(key, value)
      return
    }
    if (type === 'rsvp') {
      // LWW mirror — only overwrite local if incoming is newer
      const existing = await db.get(key).catch(() => null)
      if (!existing || !existing.value?.updatedAt || (value.updatedAt ?? 0) >= existing.value.updatedAt) {
        // The `>=` is deliberate, so equal timestamps still converge - but it
        // also means an UNCHANGED record passes the gate. Autobase re-runs
        // apply() over the tail on every fork/reorg, so without this guard the
        // same put and the same rsvpsChanged event fire again for every node in
        // that tail, every time, and the cost grows with the un-indexed tail.
        // Same check the event and group branches already make.
        if (existing?.value && sameExceptUpdatedAt(existing.value, value)) return
        await db.put(key, value)
        emitSync(groupId, { rsvpsChanged: true })
        scheduleReminderRefresh()
      }
      return
    }
    if (type === 'seeder') {
      // Group-shared blind-seeder record (proposal 2026-07-17). key = 'seeder:{pubkey}'.
      // Mirror to a group-scoped local key so listBlindPeers unions it with local
      // follows → the seeder shows in EVERY member's Blind Peer list. Validate +
      // LWW; skip malformed rows (the raw view row is harmless, listBlindPeers only
      // reads these mirrored rows).
      const pk = parseSeederRecordKey(key)
      if (!pk) return
      const localKey = 'groupSeeder:' + groupId + ':' + pk
      const existing = await db.get(localKey).catch(() => null)
      if (acceptSeederRecord({ incoming: value, existing: existing?.value, keyPubkey: pk })) {
        await db.put(localKey, { ...value, groupId })
        _emitBlindPeersChanged()
      }
      return
    }
    if (type === 'groupMembers') {
      // Phase 1 read-both shim for TODO #70. Phase 2+ peers will append split
      // ops alongside `type: 'group'` metadata writes. Plain LWW here —
      // authoritative-vs-union merge lives in Phase 2 when we become a writer
      // of these ops. For now just accept the newer record so rehydrate has it.
      const existing = await db.get(key).catch(() => null)
      if (!existing || !existing.value?.updatedAt || (value.updatedAt ?? 0) >= existing.value.updatedAt) {
        // Same no-op guard as the rsvp branch above and the event/group
        // branches below: `>=` lets an unchanged record through, and a re-apply
        // over the tail would otherwise rewrite and re-emit for every node in it.
        if (existing?.value && sameExceptUpdatedAt(existing.value, value)) return
        await db.put(key, value)
        emitSync(groupId, { groupChanged: true })
      }
      return
    }
    if (type === 'event') {
      // If user locally deleted this event, don't resurrect it from sync. Scoped
      // by group: an unshare from another group must not block this group's copy,
      // which is what silently destroyed moved events (TODO #122).
      if (await isEventTombstoned(value.id, groupId)) {
        if (!groupId) await resendPersonalDelete(value)
        return
      }
      // If date changed, remove old local entry to prevent duplicate
      if (value._prevDate && value._prevDate !== value.date) {
        await db.del('events:' + value._prevDate + ':' + value.id).catch(() => {})
      }
      const { _prevDate, ...clean } = value
      const next = { ...clean, updatedAt: value.updatedAt || Date.now() }
      const existing = await db.get(key).catch(() => null)
      if (existing?.value && sameExceptUpdatedAt(existing.value, next)) return
      await db.put(key, next)
      if (groupId && !existing?.value && !_prevDate) noteArrivedEvent(next)
      emitSync(groupId, { changedEvents: [next] })
      scheduleWidgetCacheRefresh()
      return
    } else if (type === 'group') {
      // Merge members from incoming group with existing local members
      // so no device's member list overwrites another's
      const existing = await db.get(key).catch(() => null)
      const existingMembers = existing?.value?.members ?? []
      const incomingMembers = value.members ?? []
      const mergedMap = new Map()
      // Determine if incoming is authoritative (owner in members list = full picture)
      const ownerId = value.ownerId || existing?.value?.ownerId
      const isAuthoritative = ownerId && incomingMembers.some(m => m.id === ownerId)
      if (isAuthoritative) {
        // Authoritative: trust incoming member list, only preserve nicknames from existing
        for (const m of incomingMembers) {
          const prev = existingMembers.find(e => e.id === m.id)
          mergedMap.set(m.id, { ...m, nickname: m.nickname || prev?.nickname || '' })
        }
      } else {
        // Non-authoritative (broadcastSelf): union members so partial records don't wipe others
        for (const m of existingMembers) mergedMap.set(m.id, m)
        for (const m of incomingMembers) {
          const prev = mergedMap.get(m.id)
          if (!prev || prev.name === 'Inviter' || m.name !== 'Inviter') {
            mergedMap.set(m.id, { ...m, nickname: m.nickname || prev?.nickname || '' })
          }
        }
      }
      const dedupRemoved = deduplicateReinstalls(mergedMap, existingMembers, incomingMembers)
      // Combine removedMembers from incoming + existing + dedup so removals propagate
      const removedMap = new Map()
      for (const m of (existing?.value?.removedMembers ?? [])) removedMap.set(m.id ?? m, m)
      for (const m of (value.removedMembers ?? []))           removedMap.set(m.id ?? m, m)
      for (const m of dedupRemoved)                           removedMap.set(m.id, m)
      // Exclude members that were reinstated (reinvited or purged) — the reinstated:
      // key is set by the reinviteMember/purgeMember Autobase ops in apply().
      // Compare timestamps so a later re-kick supersedes the earlier reinstate;
      // otherwise the key stays sticky and a second kick is silently filtered
      // out of local removedMembers, which suppresses #74 auto-leave (its
      // re-read sees stillRemoved=false and bails).
      for (const id of [...removedMap.keys()]) {
        const reinstated = await db.get('reinstated:' + groupId + ':' + id).catch(() => null)
        if (reinstated && (reinstated.value?.ts ?? 0) > (value.updatedAt ?? 0)) {
          removedMap.delete(id)
        }
      }
      // Filter out any member who appears in removedMembers
      for (const id of removedMap.keys()) mergedMap.delete(id)
      // Strip inline avatars into the avatars: keyspace so local DB stays
      // dedup-shaped even when incoming records arrive inline from pre-Phase2
      // peers. Does not rewrite the Autobase view — only the local mirror.
      const { members: splitMembers } = await splitMembersInline([...mergedMap.values()])
      const merged = {
        ...value,
        // Same guard as apply()'s non-authoritative merge: a joiner's
        // broadcastSelf carries the invite-link `inviter` publicKey as ownerId.
        // Don't let it overwrite the authoritative ownerId already in the local
        // record from a prior owner-authored Autobase replay.
        ownerId: isAuthoritative
          ? (value.ownerId || existing?.value?.ownerId)
          : (existing?.value?.ownerId || value.ownerId),
        color:   value.color   || existing?.value?.color,
        name:    value.name    || existing?.value?.name,
        emoji:   value.emoji   || existing?.value?.emoji,
        icon:    value.icon    ?? existing?.value?.icon,
        joinedAt: existing?.value?.joinedAt || value.joinedAt,
        // Local-only block-encryption key — never present in the (stripped)
        // view record, so preserve it from the existing local record or the
        // base won't reopen encrypted after a restart. Fallback to value for
        // safety (e.g. a future path that legitimately carries it).
        encryptionKey: existing?.value?.encryptionKey || value.encryptionKey,
        // Same treatment for the same reason (TODO #147). putGroupRecord would
        // preserve the latch anyway, but the comparison below runs BEFORE that:
        // without carrying it here, a view record (which no longer has the flag)
        // never equals the local one (which does), so every mirror would rewrite
        // the record and fire a groupChanged event that changed nothing.
        encrypted: existing?.value?.encrypted ?? value.encrypted,
        removedMembers: [...removedMap.values()],
        members: splitMembers,
        updatedAt: value.updatedAt || Date.now()
      }
      if (existing?.value && sameExceptUpdatedAt(existing.value, merged)) return
      await putGroupRecord(groupId, merged, 'mirrorToLocal:group')
      emitSync(groupId, { groupChanged: true })
      // Owner-bypass in widget filter depends on group.ownerId — when Autobase
      // replay corrects ownerId from the invite-link placeholder to the
      // authoritative mnemonic-derived id, the widget cache must rebuild so
      // the restored owner's events appear.
      if (existing?.value?.ownerId !== merged.ownerId) scheduleWidgetCacheRefresh()
    }
  } catch(e) {
    console.error('mirrorToLocal error:', e.message)
  }
}

// Autobase fast-forwards a device that is far behind straight to the finished
// view, without running apply(), so mirrorToLocal never sees the skipped entries
// and their events never reach the calendar (TODO #216). Copy them from the view
// afterwards. The local `flag` record is `ok: false` from just before the
// fast-forward until the copy finishes, so a restart in between picks it up
// again. Autobase has no event before one, hence the wrapper. No record at all
// means an install from before this existed, which gets one pass that only adds.
function watchFastForward (flag, base, copy) {
  let again = false
  let forwarding = false
  const fastForward = base._applyFastForward
  base._applyFastForward = async function () {
    forwarding = true
    try {
      await db.put(flag, { ok: false }).catch(() => {})
      return await fastForward.call(this)
    } finally { forwarding = false }
  }
  let current = null
  const run = () => (current ??= copyAll())
  const copyAll = async () => {
    try {
      do {
        again = false
        const state = (await db.get(flag))?.value
        if (state?.ok) break
        await copy(!!state)
        if (!again && !forwarding) await db.put(flag, { ok: true })
      } while (again)
    } catch (e) {
      if (!base.closing) console.warn('[catchup]', flag, e?.message)
    } finally { current = null }
  }
  base.on('fast-forward', () => {
    console.log('[catchup] fast-forwarded, copying the view:', flag)
    again = true
    run()
  })
  base.ready().then(run).catch(() => {})
  return () => current
}

async function copyViewToLocal (groupId, base, fastForwarded) {
  // Left or deleted here. A record without its key is one that came back after
  // leaving (TODO #217): do not fill it with events.
  const group = (await db.get(NS.groups + groupId))?.value
  const left = (await db.get('keyringLeft:' + groupId))?.value
  if (!group || (left && !group.encryptionKey && (group.joinedAt ?? 0) < left.ts)) return
  if (fastForwarded) await forgetPastRefusals(groupId)
  const profile = await getProfile()
  let onlyMine = null
  const onlyMe = () => (onlyMine ??= Promise.race([
    onlyDeviceOfMine(groupId, base, profile?.id).catch(() => false),
    new Promise(resolve => setTimeout(() => resolve(false), WRITER_LIST_TIMEOUT_MS)),
  ]))
  const inView = new Set()
  for await (const { key, value: row } of rowsInUse(groupId, base.view)) {
    const value = fastForwarded ? await keepMine(groupId, key, row, onlyMe) : row
    if (key.startsWith(NS.events)) {
      inView.add(key)
      const local = (await db.get(key))?.value
      if (shouldCopyEvent(local, value, groupId)) await mirrorToLocal('event', key, value, groupId)
    } else if (key.startsWith(NS.rsvp)) {
      if (datedAhead((await db.get(key))?.value, value)) await db.del(key)
      await mirrorToLocal('rsvp', key, value, groupId)
    } else if (key.startsWith(NS.avatars)) await mirrorToLocal('avatar', key, value, groupId)
    else if (!fastForwarded) continue
    else if (parseSeederRecordKey(key)) await mirrorToLocal('seeder', key, value, groupId)
    else if (key.startsWith(NS.groupMembers)) await mirrorToLocal('groupMembers', key, value, groupId)
    else if (key === NS.groups + groupId && !value.deleted && await db.get(key)) {
      const local = (await db.get(key)).value
      if (local.ownerId && local.ownerId !== value.ownerId && !await db.get('ownerBefore:' + groupId)) {
        await db.put('ownerBefore:' + groupId, { id: local.ownerId, ts: Date.now() })
      }
      // Invited again meanwhile: no longer a removed member here either.
      const removed = (local.removedMembers ?? []).filter(m =>
        (value.removedMembers ?? []).some(r => (r.id ?? r) === (m.id ?? m)) || !(value.members ?? []).some(r => r.id === (m.id ?? m)))
      if (removed.length !== (local.removedMembers ?? []).length) {
        await putGroupRecord(groupId, { ...local, removedMembers: removed }, 'apply:catchup')
      }
      await mirrorToLocal('group', key, value, groupId)
    }
  }
  if (!fastForwarded) return
  // New writers it finds count as earlier ones, so not before the rows above.
  await db.del('writersNoted:' + groupId)
  _writersNoted.delete(groupId)
  noteEarlierWriters(groupId, base).catch(e => console.warn('[author] earlier writers:', groupId, e?.message))
  for await (const { key, value } of db.createReadStream({ gt: NS.events, lt: NS.events + '\xff' })) {
    if (inView.has(key) || !wasDeletedWhileAway(value, groupId, profile?.id)) continue
    // Added while the view was being read.
    if (await base.view.get(key)) continue
    await unshareEventFromGroup(key, groupId)
    const left = (await db.get(key))?.value
    emitSync(groupId, left ? { changedEvents: [left] } : { removedIds: [eventIdFromKey(key)] })
    if (!left) send({ type: 'event', event: 'cancelNotification', data: eventIdFromKey(key) })
  }
}

// The same for the personal base (TODO #220). Each row the view has goes through
// the personal apply() again with a view that stores nothing, so only its local
// half runs. deviceMeta and deviceGroupWriter are never in the view.
async function copyPersonalViewToLocal (base, fastForwarded) {
  const noView = { get: async () => null, put: async () => {}, del: async () => {} }
  const apply = makePersonalApply()
  const replay = op => apply([{ value: op }], noView, null)
  const local = async key => (await db.get(key))?.value
  const inView = new Set()
  // Leaves first, so a calendar that was left is not joined below.
  for await (const { key, value } of base.view.createReadStream({ gt: LEFT_PREFIX, lt: LEFT_PREFIX + '\xff' })) {
    await replay({ op: 'put', type: 'groupMembership', key, value })
  }
  for await (const { key, value } of base.view.createReadStream()) {
    if (!value) continue
    inView.add(key)
    const type = personalRowType(key)
    if (!type) continue
    if (type === 'groupMembership') {
      // Known here before: it is open already, or was left on this device.
      const leave = await local(LEFT_PREFIX + value.groupId)
      const joinedAgain = leave && isNewJoin(leave, value)
      if (bases.has(value.groupId) || (!joinedAgain && await local('personalSeenGroup:' + value.groupId))) continue
    } else if (type === 'identityProfile') {
      if (!fastForwarded) continue
    } else if (!shouldCopyPersonal(type, await local(key), value, await local(publishedKey(type, key)))) continue
    await replay({ op: 'put', type, key, value })
  }
  if (!fastForwarded) return
  for (const [type, prefix] of [['event', NS.events], ['reminders', 'reminders:'], ['note', NS.privateNotes]]) {
    for await (const { key, value } of db.createReadStream({ gt: prefix, lt: prefix + '\xff' })) {
      if (inView.has(key) || !wasDeletedOnSibling(type, value, await local(publishedKey(type, key)))) continue
      // Added while the view was being read.
      if (await base.view.get(key)) continue
      await replay({ op: 'del', type, key })
    }
  }
}

async function deleteFromLocal (type, key) {
  try {
    await db.del(key)
    if (type === 'event') scheduleWidgetCacheRefresh()
    if (type === 'rsvp') scheduleReminderRefresh()
  } catch(e) {}
}

// ── Member nickname ──────────────────────────────────────────────────────────────

async function setMemberNickname (groupId, nickname) {
  const profile = await getProfile()
  if (!profile) return
  const memberId = profile.id
  const group = await getGroup(groupId)
  if (!group) return
  const members = (group.members ?? []).map(m =>
    m.id === memberId ? { ...m, nickname: nickname || '' } : m
  )
  const updatedGroup = { ...group, members, updatedAt: Date.now() }
  await putGroup(updatedGroup)
  const memberNode = await db.get(NS.members + groupId + ':' + memberId).catch(() => null)
  if (memberNode?.value) {
    await db.put(NS.members + groupId + ':' + memberId, { ...memberNode.value, nickname: nickname || '' }).catch(() => {})
  }
  const base = bases.get(groupId)
  if (base) {
    const inUse = await groupInUse(groupId, base.view).catch(() => null)
    await appendGroupWithAvatarSplit(base, outgoingLook(updatedGroup, inUse, memberId))
      .catch(e => console.error('[NICKNAME] sync error:', e.message))
  }
  emitSync(groupId, { groupChanged: true })
}

// ── Storage diagnostics ──────────────────────────────────────────────────────

async function storageBreakdown () {
  // bare-fs/bare-path read `Bare.platform` and call `require.addon` at module
  // load — both fail under Node (Electron desktop). Fall back to Node's fs/path
  // when Bare is absent. Both APIs share the readdir/stat/join surface this
  // function uses.
  const fs = typeof Bare !== 'undefined' ? require('bare-fs') : require('fs')
  const path = typeof Bare !== 'undefined' ? require('bare-path') : require('path')

  // Categorize files by name pattern, tracking size + count per category.
  const cats = {
    sst:      { size: 0, count: 0 }, // *.sst — SST table files (live data)
    blob:     { size: 0, count: 0 }, // *.blob — BlobDB large-value files
    log_old:  { size: 0, count: 0 }, // LOG.old.* — rotated info logs (bloat suspect)
    log:      { size: 0, count: 0 }, // LOG, LOG.(num) — current info log + wal rotations
    wal:      { size: 0, count: 0 }, // *.log — WAL
    manifest: { size: 0, count: 0 }, // MANIFEST-* / CURRENT / OPTIONS-*
    other:    { size: 0, count: 0 },
  }
  const perDir = {}
  let total = 0

  async function walk (dir, rel) {
    let entries
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }) }
    catch { return }
    for (const e of entries) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) { await walk(p, rel ? rel + '/' + e.name : e.name); continue }
      let size = 0
      try { size = (await fs.promises.stat(p)).size } catch { continue }
      total += size
      perDir[rel || '.'] = (perDir[rel || '.'] || 0) + size

      const n = e.name
      let cat = 'other'
      if (n.endsWith('.sst')) cat = 'sst'
      else if (n.endsWith('.blob')) cat = 'blob'
      else if (n.startsWith('LOG.old.')) cat = 'log_old'
      else if (n === 'LOG' || /^LOG\.\d+$/.test(n)) cat = 'log'
      else if (n.endsWith('.log')) cat = 'wal'
      else if (n.startsWith('MANIFEST-') || n === 'CURRENT' || n.startsWith('OPTIONS-') || n === 'IDENTITY') cat = 'manifest'
      cats[cat].size += size
      cats[cat].count += 1
    }
  }

  await walk(dataDir, '')
  return { total, cats, perDir }
}

// ── Storage analyzer ─────────────────────────────────────────────────────────
// Estimates how much of each group's writer-core bytes could be reclaimed if
// blocks before a "keep tail" were cleared + compacted.
// `keepTail` = how many most-recent blocks to preserve per writer (default 100).

async function analyzeStorage ({ keepTail = 100 } = {}) {
  const groups = []
  let totalBytes = 0
  let reclaimableBytes = 0

  // Local DB (pearcal/core) — single Hypercore under Hyperbee.
  if (db?.core) {
    const core = db.core
    const length = core.length
    const byteLength = core.byteLength
    const clearableBlocks = Math.max(0, length - keepTail)
    const estReclaim = length > 0 ? Math.floor(byteLength * clearableBlocks / length) : 0
    groups.push({
      id: '__local__', name: '(local DB)', bytes: byteLength, reclaim: 0,
      writers: [{ role: 'local', key: '-', length, byteLength, clearableBlocks: 0, estReclaim: 0 }],
    })
    totalBytes += byteLength
  }

  // Walk every core known to the corestore (incl. orphaned / deleted-group cores)
  try {
    const seen = new Set()
    for (const base of bases.values()) {
      for (const w of base.activeWriters) if (w.core?.key) seen.add(w.core.key.toString('hex'))
      const vc = base.view?.core || base.view?.feed
      if (vc?.key) seen.add(vc.key.toString('hex'))
    }
    const orphans = []
    let orphanBytes = 0
    if (store?.cores) {
      for (const core of store.cores.values()) {
        if (!core?.key) continue
        const hex = core.key.toString('hex')
        if (seen.has(hex)) continue
        orphans.push({ role: 'orphan', key: hex.slice(0, 12), length: core.length, byteLength: core.byteLength, clearableBlocks: core.length, estReclaim: core.byteLength })
        orphanBytes += core.byteLength
      }
    }
    if (orphans.length) {
      groups.push({ id: '__orphans__', name: '(orphaned cores)', bytes: orphanBytes, reclaim: orphanBytes, writers: orphans })
      totalBytes += orphanBytes
      reclaimableBytes += orphanBytes
    }
  } catch (e) { console.warn('[analyze] orphan scan failed:', e.message) }

  for (const [groupId, base] of bases.entries()) {
    const writers = []
    let groupBytes = 0
    let groupReclaim = 0

    // Collect candidate cores to analyze: all activeWriters + the view core.
    const candidates = []
    for (const w of base.activeWriters) {
      if (w.core) candidates.push({ role: 'writer', core: w.core })
    }
    // Autobase view: if it's a Hyperbee, its backing Hypercore is view.core (or view.feed).
    const view = base.view
    if (view) {
      const viewCore = view.core || view.feed
      if (viewCore) candidates.push({ role: 'view', core: viewCore })
    }

    for (const { role, core } of candidates) {
      const length = core.length
      const byteLength = core.byteLength
      const clearableBlocks = role === 'view' ? 0 : Math.max(0, length - keepTail)
      const estReclaim = length > 0 ? Math.floor(byteLength * clearableBlocks / length) : 0
      writers.push({
        role,
        key: core.key ? core.key.toString('hex').slice(0, 12) : '?',
        length,
        byteLength,
        clearableBlocks,
        estReclaim,
      })
      groupBytes += byteLength
      groupReclaim += estReclaim
    }

    // Look up group name from local DB
    let name = groupId
    try {
      const n = await db.get('groups:' + groupId)
      if (n?.value?.name) name = n.value.name
    } catch {}

    groups.push({ id: groupId, name, bytes: groupBytes, reclaim: groupReclaim, writers })
    totalBytes += groupBytes
    reclaimableBytes += groupReclaim
  }

  const pct = totalBytes > 0 ? Math.round(100 * reclaimableBytes / totalBytes) : 0
  return { keepTail, totalBytes, reclaimableBytes, pct, groups }
}

// ── Local DB rebuild ─────────────────────────────────────────────────────────
// Rewrites `pearcal/core` to drop historical Hyperbee tree nodes + stale event
// payloads. Events and member rosters get re-mirrored from each group's
// Autobase view, so group membership is unaffected.

let rebuildBusy = false

async function rebuildLocalDb () {
  if (rebuildBusy) throw new Error('rebuild already running')
  rebuildBusy = true
  // bare-fs/bare-path read `Bare.platform` and call `require.addon` at module
  // load — both fail under Node (Electron desktop). Fall back to Node's fs/path
  // when Bare is absent. Both APIs share the readdir/stat/join surface this
  // function uses.
  const fs = typeof Bare !== 'undefined' ? require('bare-fs') : require('fs')
  const path = typeof Bare !== 'undefined' ? require('bare-path') : require('path')

  async function dirSize (dir) {
    let total = 0
    let entries
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }) }
    catch { return 0 }
    for (const e of entries) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) total += await dirSize(p)
      else { try { total += (await fs.promises.stat(p)).size } catch {} }
    }
    return total
  }

  const coreDir = dataDir + '/core'
  const newDir  = dataDir + '/core.new'
  const bakDir  = dataDir + '/core.old'

  try {
    const before = await dirSize(coreDir)

    // Ensure no stale temp dirs from a prior aborted run.
    try { await fs.promises.rm(newDir, { recursive: true, force: true }) } catch {}
    try { await fs.promises.rm(bakDir, { recursive: true, force: true }) } catch {}

    const newCore = new Hypercore(newDir, { valueEncoding: 'json' })
    await newCore.ready()
    const newDb = new Hyperbee(newCore, { keyEncoding: 'utf-8', valueEncoding: 'json' })
    await newDb.ready()

    // Copy everything except events:* and members:* (those re-mirror from Autobase).
    let kept = 0
    for await (const entry of db.createReadStream()) {
      const k = entry.key
      if (k.startsWith('events:') || k.startsWith('members:')) continue
      await newDb.put(k, entry.value)
      kept++
    }

    // Re-mirror events and members from each group's Autobase view.
    let mirrored = 0
    for (const [groupId, base] of bases) {
      if (!base.view) continue
      for await (const entry of rowsInUse(groupId, base.view)) {
        const k = entry.key
        if (k.startsWith('events:') || k.startsWith('members:')) {
          await newDb.put(k, entry.value)
          mirrored++
        }
      }
    }

    await newDb.close()
    await newCore.close()
    await db.close()

    await fs.promises.rename(coreDir, bakDir)
    await fs.promises.rename(newDir, coreDir)

    const core = new Hypercore(coreDir, { valueEncoding: 'json' })
    await core.ready()
    db = new Hyperbee(core, { keyEncoding: 'utf-8', valueEncoding: 'json' })
    await db.ready()
    saveLocalDbOnWrite(core)

    try { await fs.promises.rm(bakDir, { recursive: true, force: true }) } catch {}

    // Opportunistic compaction for corestore side too.
    try {
      if (store?.storage?.db) {
        await store.storage.db.compactRange(null, null, {
          exclusive: true, blobGarbageCollectionPolicy: 1, blobGarbageCollectionAgeCutoff: 1.0, bottommostLevelCompaction: 2,
        })
      }
    } catch (e) { console.warn('[rebuild] store compact failed:', e.message) }

    const after = await dirSize(coreDir)
    return { before, after, freed: before - after, kept, mirrored }
  } finally {
    rebuildBusy = false
  }
}

// ── Storage reclamation ──────────────────────────────────────────────────────

async function reclaimStorage () {
  // bare-fs/bare-path read `Bare.platform` and call `require.addon` at module
  // load — both fail under Node (Electron desktop). Fall back to Node's fs/path
  // when Bare is absent. Both APIs share the readdir/stat/join surface this
  // function uses.
  const fs = typeof Bare !== 'undefined' ? require('bare-fs') : require('fs')
  const path = typeof Bare !== 'undefined' ? require('bare-path') : require('path')

  async function dirSize (dir) {
    let total = 0
    let entries
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }) }
    catch { return 0 }
    for (const e of entries) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) total += await dirSize(p)
      else {
        try { total += (await fs.promises.stat(p)).size } catch {}
      }
    }
    return total
  }

  async function blobStats (dir) {
    let entries
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }) }
    catch { return { count: 0, bytes: 0 } }
    let count = 0, bytes = 0
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith('.blob')) continue
      try { bytes += (await fs.promises.stat(path.join(dir, e.name))).size; count++ } catch {}
    }
    return { count, bytes }
  }

  const storeDbDir = path.join(dataDir, 'store', 'db')
  const before = await dirSize(dataDir)
  const blobBefore = await blobStats(storeDbDir)
  // age_cutoff 1.0 → every blob file is GC-eligible (default 0.25 leaves
  // the newest 75% untouched, which is why huge .blob files survive purge).
  // kForce policy on its own only schedules GC eagerly; the cutoff gate
  // still applies unless we override it here.
  const opts = { exclusive: true, blobGarbageCollectionPolicy: 1, blobGarbageCollectionAgeCutoff: 1.0, bottommostLevelCompaction: 2 }
  const errors = []

  try {
    if (db?.core?.state?.storage?.db) {
      await db.core.state.storage.db.compactRange(null, null, opts)
    }
  } catch (e) { errors.push('core: ' + e.message); console.warn('[reclaim] core compact failed:', e.message) }

  try {
    if (store?.storage?.db) {
      await store.storage.db.compactRange(null, null, opts)
    }
  } catch (e) { errors.push('store: ' + e.message); console.warn('[reclaim] store compact failed:', e.message) }

  const after = await dirSize(dataDir)
  const blobAfter = await blobStats(storeDbDir)
  console.log('[reclaim] blobs before:', blobBefore.count, '/', (blobBefore.bytes/1024/1024).toFixed(1), 'MB',
              '→ after:', blobAfter.count, '/', (blobAfter.bytes/1024/1024).toFixed(1), 'MB')
  return { before, after, freed: before - after, blobBefore, blobAfter, errors }
}

// ── Init ──────────────────────────────────────────────────────────────────────

// Periodic safety-net tick to force re-linearisation on every active base.
// Autobase has its own per-writer core.on('append') hook, but we've observed
// member-side apply() lag where delete ops don't propagate until the app is
// force-closed. This tick bounds worst-case lag to ~15s.
//
// Per-tick work:
//   1. core.update() on every active writer core — re-requests tip length
//      from peers so lazy-pull doesn't leave us behind on missed appends.
//   2. base.update() — re-linearises whatever new blocks landed, firing apply().
let _realtimeSyncTimer = null
const REALTIME_SYNC_INTERVAL_MS = 15_000
async function runRealtimeSyncTick () {
  for (const [groupId, base] of bases) {
    try {
      const writers = base.activeWriters || base.writers || []
      for (const w of writers) {
        const core = w?.core
        if (core && typeof core.update === 'function') {
          await core.update().catch(() => {})
        }
      }
      await base.update()
    } catch (e) { console.warn('[RT-TICK] group', groupId, 'error:', e?.message) }
  }
  // Personal base liveness: the tick historically only drove GROUP bases, so
  // the personal base relied solely on Autobase's internal auto-update — which
  // could miss live sibling ops (e.g. a private note appended right after its
  // event), leaving them unapplied until an app restart forced a full replay.
  // Drive it on the same cadence as group bases: re-request each writer core's
  // tip, then re-linearize so incoming ops mirror to local DB promptly.
  if (personalBase) {
    try {
      const writers = personalBase.activeWriters || personalBase.writers || []
      for (const w of writers) {
        const core = w?.core
        if (core && typeof core.update === 'function') await core.update().catch(() => {})
      }
      await personalBase.update()
    } catch (e) { console.warn('[RT-TICK] personal error:', e?.message) }
  }
  // Multi-device write-redundancy convergence (Phase A): re-publish our group
  // writer keys + cross-grant siblings on groups we're a writer of.
  await runGroupWriterRedundancyTick().catch(() => {})
  // Signer policy (TODO #159 release N+1): owner only, throttled per group.
  await runIndexerPolicyTick().catch(e => console.warn('[signers] tick:', e?.message))
  await runSignNudgeTick().catch(() => {})
  runLiveShareTick()
  // Backup-integrity (TODO #11): primary re-publishes sibling-authored personal
  // events into its own core so re-paired devices reliably recover them.
  await runPersonalConsolidation().catch(() => {})
  // Liveness retry (Phase C): keep re-announcing on groups where we're still
  // read-only until some authorized writer grants us. Self-heals a device that
  // missed its grant window (no writer online when it first announced).
  await reannounceUnwritableGroups().catch(() => {})
  await checkMove()
  await repairReusedPersonalCore().catch(e => console.warn('[personal] core repair:', e.message))
  // Same for the personal base (TODO #209): a linked device whose pairing
  // stopped before the grant keeps asking its siblings.
  await sendPersonalWriterRequests().catch(() => {})
  // Seeder liveness (#116 facet #1): re-announce ALL groups to connected
  // auto-follow seeders so one that mounted a group after we connected (or
  // missed our enroll ack) still learns our writer core. Bounded to seeder
  // connections only; regular member peers don't get the extra traffic.
  await reannounceGroupsToSeeders().catch(() => {})
}

// Phase C: re-broadcast our writer-announce on every group where this device is
// still read-only, so an authorized writer that comes online later (or that was
// connected before our identity proof was ready) grants us. Cheap: small
// messages to currently-connected peers only; no-op once writable. Complements
// Phase A (cross-grant via personal base) — both push a stuck device toward
// write access through independent transports (group topic vs. personal topic).
async function reannounceUnwritableGroups () {
  let profile = null
  for (const [groupId, base] of bases) {
    try {
      if (base.writable) continue
      const writerKey = base.local?.key ? b4a.toString(base.local.key, 'hex') : null
      if (!writerKey) continue
      if (!profile) profile = await getProfile().catch(() => null)
      sendToGroup(groupId, await buildWriterAnnounce(groupId, writerKey, profile?.id))
    } catch (e) { /* per-group best-effort */ }
  }
}

// TODO #209 (proposals/2026-12-21-half-linked-device.md): while this device
// holds the personal base but cannot write to it, ask every connected peer to
// grant it. Only a sibling with the same identity accepts.
async function sendPersonalWriterRequests () {
  const base = personalBase
  if (!base || base.writable || !base.local?.key || _pairChannels.size === 0) return
  await ensureIdentity().catch(() => {})
  if (!_identity?.identityKeyPair) return
  const req = buildPersonalWriterRequest(sodium, _identity.identityKeyPair,
    personalAddress(base), b4a.toString(base.local.key, 'hex'))
  const buf = b4a.from(JSON.stringify(req))
  for (const { pm } of _pairChannels) { try { pm.send(buf) } catch (e) {} }
}

// A sibling's request for write access to the personal base (TODO #209).
const _personalGrantsInFlight = new Set()
async function _handlePersonalWriterRequest (parsed) {
  const base = personalBase
  if (!base?.writable || !base.system) return
  const writerKey = String(parsed?.writerKey ?? '').toLowerCase()
  if (_personalGrantsInFlight.has(writerKey)) return
  _personalGrantsInFlight.add(writerKey)
  try {
    await ensureIdentity().catch(() => {})
    const check = checkPersonalWriterRequest(sodium, parsed, {
      bootstrap: personalAddress(base),
      identityPublicKey: _identity?.identityPublicKey ?? null,
    })
    if (!check.ok) return
    if (await base.system.get(b4a.from(writerKey, 'hex')).catch(() => true)) return
    if (await db.get('blockedWriter:personal:' + writerKey).catch(() => null)) return
    if (await db.get('deviceMetaHidden:' + writerKey).catch(() => null)) return
    if (await safeAppend(base, { addWriter: writerKey }, 'personal:writerRequest')) {
      await db.put('pairedWriter:' + writerKey, { addedAt: Date.now() }).catch(() => {})
      console.log('[pair] granted personal write to a linked device that asked again:', writerKey.slice(0, 16) + '…')
      send({ type: 'event', event: 'linkedDevicesChanged', data: null })
    }
  } catch (e) {
    console.warn('[pair] personalWriterRequest:', e.message)
  } finally {
    _personalGrantsInFlight.delete(writerKey)
  }
}

// Seeder-targeted safety net: re-announce every joined group's writer to each
// connected auto-follow seeder. The primary paths are immediate (join-time
// announce + seed-enroll ack); this bounds worst-case convergence to one tick
// if a seeder mounted a group without our seeing the ack. Appends to a writer a
// seeder already knows need no help — the seeder's core.download({end:-1}) is a
// live range that follows new blocks — so we only re-send the (deduped) writer
// key, not per-append events.
async function reannounceGroupsToSeeders () {
  if (activeChannelPubkeys.size === 0 || bases.size === 0) return
  let profile = null
  for (const [msg, pubkeyHex] of activeChannelPubkeys) {
    if (!(await _isAutoFollowSeeder(pubkeyHex))) continue
    if (!profile) profile = await getProfile().catch(() => null)
    for (const [groupId, base] of bases) {
      const writerKey = base.local?.key ? b4a.toString(base.local.key, 'hex') : null
      if (!writerKey) continue
      try { msg.send(await buildWriterAnnounce(groupId, writerKey, profile?.id)) } catch (e) {}
    }
  }
}
function startRealtimeSyncTick () {
  if (_realtimeSyncTimer) return
  _realtimeSyncTimer = setInterval(() => {
    runRealtimeSyncTick().catch(() => {})
  }, REALTIME_SYNC_INTERVAL_MS)
}
function stopRealtimeSyncTick () {
  if (_realtimeSyncTimer) { clearInterval(_realtimeSyncTimer); _realtimeSyncTimer = null }
}

// Guard against concurrent shutdowns: on a quick force-close→reopen, the RN
// shell's teardown sends `shutdown` while the reopen's `init` may also reach the
// re-init branch (which calls shutdown()). Two concurrent runs would double-close
// swarm/store/db and can hang. Share one in-flight run instead.
let _shuttingDown = null
let _resetting = false
// How long the pre-wipe group departure gets before the reset stops waiting.
// Generous enough for a handful of Autobase appends plus their broadcasts, far
// short of leaving a user stuck on a screen they asked to destroy.
const RESET_DEPART_TIMEOUT_MS = 20 * 1000
// Minimum settle before checking for buffered bytes, and the cap on waiting for
// them to drain. Both are short enough to stay invisible in a flow that is about
// to tear the app down anyway.
const RESET_DRAIN_FLOOR_MS = 1500
const RESET_DRAIN_MAX_MS = 8000
// Ceiling on any single close. Long enough for an orderly Autobase or swarm
// teardown, short enough that a stuck one cannot park the whole app: a hang
// here used to mean shutdown() never settled, so the init() awaiting it never
// returned and the UI sat on a blank screen with no error to show.
const CLOSE_STEP_TIMEOUT_MS = 8000
async function shutdown () {
  if (_shuttingDown) return _shuttingDown
  _shuttingDown = _doShutdown()
  try { await _shuttingDown } finally { _shuttingDown = null }
}
// The shell's shutdown. It can arrive while init() is still running, and a new
// window's init right behind it (Android recreated the window). So finish that
// init first; the next one waits for this (TODO #261).
let _stopping = null
function stopAfterInit () {
  if (!_stopping) {
    _stopping = (async () => {
      try { await _initPromise } catch {}
      try { await shutdown() } finally { _stopping = null }
    })()
  }
  return _stopping
}
// Run one teardown step without letting it strand the ones after it.
//
// LOAD-BEARING, and the reason this file no longer closes in a single try:
// `store` and `db` hold an exclusive lock on their CORESTORE file, and that
// lock is per OPEN FILE DESCRIPTION (F_OFD_SETLK on Linux/Android, flock on
// Apple) rather than per process. So a handle we fail to close blocks the next
// open from THIS SAME process, and init()'s retry loop can never win: nothing
// will ever release it. One throw in an earlier step therefore used to lock
// the app out of its own database until the process died, while shutdown()
// still returned as though it had worked.
async function closeStep (label, fn) {
  let timer = null
  try {
    await Promise.race([
      Promise.resolve().then(fn),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timed out after ' + CLOSE_STEP_TIMEOUT_MS + 'ms')), CLOSE_STEP_TIMEOUT_MS)
      })
    ])
  } catch (e) {
    console.error('Shutdown step failed:', label + ':', e?.message ?? e)
  } finally {
    if (timer) clearTimeout(timer)
  }
}
async function _doShutdown () {
  try { groupLookAgain.stopAll() } catch {}
  // The next start has no connection for this link.
  try {
    if (_pairSession?.completed) _clearPairSession()
    else if (_pairSession) _failPair('lost')
  } catch (e) { console.error('Shutdown step failed: pairing:', e.message) }
  try { stopRealtimeSyncTick() } catch (e) { console.error('Shutdown step failed: syncTick:', e.message) }
  try { await stopPeerloomSeeding() } catch (e) { console.error('Shutdown step failed: peerloom seeding:', e.message) }
  // Ordered most- to least- dependent, but every step is independent now, and
  // the two that release the lock run whatever happened above them.
  await closeStep('personalBase', () => closePersonalBase())
  await closeStep('blind', () => { if (blind) blind.close?.() })
  blind = null
  await closeStep('swarm', () => swarm && swarm.destroy())
  swarm = null
  // Before the store: a calendar that is still open retries an entry it can no
  // longer write forever, and nothing else gets to run.
  await closeStep('calendars', () => Promise.all([...bases.values()].map(base => base.close())))
  await closeStep('store', () => store && store.close())
  store = null
  await closeStep('db', () => db && db.close())
  db = null
  bases.clear()
  sharedCalendars.clear()
  pendingMemberLeaves.clear()
  console.log('Shutdown complete')
}

// ── Reset app data (TODO #118; proposal 2026-07-18-in-app-reset-data) ────────
// Wipe this device's PearCal data and come back up clean, without the user
// having to find a data directory (undiscoverable on desktop) or
// uninstall/reinstall (the only route on iOS today).
//
// Two levels:
//   keepIdentity: true   drop the calendar DB + group store, keep the mnemonic.
//                        Same user, same device identity; groups can be
//                        re-joined and re-sync from peers or a blind seeder.
//   keepIdentity: false  also delete the mnemonic, so the next boot mints a
//                        fresh identity and this device is a new user.
//
// LOCAL ONLY. Nothing is broadcast: no group control message, no leave, no
// writer revocation. To every peer this looks exactly like an uninstall, which
// is deliberate - see the proposal's Out of scope. That is also why it needs no
// ownerGuard-style authentication (project_self_destruct_guards): the
// destructive ops that need authenticating are the ones that travel.
//
// ORDER IS LOAD-BEARING: quiesce -> close every handle -> delete -> re-open.
// Deleting cores out from under a live Hypercore/RocksDB handle is the
// not-fsynced loss class in project_hyperbee_force_stop_loss, and on Windows an
// open handle makes the unlink fail outright rather than corrupt quietly.
async function resetAppData (opts = {}) {
  const { keepIdentity, deleteIdentity, subpaths } = resetPlan(opts)
  if (!dataDir) throw new Error('resetAppData: not initialised')
  if (_resetting) throw new Error('resetAppData: already running')
  _resetting = true

  // bare-fs/bare-path read `Bare.platform` and call `require.addon` at module
  // load, which fails under Node (Electron desktop). Same shim rebuildLocalDb
  // uses; both APIs share the rm/mkdir surface needed here.
  const fs = typeof Bare !== 'undefined' ? require('bare-fs') : require('fs')

  try {
    console.log('[reset] starting, keepIdentity=' + keepIdentity)

    // Carry the profile across a keep-identity reset. The identity survives in
    // the mnemonic either way, but the profile record is what the app SHOWS:
    // without it getProfile() returns null, the UI decides this is a first
    // boot and marches the user through onboarding to pick a name they already
    // had. That flatly contradicts "you stay the same person", which is the
    // whole promise of this level (reported on-device 2026-07-27).
    //
    // Read BEFORE the teardown, while the DB is still open. Held in memory
    // only - it is one small record - and written back after the re-open.
    // Deliberately not carried on a full reset: that path is meant to produce
    // a stranger, and name/avatar/settings are exactly what would give the old
    // user away.
    let carriedProfile = null
    if (keepIdentity) {
      try {
        const node = await db.get(NS.profile)
        carriedProfile = node?.value ?? null
      } catch (e) {
        console.warn('[reset] could not read the profile to carry over:', e.message)
      }
    }

    // Full reset only: say goodbye while the swarm and the bases are still up.
    // Must run BEFORE the teardown - after it there is no base to append to and
    // no connection to broadcast over.
    //
    // Time-bounded because the reset must complete either way. A user who asked
    // to wipe their device cannot be left staring at a spinner because one group
    // has a wedged Autobase or a peer that will not answer; the departure is a
    // courtesy to the other members, not a precondition of the wipe.
    let departed = null
    if (deleteIdentity) {
      // withTimeout never throws: it reports {value, timedOut, error} so a
      // wedged departure is a logged fact rather than a failed reset.
      const r = await withTimeout(departAllGroupsForReset(), RESET_DEPART_TIMEOUT_MS)
      departed = r.timedOut ? { timedOut: true } : (r.error ? { error: String(r.error?.message ?? r.error) } : r.value)
      if (r.timedOut) {
        console.warn('[reset] departure timed out after ' + RESET_DEPART_TIMEOUT_MS +
          'ms - wiping anyway; peers may still list this member')
      } else if (r.error) {
        console.warn('[reset] departure failed:', r.error?.message ?? r.error)
      } else {
        console.log('[reset] departed groups:', JSON.stringify(r.value))
      }
      await drainOutboundForReset()
    }

    // Make concurrent IPC calls wait for the rebuilt DB rather than race a null
    // one. Armed BEFORE the teardown so nothing slips through the gap.
    armDbReadyGate()

    await shutdown()
    resetInMemoryState()

    // Delete the data roots individually rather than the whole dataDir: on
    // mobile the shell created it and holds the path, and on desktop siblings
    // like skipped-updates.json live beside them and are not ours to destroy.
    let removed = 0
    for (const sub of subpaths) {
      try {
        await fs.promises.rm(dataDir + '/' + sub, { recursive: true, force: true })
        removed++
      } catch (e) {
        console.warn('[reset] could not remove ' + sub + ':', e.message)
      }
    }

    if (deleteIdentity) {
      // Must delete the PLATFORM backup too, not just the local copy. iOS
      // Keychain/Google Drive backup is read back by `hasMnemonic` on the very
      // next boot, so deleting only the local secure-store entry would silently
      // restore the identity and make a "full reset" no reset at all.
      await nativeRequest('deleteMnemonic').catch(e => {
        // Fail loudly: a full reset that kept the identity is a promise broken
        // to the user, not a degraded success.
        throw new Error('resetAppData: could not delete the identity: ' + e.message)
      })
      _identity = null
    }

    // Re-open against the now-empty directory. Hypercore/Corestore recreate
    // their trees, so the app comes back as a first-boot install: on a full
    // reset ensureIdentity() mints a new mnemonic on demand.
    await init(dataDir, { platform: _platform })

    // Restore the carried profile into the fresh DB. Best-effort: a reset that
    // wiped the data but could not put the name back is still a successful
    // reset, and the user lands in onboarding rather than in a broken app.
    if (carriedProfile) {
      try {
        await db.put(NS.profile, carriedProfile)
        console.log('[reset] carried the profile over (' + (carriedProfile.name || 'unnamed') + ')')
      } catch (e) {
        console.warn('[reset] could not restore the profile:', e.message)
      }
    }

    console.log('[reset] complete, ' + removed + ' path(s) removed')

    // Tell the shell to finish the job in the way only it can: the WebView
    // still holds the previous user's React state, and on desktop there is
    // Electron session storage the worklet cannot touch. Emitted rather than
    // returned so the shell acts even if the caller has gone away.
    send({ type: 'event', event: 'appDataReset', data: { keepIdentity } })
    // `departed` is reported back so the outcome is observable rather than
    // buried in a log line: how many groups were left, handed on or deleted,
    // and whether the attempt timed out. Null on a keep-identity reset, which
    // deliberately departs nothing.
    return { ok: true, keepIdentity, departed }
  } finally {
    _resetting = false
    if (!_dbReady) {
      _dbReady = true
      _dbReadyResolve?.()
    }
  }
}

// Best-effort departure from every group, run ONLY before a full reset.
//
// Decided on device 2026-07-27 after a keep-identity reset left a ghost member
// in the owner's list. The two levels get different treatment on purpose:
//
//   keep identity  stays LOCAL. Its whole promise is that you rejoin with the
//                  invite link and get everything back as yourself, and leaving
//                  would orphan your RSVPs and your entries in invitee lists.
//   full reset     departs. That identity is being destroyed and can never come
//                  back, so a member record for it is dead weight in every other
//                  member's list forever.
//
// BEST-EFFORT, and the limit is structural rather than lazy: syncMemberLeft
// records a durable `pendingLeave:` row so an offline peer is told on its next
// connect, but a full reset deletes the very database holding that row. So the
// departure reaches peers connected RIGHT NOW and no others. It is still worth
// doing - the common case is a live group - but it cannot be a guarantee, and
// nothing here is allowed to fail or stall the reset on account of it.
async function departAllGroupsForReset () {
  const stats = { left: 0, transferred: 0, deleted: 0, failed: 0, channels: 0, connections: 0 }
  const profile = await getProfile().catch(() => null)
  const me = profile?.id
  if (!me) return stats

  // Reported alongside the counts so a failed departure is diagnosable from one
  // line. "left: 1, channels: 0" means nobody was listening and the goodbye went
  // nowhere; "left: 1, channels: 2" means it was sent and the question is
  // whether it reached the wire (see drainOutboundForReset).
  try { stats.channels = activeChannels.size } catch (e) {}
  try { stats.connections = swarm?.connections?.size ?? 0 } catch (e) {}
  console.log('[reset] departing with ' + stats.channels + ' active channel(s), ' +
    stats.connections + ' connection(s)')

  const groups = await listGroups().catch(() => [])
  for (const g of groups) {
    try {
      // Members carry no joinedAt, so array order is the proxy for join order:
      // the owner is first and joiners are appended. Imperfect, but it beats
      // picking at random, and the alternative (leaving the group ownerless)
      // strands it behind the 30-day claimOwnership path.
      const others = (g.members ?? []).filter(m => m && m.id !== me)

      if (g.ownerId === me) {
        if (others.length === 0) {
          // Nobody to hand it to. An ownerless, memberless group is a husk, so
          // delete it properly - that also tells any blind seeder to stop
          // holding data for it.
          await syncDeleteGroup(g.id)
          stats.deleted++
          continue
        }
        await transferOwnership(g.id, others[0].id)
        stats.transferred++
      }

      // Now depart as a plain member, the same two steps the UI's Leave does:
      // rewrite the local record without us, then broadcast the departure.
      await putGroup({ ...g, members: others, updatedAt: Date.now() }).catch(() => {})
      await syncMemberLeft(g.id, me)
      stats.left++
    } catch (e) {
      // One wedged group must not strand the user in an app they asked to wipe.
      stats.failed++
      console.warn('[reset] could not depart ' + g?.id + ':', e?.message ?? e)
    }
  }
  return stats
}

// Let the departure actually reach the wire before the swarm is destroyed.
//
// syncMemberLeft's `ch.send()` and transferOwnership's Autobase append both put
// bytes into a connection's write buffer and return immediately. shutdown() then
// calls swarm.destroy() a few milliseconds later, which closes those sockets -
// so on a fast path the goodbye is composed, buffered and thrown away, and the
// member is still listed by everyone. Reported on-device 2026-07-27: an iPhone
// full-reset left it in the owner's list even though it was connected.
//
// Polls for buffered bytes rather than sleeping a flat interval, so it costs
// nothing when there is nothing pending and still bounds the wait when a peer is
// slow. This is a best-effort drain, not a delivery receipt: bytes leaving our
// socket is the strongest signal available here, and a peer that never reads
// them is indistinguishable from one that did.
async function drainOutboundForReset () {
  const started = Date.now()
  const pending = () => {
    let n = 0
    try {
      for (const conn of (swarm?.connections ?? [])) {
        n += (conn?.writableLength ?? 0) + (conn?.rawStream?.writableLength ?? 0)
      }
    } catch (e) { /* a connection torn down mid-count is not an error */ }
    return n
  }

  // A short floor even when nothing is buffered: the append -> replicate path
  // hands off through Autobase and Hypercore before anything reaches a socket,
  // so a zero reading immediately after the append usually means "not yet",
  // not "done".
  await new Promise(r => setTimeout(r, RESET_DRAIN_FLOOR_MS))

  while (Date.now() - started < RESET_DRAIN_MAX_MS) {
    if (pending() === 0) break
    await new Promise(r => setTimeout(r, 100))
  }
  const left = pending()
  console.log('[reset] outbound drain finished after ' + (Date.now() - started) + 'ms' +
    (left > 0 ? ' with ' + left + ' byte(s) still buffered' : ''))
}

// Drop every module-level cache that outlived the DB, so nothing from the old
// install can leak into the new one. shutdown() already clears `bases` and
// `pendingMemberLeaves` and stops the sync tick; everything else is here.
//
// Missing one is not cosmetic. A stale entry in `notifiedMemberJoins` would
// suppress real notifications for the new install, and a stale `_writerProofs`
// entry would have the new identity trusting a proof it never made.
function resetInMemoryState () {
  for (const t of _syncEmitTimers.values()) { try { clearTimeout(t) } catch (e) {} }
  _syncEmitTimers.clear()
  _syncEmitPending.clear()
  migratedGroups.clear()
  _writerProofs.clear()
  _nativePending.clear()
  _pairScanMuxes.clear()
  pendingWriterAnnouncements.clear()
  activeChannels.clear()
  introduceOn.clear()
  activeChannelPubkeys.clear()
  seedEnrollChannels.clear()
  pendingGroupDeletes.clear()
  notifiedMemberJoins.clear()
  notifiedRsvps.clear()
  _joinInFlight.clear()
  _pairChannels.clear()

  // Timer-bearing maps: clear the handle before dropping the entry, or the
  // callback still fires against the new install.
  for (const t of recentSeriesNotifs.values()) { try { clearTimeout(t) } catch (e) {} }
  recentSeriesNotifs.clear()
  for (const t of recentDeleteNotifs.values()) { try { clearTimeout(t) } catch (e) {} }
  recentDeleteNotifs.clear()
  for (const t of recentPutNotifs.values()) { try { clearTimeout(t) } catch (e) {} }
  recentPutNotifs.clear()
  for (const v of rsvpCoalesce.values()) { try { clearTimeout(v?.timeout) } catch (e) {} }
  rsvpCoalesce.clear()
  for (const t of _joinWatchdogs.values()) { try { clearTimeout(t) } catch (e) {} }
  _joinWatchdogs.clear()

  if (_pairScan?.timer) { try { clearTimeout(_pairScan.timer) } catch (e) {} }
  _pairScan = null
  _pairSession = null
  if (_widgetRefreshTimer) { try { clearTimeout(_widgetRefreshTimer) } catch (e) {} }
  _widgetRefreshTimer = null
  if (_widgetMidnightTimer) { try { clearTimeout(_widgetMidnightTimer) } catch (e) {} }
  _widgetMidnightTimer = null
  _lastConsolidationTs = 0
  _consolidating = false
  _consolidationPending = false
  _relayOffers = 0
  resetRelayStats()
  _lastConflictAt = 0
  rebuildBusy = false
}

// ── Storage retention (TODO #112; backport of @peerloom/core engine.retain) ──
// Prune old blocks from each base's input (writer) cores to bound append-only
// growth. For each other writer we clear [KEEP_FIRST, consumed - keepRecent): blocks Autobase
// has already consumed into its persisted view, minus a recent buffer. Safe
// because Autobase reloads its persisted view + system on restart (it never
// re-reads these old input blocks), and a lagging/new peer re-downloads from a
// peer or fast-forwards. clear() keeps each core's Merkle tree intact so it
// stays valid (unlike core.purge(), which is broken on this stack); physical
// disk frees as RocksDB compacts. Conservative + best-effort, local-only, no
// wire change. Removes the disk-bloat reason for routine group rekeys.
const RETENTION_INTERVAL_MS = 30 * 60 * 1000
const RETENTION_KEEP_RECENT = 256
// A device that joins later starts reading here (TODO #233).
const RETENTION_KEEP_FIRST = 32
let _retentionTimer = null

// A new device reads the creator's log from the start. If those blocks are gone
// (TODO #255), the end of the log also says where the signed checkpoint is.
function findCheckpointFromEnd (base) {
  base.ready().then(async () => {
    if (base._applyState?.localCheckpoint?.digest?.lost) { console.log('[checkpoint] writing it again'); await base.append(null) }
  }).catch(() => {})
  const timer = setInterval(async () => {
    if (base.closing || (base.opened && base.core.length > 0)) return clearInterval(timer)
    if (!base.opened) return
    try {
      const core = [...base.activeWriters].find(w => b4a.equals(w.core.key, base.key))?.core
      if (!core?.length || core === base.local) return
      const last = await core.get(core.length - 1, { timeout: 4000 })
      const at = core.length - 1 - (last?.digest?.pointer ?? NaN)
      const digest = last?.digest?.pointer === 0 ? last.digest : at >= 0 ? (await core.get(at, { timeout: 4000 }))?.digest : null
      if (digest?.key && base.core.length === 0) { console.log('[checkpoint] from the end of the log'); base._queueStaticFastForward(digest.key) }
    } catch (e) {}
  }, 5000)
  if (typeof timer.unref === 'function') timer.unref()
}

async function retainBase (base, keepRecent = RETENTION_KEEP_RECENT) {
  if (!base) return 0
  try { await base.update() } catch (e) { /* best-effort */ }
  // A device that needs the old blocks gets a signed checkpoint instead. While
  // signing is stuck there is none, so they have to stay.
  const view = base.view?.core
  if (view && view.length - view.signedLength > keepRecent) return 0
  let cleared = 0
  const writers = []
  try { for (const w of (base.activeWriters || base.writers || [])) if (w && w.core) writers.push(w) } catch (e) {}
  for (const w of writers) {
    const consumed = typeof w.length === 'number' ? w.length : 0
    const upto = consumed - keepRecent
    // Never this device's own log. Nobody else is sure to have it, and without it
    // the base does not open again (as in @peerloom/core).
    if (w.core === base.local || b4a.equals(w.core.key, base.local.key)) continue
    if (upto <= RETENTION_KEEP_FIRST) continue
    try { await w.core.clear(RETENTION_KEEP_FIRST, upto); cleared += upto - RETENTION_KEEP_FIRST } catch (e) { /* best-effort per writer */ }
  }
  return cleared
}

// Sweep retention across every mounted group base + the personal base. Serial +
// best-effort so a slow/failing base never blocks the others.
async function retentionSweep () {
  let cleared = 0
  for (const [, base] of bases) { try { cleared += await retainBase(base) } catch (e) {} }
  if (personalBase) { try { cleared += await retainBase(personalBase) } catch (e) {} }
  console.log('[retention] sweep done:', cleared, 'old blocks cleared across', bases.size, 'groups + personal')
  return cleared
}

// Auto retention: an initial settle sweep, then on a fixed interval. Unref'd so
// it never keeps the worklet alive on its own. Idempotent.
function startRetention () {
  if (_retentionTimer) return
  const initial = setTimeout(() => { retentionSweep().catch(() => {}) }, Math.min(RETENTION_INTERVAL_MS, 15000))
  if (initial && typeof initial.unref === 'function') initial.unref()
  _retentionTimer = setInterval(() => { retentionSweep().catch(() => {}) }, RETENTION_INTERVAL_MS)
  if (_retentionTimer && typeof _retentionTimer.unref === 'function') _retentionTimer.unref()
}

let _initPromise = null
async function init (dir, opts = {}, attempt = 0) {
  // Backwards-compat: older RN shells may pass attempt as the second arg.
  if (typeof opts === 'number') { attempt = opts; opts = {} }
  if (opts && typeof opts.platform === 'string') _platform = opts.platform
  if (opts && typeof opts.deviceName === 'string') _deviceName = opts.deviceName
  // Prevent concurrent init calls — wait for any in-progress init to finish
  if (_initPromise && attempt === 0) {
    console.log('Init already in progress, waiting...')
    await _initPromise
    if (!_stopping) return
  }
  if (_stopping && attempt === 0) await _stopping
  // If already initialized, shut down first to release DB locks cleanly
  if (db) {
    console.log('Re-init requested, shutting down first...')
    await shutdown()
  }
  _initPromise = _doInit(dir, attempt)
  try { await _initPromise } finally { _initPromise = null }
}
async function _doInit (dir, attempt = 0) {
  // Held outside the try so a failed attempt can hand the lock back. `db` and
  // `store` are module-level already; this one was a local const, so a throw in
  // core.ready() used to leak it with no reference left to close it — and every
  // retry leaked another.
  let core = null
  try {
    dataDir = dir
    installFaultHandlers()
    // Phones keep their own log file (TODO #152); the desktop app keeps one
    // for the whole process already.
    if (!_logRing && typeof Bare !== 'undefined' && _platform !== 'desktop') {
      try { _logRing = startLogRing(require('bare-fs'), dataDir + '/logs') } catch (e) {}
    }
    console.log('Init DB at', dataDir)

    // Main local DB
    core = new Hypercore(dataDir + '/core', { valueEncoding: 'json' })
    await core.ready()
    db = new Hyperbee(core, { keyEncoding: 'utf-8', valueEncoding: 'json' })
    await db.ready()
    saveLocalDbOnWrite(core)

    // Corestore for Autobase groups
    store = new Corestore(dataDir + '/store')
    await store.ready()
    startStoreFlushCadence()

    // The off-LAN relay privacy toggle (TODO #130). Read before the swarm exists
    // so the very first dial already honours it.
    await loadUseRelaySetting()

    // Hyperswarm.
    //
    // relayThrough is a FUNCTION, not a static key, so the toggle is read LIVE on
    // every outbound connect and a change needs no reconnect. It is direct-first:
    // null on the normal attempt, the relay key only once Hyperswarm has set
    // force=true after a HOLEPUNCH_ABORTED for that peer (TODO #130). With the
    // toggle off, or no relay key baked, it always returns null — a pure no-op.
    swarm = new Hyperswarm({
      relayThrough: (force, s) => {
        const key = relayThroughFor({
          force,
          randomized: !!(s && s.dht && s.dht.randomized),
          useRelay: _useRelay,
          relayKey: RELAY_PUBLIC_KEY
        })
        if (key) {
          _relayOffers++
          console.log('[relay] offering relay for this dial (force=' + !!force +
            ', randomized=' + !!(s && s.dht && s.dht.randomized) + '), offers=' + _relayOffers)
        }
        return key
      }
    })
    // Hyperswarm only switches a peer to the relay after three punch errors, and
    // hyperdht ends direct dials in many more ways (CANNOT_HOLEPUNCH,
    // HOLEPUNCH_PROBE_TIMEOUT, a timeout mid-probe...). After those it dials
    // direct forever and two phones on mobile data never sync. relayingDht
    // switches a peer after any direct dial that never opened (see
    // src/lib/relay.js). The server Hyperswarm already created keeps the raw DHT,
    // which is fine: only outbound dials pick a relay. Seeder dials (plsDht) and
    // blind peering reuse this same wrapped DHT.
    swarm.dht = relayingDht(swarm.dht, { useRelay: () => _useRelay, relayKey: RELAY_PUBLIC_KEY })

    swarm.on('connection', async (conn, info) => {

      // Let Corestore set up replication first — this creates the protocol
      // stream and installs a Protomux muxer at stream.noiseStream.userData
      const stream = store.replicate(conn)
      _wakeup.addStream(stream)

      // The other side may open its channels before ours exist, and Protomux
      // then refuses them for the life of the connection: data syncs, but a new
      // member's request for write access never arrives (TODO #215). So have it
      // wait until ours are open.
      let channelsOpened, reopenPairChannel, reopenAnnounceChannel
      const channelsOpen = new Promise(resolve => { channelsOpened = resolve })
      stream.on('close', channelsOpened)
      for (const [protocol, id] of [
        ['pearcal/seeder-hello', 'pearcal-seeder-hello-v1'],
        ['pearcal/writer-announce', 'pearcal-writer-announce-v1'],
        [PAIR_CHANNEL_PROTO, PAIR_CHANNEL_ID],
      ]) {
        stream.noiseStream.userData?.pair({ protocol, id: Buffer.from(id) }, async () => {
          await channelsOpen
          // 1.0.65 and older do not wait: they refuse ours when it comes before
          // theirs exists. Theirs has arrived now, so open ours again (TODO #230, #231).
          if (protocol === PAIR_CHANNEL_PROTO) reopenPairChannel?.()
          if (protocol === 'pearcal/writer-announce') reopenAnnounceChannel?.()
        })
      }

      // Handle stream/conn errors silently — Hyperswarm will reconnect
      stream.on('error', e => console.warn('[REPL] stream error:', e.message))
      conn.on('error', e => console.warn('[REPL] conn error:', e.message))

      // On close, trigger Hyperswarm flush so it reconnects promptly
      stream.on('close', () => {
        if (swarm) swarm.flush().catch(() => {})
      })

      // Wait for the noise handshake to complete so the muxer is ready
      try {
        await stream.noiseStream.opened
      } catch (e) {
        console.warn('[HANDSHAKE] stream closed before open:', e?.message)
        return
      }

      const mux = stream.noiseStream.userData
      if (!mux) {
        console.error('[HANDSHAKE] no muxer found')
        return
      }

      // Seeder QR pairing: track this mux + its authenticated remote pubkey so an
      // in-flight scan can push the seed bundle to the matching seeder.
      const _remotePubkeyHex = info?.publicKey ? b4a.toString(info.publicKey, 'hex')
        : (stream.noiseStream.remotePublicKey ? b4a.toString(stream.noiseStream.remotePublicKey, 'hex') : null)
      if (_remotePubkeyHex) {
        _pairScanMuxes.set(mux, _remotePubkeyHex)
        stream.on('close', () => _pairScanMuxes.delete(mux))
        _maybeSetupPairScanChannel(mux, _remotePubkeyHex)
      }

      // Seeder self-announce: an always-on blind peer opens this channel on every
      // group connection and sends its nickname. Its identity pubkey IS this
      // stream's authenticated remote pubkey, so we record it as a blind peer
      // WITHOUT trusting the message — the connection proves who it is. This is
      // how a seeder enrolled via a pasted /seed invite (never met at pair time)
      // still shows up in the Blind Peer list, and how a seeder becomes visible
      // to EVERY member that connects to it. Members never send here.
      // Wrapped defensively: a throw from createChannel/open here would become an
      // unhandled rejection in this async connection handler, which BareKit
      // aborts the whole app for on iOS.
      if (_remotePubkeyHex) {
        try {
          const helloChannel = mux.createChannel({
            protocol: 'pearcal/seeder-hello',
            id: Buffer.from('pearcal-seeder-hello-v1'),
            onopen () {},
            onclose () {},
          })
          if (helloChannel) {
            helloChannel.addMessage({
              onmessage: async function (buf) {
                try {
                  const hello = JSON.parse(buf.toString()) || {}
                  // Don't resurrect a seeder the user explicitly removed (Phase 2).
                  // Removal leaves the connection live for a beat, so a trailing
                  // hello would re-add the follow row. The removal tombstone gates
                  // that; an explicit re-admit (QR pair / auto-follow) clears it.
                  const removed = await db.get('seederRemoved:' + _remotePubkeyHex).catch(() => null)
                  if (removed?.value) return
                  const helloName = (typeof hello.nickname === 'string' && hello.nickname)
                    ? hello.nickname.slice(0, 64) : null
                  const groupCount = Number.isInteger(hello.groupCount) ? hello.groupCount : null
                  const existing = await db.get('seederFollow:' + _remotePubkeyHex).catch(() => null)
                  // The hello carries the seeder's OWN advertised name → `seederName`.
                  // A member's local rename lives in `nickname` and is never touched
                  // here, so the hello can't clobber it (namable seeders, local-only).
                  const nextSeederName = helloName || existing?.value?.seederName || null
                  const nextGroupCount = groupCount ?? existing?.value?.groupCount ?? 0
                  const override = existing?.value?.nickname ?? null
                  await db.put('seederFollow:' + _remotePubkeyHex, {
                    pubkey: _remotePubkeyHex,
                    nickname: override,
                    seederName: nextSeederName,
                    groupCount: nextGroupCount,
                    since: existing?.value?.since ?? existing?.value?.addedAt ?? Date.now(),
                    via: existing?.value?.via ?? 'group-announce',
                    // Preserve any explicit auto-follow choice; a hello never
                    // grants it (default off for hello-recorded seeders).
                    autoFollow: existing?.value?.autoFollow ?? false,
                  })
                  // Live-refresh the blind-peer list only when the DISPLAYED name or
                  // count changed — the seeder re-sends this hello when its enrolled
                  // count changes (#116 facet #2), and on every reconnect where
                  // nothing changed (skip those). The self-name only shows when there
                  // is no local override, so compare the resolved display name.
                  const isNew = !existing?.value
                  const prevDisplay = resolveSeederDisplayName({ override, seederName: existing?.value?.seederName ?? null })
                  const nextDisplay = resolveSeederDisplayName({ override, seederName: nextSeederName })
                  if (isNew || existing.value.groupCount !== nextGroupCount || prevDisplay !== nextDisplay) {
                    _emitBlindPeersChanged()
                  }
                } catch {}
              }
            })
            helloChannel.open()
          }
        } catch {}
      }

      // Live seed-enroll (#116 facet #3): push /seed invites for groups created
      // after an auto-follow seeder was admitted, so it mounts them over THIS
      // existing connection (Hyperswarm dedupes per-peer, so a second shared
      // topic opens no new stream and the writer-announce onopen loop below never
      // re-fires). Gated on autoFollow inside the push helpers — a mere
      // hello-recorded peer is never auto-pushed. Wrapped defensively: a throw
      // here would surface as an unhandled rejection and abort the app on iOS.
      if (_remotePubkeyHex) {
        try {
          let enrollMsg = null
          const enrollChannel = mux.createChannel({
            protocol: SEED_ENROLL_PROTOCOL,
            id: SEED_ENROLL_ID,
            onopen () {
              seedEnrollChannels.set(_remotePubkeyHex, enrollMsg)
              // If this peer is already an auto-follow seeder, seed it with every
              // group now (idempotent on the seeder side).
              pushAllGroupsToSeeder(_remotePubkeyHex).catch(() => {})
              // Durable revocation (Phase 2): replay a leave for any group this
              // seeder was revoked from. Ungated by auto-follow — a revoked seeder
              // has no local follow row — so ANY trusted member connecting enforces
              // the leave even if the original revoker is offline.
              _replaySeederLeaves(_remotePubkeyHex, mux).catch(() => {})
            },
            onclose () {
              if (seedEnrollChannels.get(_remotePubkeyHex) === enrollMsg) {
                seedEnrollChannels.delete(_remotePubkeyHex)
              }
            },
          })
          if (enrollChannel) {
            enrollMsg = enrollChannel.addMessage({
              onmessage: async function (buf) {
                // Seeder ack: it just mounted these groups. Re-announce their
                // writer cores over the open connection so it learns them (#116
                // facet #1) instead of waiting for the periodic safety net.
                try {
                  // Revocation ack (Phase 2): the seeder left these groups. The
                  // tombstone is permanent + replay is idempotent, so there's
                  // nothing to clear — just log for observability.
                  const left = parseSeedLeaveAck(buf)
                  if (left.length) console.log('[seed-enroll] seeder left', left.length, 'revoked group(s):', left.join(', '))
                  const enrolled = parseSeedEnrollAck(buf)
                  if (!enrolled.length) return
                  const _p = await getProfile().catch(() => null)
                  for (const groupId of enrolled) {
                    const base = bases.get(groupId)
                    if (!base?.local?.key) continue
                    const wk = b4a.toString(base.local.key, 'hex')
                    sendToGroup(groupId, await buildWriterAnnounce(groupId, wk, _p?.id))
                  }
                } catch (e) {}
              },
            })
            enrollChannel.open()
          }
        } catch (e) {}
      }

      // Open a dedicated Protomux channel for writer key exchange
      // Per-connection dedup set — scoped here so both onopen and onmessage can access it
      const connSeenWriters = new Set()
      // Writers that announced on THIS connection, for the signer policy's
      // "online right now" test. Released when the connection closes.
      const connLiveWriters = new Set()
      stream.on('close', () => releaseLiveWriters(connLiveWriters))
      let channelClosed = false
      const introduced = new Set()
      // Once this peer proved that it has the calendar too: our writer key, and
      // what it may have missed about it.
      const introduce = async (groupId) => {
        if (introduced.has(groupId)) return
        introduced.add(groupId)
        const base = bases.get(groupId)
        if (base?.local?.key) {
          const profile = await getProfile().catch(() => null)
          const announce = await buildWriterAnnounce(groupId, b4a.toString(base.local.key, 'hex'), profile?.id)
          if (channelClosed) return
          try { msg.send(announce) } catch (e) {}
        }
        if (pendingGroupDeletes.has(groupId)) {
          try { msg.send(Buffer.from(JSON.stringify({ groupDeleted: groupId }))) } catch(e) {}
        }
        // Send any pending member leaves to this new peer and clear from DB after sending
        for (const key of pendingMemberLeaves) {
          if (channelClosed) return
          try {
            const { groupId: leftId, memberId } = JSON.parse(key)
            if (leftId !== groupId) continue
            msg.send(await memberLeftNotice(groupId, memberId, mux))
            pendingMemberLeaves.delete(key)
            const leaveRow = (await db.get('pendingLeave:' + groupId + ':' + memberId).catch(() => null))?.value || null
            db.del('pendingLeave:' + groupId + ':' + memberId).catch(() => {})
            // Leave the temporary swarm rejoin now that delivery is done.
            // Same topic choice as the startup rejoin (rejoinPendingLeaves).
            if (!bases.has(groupId)) {
              const leaveEntry = await db.get('pendingLeaveKey:' + groupId).catch(() => null)
              const topicHex = pendingLeaveTopicHex(leaveRow || {}, leaveEntry?.value)
              if (topicHex) swarm.leave(b4a.from(topicHex, 'hex')).catch(() => {})
              db.del('pendingLeaveKey:' + groupId).catch(() => {})
              await sharedCalendars.unwatch(groupId)
            }
          } catch(e) {}
        }
        // #156: replay an active owner-signed migration marker so straggler
        // members on a quorum-dead group still auto-adopt.
        const moved = (await db.get('migrationMarker:' + groupId).catch(() => null))?.value
        if (!moved?.marker) return
        if (moved.createdAt && (Date.now() - moved.createdAt) > MIGRATION_GRACE_MS) {
          db.del('migrationMarker:' + groupId).catch(() => {})
          return
        }
        try { msg.send(b4a.from(JSON.stringify({ groupMigration: moved.marker }))) } catch (e) {}
      }
      const channelOptions = {
        protocol: 'pearcal/writer-announce',
        id: Buffer.from('pearcal-writer-announce-v1'),
        async onopen () {
          try {
            // Process any blocks that replicated before onopen fired (race fix for late joiners).
            // Live updates are handled by Autobase's internal core.on('append') hook plus the
            // periodic startRealtimeSyncTick() safety net.
            for (const [, base] of bases) {
              base.update().catch(e => console.warn('[REPL] initial update error:', e.message))
            }

            introduced.clear()
            introduceOn.set(mux, introduce)
            activeChannels.set(msg, mux)
            _channelWriters.set(msg, connLiveWriters)
            if (_remotePubkeyHex) activeChannelPubkeys.set(msg, _remotePubkeyHex)
            for (const groupId of sharedCalendars.of(mux)) await introduce(groupId)
          } catch (e) {
            console.warn('[WRITER-ANNOUNCE] onopen error:', e?.message)
          }
        },
        onclose () {
          channelClosed = true
          introduceOn.delete(mux)
          activeChannels.delete(msg)
          _channelWriters.delete(msg)
          activeChannelPubkeys.delete(msg)
        }
      }
      let channel = mux.createChannel(channelOptions)

      if (!channel) {
        return
      }

      // Single message type: JSON buffer
      const messageOptions = {
        onmessage: async function (buf) {
          try {
            const parsed = JSON.parse(buf.toString())
            // Who this peer sees online, for groups we share (liveness.js).
            // Builds before this one fall through to the announce path and
            // park one empty entry in pendingWriterAnnouncements, harmlessly.
            if (parsed.liveSeen) { receiveLiveSeen(parsed.liveSeen); return }
            // #156: owner-signed migration marker delivered over the control
            // channel so members can adopt a reset even when oldBase lost quorum.
            if (parsed.groupMigration) {
              const m = parsed.groupMigration
              const oldId = m?.oldGroupId
              if (oldId) {
                try {
                  const localNode = await db.get(NS.groups + oldId).catch(() => null)
                  const localGroup = localNode?.value
                  if (localGroup && verifyMigrationMarker(m, {
                    expectedOwnerId: localGroup.ownerId,
                    expectedOldGroupId: oldId,
                  })) {
                    migratedGroups.add(oldId)
                    await adoptGroupMigration(oldId, m)
                  } else if (localGroup) {
                    console.warn('[REKEY] ignoring unverified control-channel migration marker for', oldId)
                  }
                } catch (e) {
                  console.warn('[REKEY] control-channel migration error:', e?.message)
                }
              }
              return
            }
            // Handle member left broadcast from non-owner
            if (parsed.memberLeft) {
              const { memberLeft: memberId, groupId } = parsed
              try {
                const group = await getGroup(groupId)
                const profile = await getProfile()
                // If we are the removed member, treat as group deletion
                if (profile && memberId === profile.id) {
                  leaveIfRemoved(groupId, { event: 'groupDeleted' }).catch(e => console.warn('[removal]', e?.message))
                  return
                }
                if (group && profile && group.ownerId === profile.id) {
                  const leavingMember = (group.members ?? []).find(m => m.id === memberId)
                  // Already processed — member is no longer in the group
                  if (!leavingMember) {
                    await db.del('pendingLeave:' + groupId + ':' + memberId).catch(() => {})
                    return
                  }
                  const authors = await authorsOf(groupId)
                  const signer = parsed.sig ? leaveSigner(parsed, mux.stream.handshakeHash) : null
                  const theirs = signer && ownsMemberId(memberId, signer, {
                    oldProven: parsed.old?.id === memberId && ownsOldId(parsed.old, signer),
                    listed: leavingMember, authors,
                  })
                  // Members on older versions do not sign it.
                  if (!theirs && (parsed.sig || hasProof(memberId, authors))) {
                    console.warn('[MEMBER_LEFT] not from this member, ignoring:', groupId)
                    return
                  }
                  const updated = {
                    ...group,
                    members: (group.members ?? []).filter(m => m.id !== memberId),
                    updatedAt: Date.now()
                  }
                  await putGroup(updated)
                  // Clear writer announcements for this group so the member can rejoin cleanly
                  pendingWriterAnnouncements.delete(groupId)
                  // Remove persisted pending leave now that it's been processed
                  await db.del('pendingLeave:' + groupId + ':' + memberId).catch(() => {})
                  // Notify owner that member left
                  const leavingName = leavingMember?.nickname || leavingMember?.name || 'Someone'
                  send({ type: 'event', event: 'syncNotify', data: {
                    title: leavingName + ' left ' + (group.name || 'your group'),
                    body: 'Tap to view the group',
                    tab: 'groups'
                  }})
                  // Rebroadcast so other members see the updated list
                  const base = bases.get(groupId)
                  if (base) await appendGroupWithAvatarSplit(base, updated)
                  emitSync(groupId, { groupChanged: true })
                }
              } catch(e) { console.error('[MEMBER_LEFT] error:', e.message) }
              return
            }
            // Handle pending-approval message — owner queued our rejoin for review.
            // Persist so the banner survives restarts; cleared when the owner
            // approves (next group update arrives with us in members[]) or denies
            // (triggers the blocked path above).
            if (parsed.pendingApproval) {
              const gid = parsed.groupId
              if (gid) {
                await db.put('pendingApproval:' + gid, { ts: Date.now() }).catch(() => {})
                send({ type: 'event', event: 'pendingApproval', data: gid })
              }
              return
            }
            // Handle blocked message — owner rejected our writer key (we were removed)
            if (parsed.blocked) {
              leaveIfRemoved(parsed.groupId, { ownerName: parsed.ownerName, event: 'inviteBlocked' })
                .catch(e => console.warn('[removal]', e?.message))
              return
            }
            // Handle admission rejection — the owner (or any member) refused our
            // writer-announce, so this join can never complete. Owners have sent
            // this since v1.0.32 but NOTHING consumed it, so a refused joiner sat
            // on the "Inviter" placeholder forever with no error, no spinner and
            // no timeout (TODO #119). Surface it and clean up the half-joined
            // stub. Only a stub: a calendar this device already takes part in stays.
            if (parsed.rejected) {
              const gid = parsed.groupId
              const rejGroup = gid ? await getGroup(gid).catch(() => null) : null
              if (isUnfinishedJoin({
                group: rejGroup,
                writable: !!bases.get(gid)?.writable,
                announced: !!(await db.get('selfBroadcasted:' + gid).catch(() => null)),
              })) {
                const rejName = rejGroup?.name || 'that group'
                const reason = parsed.rejected === 'missing_identity_proof'
                  ? 'This device could not prove its identity to the group. Update PearCal on both devices, then ask for a fresh invite.'
                  : 'The group refused this device. Ask for a fresh invite link.'
                send({ type: 'event', event: 'syncNotify', data: {
                  title: 'Could not join ' + rejName,
                  body: reason,
                  tab: 'groups',
                }})
                await deleteGroup(gid).catch(() => {})
                await leaveGroup(gid).catch(() => {})
                send({ type: 'event', event: 'joinFailed', data: { groupId: gid, reason: parsed.rejected, message: reason } })
              }
              return
            }
            // Handle group delete broadcast from owner
            if (parsed.groupDeleted) {
              const gid = parsed.groupDeleted
              // Fix (TODO #117 d): `groupDeleted` is UNAUTHENTICATED plaintext —
              // any connected peer could forge it to purge our group. Honor it
              // ONLY if the authoritative view carries the owner-authored
              // `deleted` tombstone (apply() sets it after verifying the op's
              // node.from.key is the owner's writer). A genuine deletion already
              // applies via that base op regardless of this message; this path
              // just lets a corroborated peer tear its now-open base down
              // promptly (safe here — outside the group-base apply loop).
              const _base = bases.get(gid)
              let _honor = false
              if (_base) {
                try {
                  await _base.update()
                  _honor = shouldHonorGroupDeleted({ viewGroup: await groupInUse(gid, _base.view) })
                } catch (e) { _honor = false }
              }
              if (!_honor) {
                console.warn('[groupDeleted] ignoring unauthenticated delete for', gid, '— no owner-authored deletion in the authoritative view')
                return
              }
              await deleteGroup(gid)
              await leaveGroup(gid)
              send({ type: 'event', event: 'groupDeleted', data: gid })
              return
            }
            const { groupId, writerKey } = parsed

            // Identity proof verification (Phase 1 — tolerate missing proofs).
            // If the payload carries { identityPublicKey, proof }, verify the
            // proof binds writerKey to that identity. On success, index the
            // binding locally and (if we're the owner) stamp it onto the member
            // record. On failure, log and drop — a bogus proof is a worse
            // signal than a missing one.
            let verifiedIdentityHex = null
            // Whether the member id in it belongs to that identity.
            let ownMemberId = false
            if (groupId && writerKey && parsed.proof && parsed.identityPublicKey) {
              try {
                const proofBuf = b4a.from(parsed.proof, 'hex')
                const writerKeyBuf = b4a.from(writerKey, 'hex')
                const result = IdentityKey.verify(proofBuf, null, { expectedDevice: writerKeyBuf })
                if (!result) {
                  console.warn('[identity] writer-announce proof FAILED for group', groupId, 'writer', writerKey.slice(0, 12) + '…')
                  return
                }
                const recoveredHex = b4a.toString(result.identityPublicKey, 'hex')
                if (recoveredHex !== parsed.identityPublicKey) {
                  console.warn('[identity] proof identity mismatch: payload', parsed.identityPublicKey.slice(0, 12) + '…', 'recovered', recoveredHex.slice(0, 12) + '…')
                  return
                }
                verifiedIdentityHex = recoveredHex
                await saveAuthor(groupId, writerKey, { ids: [verifiedIdentityHex] })
                const listed = (await getGroup(groupId))?.members?.find(m => m.id === parsed.memberId)
                ownMemberId = ownsMemberId(parsed.memberId, verifiedIdentityHex, {
                  oldProven: parsed.old?.id === parsed.memberId && ownsOldId(parsed.old, verifiedIdentityHex),
                  listed, authors: await authorsOf(groupId),
                })
                if (!ownMemberId) console.warn('[identity] introduced under a member id that is not theirs:', groupId)
                await db.put('writerIdentity:' + groupId + ':' + writerKey, {
                  identityPublicKey: verifiedIdentityHex,
                  memberId: parsed.memberId ?? null,
                  ts: Date.now(),
                }).catch(() => {})
                // Phase 5: if this identity has been kicked, block the
                // freshly-announced writerKey so any incoming addWriter op for
                // it dies at the apply gate even if the apply-time
                // writerIdentity lookup races ahead of this binding write.
                const idBlocked = await db.get('blockedIdentity:' + groupId + ':' + verifiedIdentityHex).catch(() => null)
                if (idBlocked) {
                  await db.put('blockedWriter:' + groupId + ':' + writerKey, {
                    memberId: parsed.memberId ?? null,
                    identityPublicKey: verifiedIdentityHex,
                    ts: Date.now(),
                  }).catch(() => {})
                  console.log('[identity] writer-announce from blocked identity, blocking writerKey', writerKey.slice(0, 12) + '…')
                }
              } catch (e) {
                console.warn('[identity] verify threw for group', groupId, e.message)
                return
              }
            }

            // Owner-side: if we verified the identity and the announcing peer
            // is already in our members list, stamp identityPublicKey onto
            // their record and rebroadcast the group so all peers converge.
            // Additive patch — we never overwrite a matching value.
            if (ownMemberId) {
              try {
                const ownerProfile = await getProfile().catch(() => null)
                const g = await getGroup(groupId).catch(() => null)
                if (g && ownerProfile && g.ownerId === ownerProfile.id) {
                  const members = g.members ?? []
                  const idx = members.findIndex(m => m.id === parsed.memberId)
                  if (idx !== -1 && members[idx].identityPublicKey !== verifiedIdentityHex) {
                    const updatedMembers = members.map((m, i) =>
                      i === idx ? { ...m, identityPublicKey: verifiedIdentityHex } : m
                    )
                    const updated = { ...g, members: updatedMembers, updatedAt: Date.now() }
                    await putGroup(updated).catch(() => {})
                    // #207: send only the patched member, as a merge. A full
                    // list from this device's copy could drop newer members.
                    // The owner's own entry cannot go out as a merge, so it
                    // stays local.
                    const b = bases.get(groupId)
                    const rec = memberMergeRecord(updated, [updatedMembers[idx]])
                    if (b && rec) await appendGroupWithAvatarSplit(b, rec).catch(() => {})
                    console.log('[identity] stamped identityPublicKey on member', parsed.memberId, 'in', groupId)
                  }
                }
              } catch (e) {
                console.warn('[identity] member-stamp failed for', groupId, e.message)
              }
            }

            // Record this writer in our durable index regardless of role.
            // Audit and migrated-group purge use knownWriter to identify peer
            // writer cores; without this, non-owners' audits would see them
            // as orphans and a sweep would purge live data.
            if (groupId && writerKey) {
              const existingKnown = await db.get('knownWriter:' + groupId + ':' + writerKey).catch(() => null)
              if (!existingKnown?.value) {
                await db.put('knownWriter:' + groupId + ':' + writerKey, { ts: Date.now(), granted: false }).catch(() => {})
              }
              // Remember what version this DEVICE is running (#159 rollout gate).
              // Absent `v` means a peer from before this release, recorded as 1
              // rather than left unknown, so "never met them" and "on old code"
              // stay distinguishable.
              //
              // Keyed by writerKey, i.e. per DEVICE, not per member — and that
              // distinction is load-bearing. An earlier version keyed this by
              // memberId, so for a member with a phone and a desktop the LAST
              // announce won. If their updated phone announced after their stale
              // desktop, the member read as up to date while a device of theirs
              // still applied ops the old way — which is precisely the fork this
              // gate exists to prevent, and it would have opened the gate early.
              // rolloutStatusFor takes the MINIMUM across a member's devices.
              const _v = Number.isFinite(Number(parsed.v)) ? Number(parsed.v) : 1
              const _dvKey = 'deviceVersion:' + groupId + ':' + writerKey
              const _prevDv = await db.get(_dvKey).catch(() => null)
              // firstSeen feeds the signer policy's stability window
              // (indexerPolicy.js). Kept across announces; records from before
              // this field start their window now, which only delays.
              await db.put(_dvKey, {
                v: _v, memberId: parsed.memberId ?? null, ts: Date.now(),
                firstSeen: _prevDv?.value?.firstSeen ?? Date.now(),
              }).catch(() => {})
              markWriterLive(groupId, writerKey, connLiveWriters)
            }

            const base = bases.get(groupId)
            if (base) {
              Promise.all([getProfile(), getGroup(groupId)]).then(async ([profile, group]) => {
                const isOwner = group && group.ownerId === profile.id
                const isMember = group && (group.members ?? []).some(m => m.id === profile.id)
                // Only group participants (owner or current members) can make
                // admission decisions on behalf of the group.
                if (!isOwner && !isMember) return
                const connKey = groupId + ':' + writerKey
                if (connSeenWriters.has(connKey)) return
                connSeenWriters.add(connKey)
                // Still track globally to handle duplicate announcements from same peer
                const _pendingSet = pendingWriterAnnouncements.get(groupId) || new Set()
                _pendingSet.add(writerKey)
                pendingWriterAnnouncements.set(groupId, _pendingSet)
                // Phase 2 admission control. Five cases for a writer-announce:
                //   (A) identity in removedMembers[] → queue for owner approval (OWNER ONLY)
                //   (B) memberId in removedMembers[] (no identity path) → auto-block (OWNER ONLY)
                //   (C) new joiner with no valid identity proof → reject (any member)
                //   (D) identity matches existing member with a different memberId
                //       (legacy profile.id migration) → rebind members[n].id (any member)
                //   (E) otherwise → fall through to the existing addWriter path (any member)
                // Cases A/B stay owner-only: kicks are an authoritative decision only
                // the owner makes. Cases C/D/E can be handled by any member so new
                // joiners (and restored owners) don't have to wait for the owner to
                // come online — Autobase dedupes concurrent addWriter ops.
                const removedMembers = group.removedMembers ?? []
                const activeMembers = group.members ?? []
                const parsed_memberId = parsed.memberId ?? null
                const memberIdInMembers = parsed_memberId && activeMembers.some(m => m.id === parsed_memberId)
                const identityInMembers = verifiedIdentityHex && activeMembers.some(m => m.identityPublicKey === verifiedIdentityHex)
                const removedByMemberId = parsed_memberId ? removedMembers.find(m => (m.id ?? m) === parsed_memberId) : null
                const removedByIdentity = verifiedIdentityHex ? removedMembers.find(m => m.identityPublicKey === verifiedIdentityHex) : null
                // Legacy-tombstone match: pre-Phase 2 kicks left rows with no identityPublicKey
                // and a UUID that no longer matches the returning member's deterministic id.
                // If the joiner's announce carries a profile name that matches a legacy
                // tombstone row, treat it as a rejoin request.
                const announceName = (parsed.name || '').trim().toLowerCase()
                const removedByName = (verifiedIdentityHex && announceName)
                  ? removedMembers.find(m => !m.identityPublicKey && (m.name || '').trim().toLowerCase() === announceName)
                  : null

                // (A) Queue a pendingRejoin for owner decision — valid identity
                // proof from a user previously kicked. Don't block; don't grant.
                // Non-owner peers ignore and let the owner decide when online.
                if ((removedByIdentity || (removedByMemberId && verifiedIdentityHex) || removedByName) && !memberIdInMembers && !identityInMembers) {
                  if (!isOwner) {
                    console.log('[identity] non-owner saw rejoin request for', groupId, '— awaiting owner')
                    return
                  }
                  const match = removedByIdentity || removedByMemberId || removedByName
                  const deniedNode = await db.get('deniedRejoin:' + groupId + ':' + verifiedIdentityHex).catch(() => null)
                  if (deniedNode?.value) {
                    // Owner already denied this identity — fall through to block.
                    await db.put('blockedWriter:' + groupId + ':' + parsed.writerKey, { memberId: parsed_memberId, ts: Date.now() }).catch(() => {})
                    try {
                      const ownerProfile = await getProfile().catch(() => null)
                      msg.send(Buffer.from(JSON.stringify({ blocked: true, groupId, ownerName: ownerProfile?.name || 'The owner' })))
                    } catch(e) {}
                    return
                  }
                  // Send pendingApproval reply FIRST, before any awaits. The joiner's
                  // Hyperswarm connection can be short-lived (LAN roam, background
                  // transition, etc.); if we await db writes before replying the
                  // channel may close and the banner message never arrives.
                  try {
                    msg.send(Buffer.from(JSON.stringify({ pendingApproval: true, groupId })))
                  } catch(e) {}
                  const alreadyPending = await db.get('pendingRejoin:' + groupId + ':' + verifiedIdentityHex).catch(() => null)
                  await db.put('pendingRejoin:' + groupId + ':' + verifiedIdentityHex, {
                    groupId,
                    identityPublicKey: verifiedIdentityHex,
                    memberId: parsed_memberId,
                    writerKey: parsed.writerKey,
                    name: match?.name || null,
                    avatarHash: match?.avatarHash || null,
                    requestedAt: alreadyPending?.value?.requestedAt || Date.now(),
                  }).catch(() => {})
                  send({ type: 'event', event: 'pendingRejoin', data: { groupId, identityPublicKey: verifiedIdentityHex, memberId: parsed_memberId, name: match?.name || null } })
                  if (!alreadyPending?.value) {
                    const groupName = group.name || 'a group'
                    const displayName = match?.name || 'Someone'
                    send({ type: 'event', event: 'syncNotify', data: {
                      title: displayName + ' wants to rejoin ' + groupName,
                      body: 'Tap to approve or deny',
                      tab: 'groups',
                      groupSettingsId: groupId,
                      immediate: true,
                    }})
                  }
                  console.log('[identity] queued pendingRejoin for', groupId, 'identity', verifiedIdentityHex.slice(0, 12) + '…')
                  return
                }

                // (B) Legacy auto-block: memberId matches removedMembers[] and we
                // have no identity to distinguish a post-wipe return from a plain
                // impersonation attempt. Owner-only — only owner writes authoritative blocks.
                if (removedByMemberId && !verifiedIdentityHex) {
                  if (!isOwner) return
                  await db.put('blockedWriter:' + groupId + ':' + parsed.writerKey, { memberId: parsed_memberId, ts: Date.now() }).catch(() => {})
                  try {
                    const ownerProfile = await getProfile().catch(() => null)
                    msg.send(Buffer.from(JSON.stringify({ blocked: true, groupId, ownerName: ownerProfile?.name || 'The owner' })))
                  } catch(e) {}
                  return
                }

                // (C) Enforcement: a brand-new joiner (not in members[] or
                // removedMembers[]) must present a valid identity proof.
                // Existing members without proof (pre-Phase 1 peers) remain
                // accepted so the rollout stays tolerant.
                if (!memberIdInMembers && !identityInMembers && !verifiedIdentityHex) {
                  console.warn('[identity] rejecting proof-less new joiner', parsed_memberId, 'for', groupId)
                  try {
                    msg.send(Buffer.from(JSON.stringify({ rejected: 'missing_identity_proof', groupId })))
                  } catch(e) {}
                  return
                }

                // (D) Identity-match rebind + dedupe. Same identity may appear
                // under >1 memberId (a legacy UUID left over from pre-Phase 1
                // plus a broadcastSelf entry under the restored deterministic
                // id), or under a single legacy id that needs rebinding. Collapse
                // all identity-matched entries into a single record keyed on the
                // announcing memberId, keeping the richest record's fields.
                if (ownMemberId) {
                  const matches = []
                  activeMembers.forEach((m, i) => {
                    if (m.identityPublicKey === verifiedIdentityHex) matches.push(i)
                  })
                  const idxById = activeMembers.findIndex(m => m.id === parsed_memberId)
                  // Dedupe/rebind when identity appears under >1 id, or under a
                  // different id than the announcer. Stamp identity when the
                  // announcer's active entry exists but has no identity recorded
                  // yet — otherwise a later kick strips identity from removedMembers.
                  const needsFix = matches.length > 1
                    || (matches.length === 1 && activeMembers[matches[0]].id !== parsed_memberId)
                    || (matches.length === 0 && idxById >= 0 && !activeMembers[idxById].identityPublicKey
                      // The invite placeholder: the owner's real record is still on its way (TODO #221).
                      && activeMembers[idxById].name !== 'Inviter')
                  if (needsFix) {
                    let keeperIdx
                    if (matches.length > 0) {
                      keeperIdx = matches.reduce((best, i) => {
                        const bScore = JSON.stringify(activeMembers[best] ?? {}).length
                        const iScore = JSON.stringify(activeMembers[i] ?? {}).length
                        return iScore > bScore ? i : best
                      }, matches[0])
                    } else {
                      keeperIdx = idxById
                    }
                    const keeper = {
                      ...activeMembers[keeperIdx],
                      id: parsed_memberId,
                      identityPublicKey: verifiedIdentityHex,
                      // Stamp the announcer's fresh writerKey so the owner-activity
                      // heartbeat (apply()) matches this writer against ownerMember.writerKey
                      // after a restore — otherwise the member record stays bound to
                      // the owner's pre-wipe writerKey and their activity stops resetting
                      // the claim clock.
                      writerKey: parsed.writerKey,
                    }
                    const drop = new Set(matches)
                    drop.add(keeperIdx)
                    const updatedMembers = [
                      ...activeMembers.filter((_, i) => !drop.has(i)),
                      keeper,
                    ]
                    const updated = { ...group, members: updatedMembers, updatedAt: Date.now() }
                    await putGroup(updated).catch(() => {})
                    // #221: a stamp sends only that member, as a merge. This
                    // device's whole list may be behind and would replace
                    // everyone's. Removing a duplicate needs the full list.
                    const rec = matches.length === 0 ? memberMergeRecord(updated, [keeper]) : updated
                    if (rec) await appendGroupWithAvatarSplit(base, rec).catch(() => {})
                    console.log('[identity] stamp/rebind', matches.length, 'existing matches → 1 entry under id', parsed_memberId, 'in', groupId)
                  }
                }
                // Skip addWriter + rebroadcast if this writer was already granted (persisted across restarts)
                const knownWriterKey = 'knownWriter:' + groupId + ':' + writerKey
                const alreadyGranted = await db.get(knownWriterKey).catch(() => null)
                if (alreadyGranted?.value?.granted === true) {
                  console.log('[ADDWRITER] writer already known, skipping:', writerKey.slice(0, 16), 'for group:', groupId)
                  return
                }
                console.log('[ADDWRITER] granting write to:', writerKey, 'for group:', groupId, 'as', isOwner ? 'owner' : 'member')
                grantGroupWriter(base, groupId, writerKey, 'writer-announce')
                  .then(async (ok) => {
                    // Not granted: listen to the next announce on this
                    // connection, which comes every 15 s (TODO #215).
                    if (!ok) { connSeenWriters.delete(connKey); return }
                    // Persist so we skip redundant addWriter on future reconnects
                    await db.put(knownWriterKey, { ts: Date.now(), granted: true }).catch(() => {})
                    // Wait briefly for joiner's broadcastSelf to arrive before rebroadcasting
                    // so we can merge their real name into the group record
                    await new Promise(r => setTimeout(r, 2000))
                    // #207: re-send only the joiner's entry, as a merge. This
                    // used to re-send the whole local copy, which counts as the
                    // full member list, so a device that was behind removed
                    // newer members for everyone.
                    try {
                      const g = await getGroup(groupId)
                      const rec = g && memberMergeRecord(g, (g.members ?? []).filter(m => m.writerKey === writerKey))
                      if (rec) await appendGroupWithAvatarSplit(base, rec)
                    } catch(e) { console.error('[ADDWRITER] rebroadcast error:', e.message) }
                  })
                  .catch(e => console.error('[ADDWRITER] error:', e.message))
              }).catch(e => console.error('[HANDSHAKE] ownership check error:', e.message))
            } else {
              const set = pendingWriterAnnouncements.get(groupId) || new Set()
              set.add(writerKey)
              pendingWriterAnnouncements.set(groupId, set)
              }
          } catch (e) {
            console.error('[HANDSHAKE] parse error:', e.message)
          }
        }
      }
      let msg = channel.addMessage(messageOptions)

      channel.open()
      reopenAnnounceChannel = () => {
        const again = channel.closed ? mux.createChannel(channelOptions) : null
        if (!again) return
        channel = again
        channelClosed = false
        msg = channel.addMessage(messageOptions)
        channel.open()
      }

      // ── Device-pair channel (TODO #11 Phase 4) ─────────────────────────────
      // Opened on every connection but gated on _pairSession. Idle on peers
      // unrelated to pairing.
      let pairChannel = null
      const openPairChannel = () => {
        const chan = { remote: b4a.toString(stream.noiseStream.remotePublicKey, 'hex'), h: b4a.toString(stream.noiseStream.handshakeHash, 'hex') }
        pairChannel = mux.createChannel({
          protocol: PAIR_CHANNEL_PROTO,
          id: PAIR_CHANNEL_ID,
          async onopen () {
            try {
              // Register this channel so a pair session started LATER over this
              // already-open connection can still ask on it (broadcastPairHello
              // / consumePairLink, TODO #113); then cover the fresh-connection case.
              if (!chan.pm) return
              _pairChannels.add(chan)
              _sendPairHello(chan)
              sendPersonalWriterRequests().catch(() => {})
            } catch (e) { console.warn('[pair] onopen error:', e.message) }
          },
          onclose () {
            _pairChannels.delete(chan)
            _unbindPair(chan)
          }
        })

        if (pairChannel) chan.pm = pairChannel.addMessage({
          onmessage: async function (buf) {
            try {
              const parsed = JSON.parse(buf.toString())
              const replySend = (m) => _pairSend(chan, m)
              if (parsed.type === 'hello')               _handleOldPairHello(parsed, chan)
              else if (parsed.type === 'hello2')         _handlePairHello(parsed, chan)
              else if (parsed.type === 'ready')          _handlePairReady(parsed, chan)
              else if (parsed.type === 'reveal')         await _handlePairReveal(parsed, chan)
              else if (parsed.type === 'personalWriterRequest') await _handlePersonalWriterRequest(parsed)
              else if (_pairSession?.bound !== chan)     return
              else if (parsed.type === 'refused2')       _handlePairRefused(parsed, chan)
              else if (parsed.type === 'bye')            _unbindPair(chan)
              else if (parsed.type === 'granted')        await _handlePairGranted(parsed, replySend)
              else if (parsed.type === 'personalWriter') await _handlePairPersonalWriter(parsed, replySend)
              else if (parsed.type === 'complete')       await _handlePairComplete(replySend)
              else if (parsed.type === 'groupWriters')   await _handlePairGroupWriters(parsed, replySend)
              else if (parsed.type === 'groupWritersAck') _handlePairGroupWritersAck(parsed)
              else if (parsed.type === 'error') {
                console.warn('[pair] peer error:', parsed.reason, parsed.message)
                _emitPair('pairingFailed', { reason: parsed.reason ?? 'peer_error', message: parsed.message })
                if (_pairSession?.role === 'secondary') _pairSession.reject?.(new Error(parsed.message ?? parsed.reason ?? 'peer_error'))
                _clearPairSession()
              }
            } catch (e) { console.error('[pair] onmessage error:', e.message) }
          }
        })

        if (pairChannel) pairChannel.open()
      }
      openPairChannel()
      reopenPairChannel = () => { if (pairChannel?.closed) openPairChannel() }
      channelsOpened()

    })

    // Ensure identity (mnemonic + derived Ed25519 keypair) before profile
    // bootstrap so new profiles can anchor their id to the mnemonic-derived
    // identityPublicKey. If this fails we fall through to legacy profile
    // creation — identity is advisory in Phase 1.
    let identity = null
    try {
      identity = await ensureIdentity()
    } catch (e) {
      console.warn('[identity] ensureIdentity failed, falling back to legacy profile:', e.message)
    }

    // Bootstrap profile
    const existing = await db.get(NS.profile)
    if (!existing) {
      const pk = b4a.allocUnsafe(sodium.crypto_sign_PUBLICKEYBYTES)
      const sk = b4a.allocUnsafe(sodium.crypto_sign_SECRETKEYBYTES)
      sodium.crypto_sign_keypair(pk, sk)
      const idHex = identity
        ? deriveProfileIdFromIdentity(identity.identityPublicKey)
        : b4a.toString(pk, 'hex')
      const record = {
        id:        idHex,
        name:      '',
        avatar:    '',
        publicKey: b4a.toString(pk, 'hex'),
        secretKey: b4a.toString(sk, 'hex'),
        createdAt: Date.now(),
      }
      if (identity) {
        record.identityPublicKey = b4a.toString(identity.identityPublicKey, 'hex')
      }
      await db.put(NS.profile, record)
    } else if (identity && !existing.value?.identityPublicKey) {
      // Existing profile pre-dates identity. Additively stamp identityPublicKey
      // so later wipe+rejoin flows can match this user to a restored identity.
      // Intentionally do NOT rewrite profile.id — invitee/RSVP references
      // across every group already point at the legacy UUID.
      await db.put(NS.profile, {
        ...existing.value,
        identityPublicKey: b4a.toString(identity.identityPublicKey, 'hex'),
        updatedAt: Date.now(),
      })
    }

    // Fix empty avatar for existing profiles that have a name but no avatar
    const profileNode = await db.get(NS.profile)
    if (profileNode?.value && !profileNode.value.avatar && profileNode.value.name?.trim()) {
      const n = profileNode.value.name
      const initials = n.trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0,2) || '?'
      await db.put(NS.profile, { ...profileNode.value, avatar: initials })
    }

    // One-time migration: split any inline avatars in existing local records
    // into the avatars: keyspace. Rewrites group member lists in place so the
    // next re-mirror (or Rebuild Core) no longer carries inline bytes. Runs
    // once, guarded by migration:avatarDedupV1.
    try {
      const alreadyMigrated = await db.get('migration:avatarDedupV1').catch(() => null)
      if (!alreadyMigrated) {
        let splits = 0
        // Groups: rewrite members[] inline → hash
        const groupKeys = []
        for await (const { key, value } of db.createReadStream({ gt: NS.groups, lt: NS.groups + '\xff' })) {
          if (Array.isArray(value?.members) && value.members.some(m => typeof m?.avatar === 'string' && m.avatar.startsWith('data:'))) {
            groupKeys.push({ key, value })
          }
        }
        for (const { key, value } of groupKeys) {
          const { members } = await splitMembersInline(value.members)
          await db.put(key, { ...value, members })
          splits += value.members.length
        }
        // members:{groupId}:{memberId} per-member records
        const memberKeys = []
        for await (const { key, value } of db.createReadStream({ gt: NS.members, lt: NS.members + '\xff' })) {
          if (typeof value?.avatar === 'string' && value.avatar.startsWith('data:')) {
            memberKeys.push({ key, value })
          }
        }
        for (const { key, value } of memberKeys) {
          const hash = await storeAvatarLocal(value.avatar)
          if (hash) {
            const { avatar, ...rest } = value
            await db.put(key, { ...rest, avatarHash: hash })
            splits++
          }
        }
        await db.put('migration:avatarDedupV1', { ts: Date.now(), splits })
        console.log('[MIGRATION avatarDedupV1] split', splits, 'inline avatars across groups and members')
      }
    } catch (e) {
      console.error('[MIGRATION avatarDedupV1] error:', e.message)
    }
    // Drop tombstones older than TOMBSTONE_TTL_MS (and legacy tombstones with
    // no `ts`). Safe after the TTL window: the delete op has long since
    // linearized on every peer, so the sync-replay guard is no longer load-bearing.
    await pruneExpiredTombstones()

    // Re-join all existing groups
    const groups = []
    for await (const { value } of db.createReadStream({ gt: NS.groups, lt: NS.groups + '\xff' })) {
      groups.push(value)
    }

    // Fixup for devices that migrated before the event-groupId rewrite shipped:
    // any tombstoned old group still pointed to by local event records gets a
    // one-shot rewrite so the UI can target the new base. Idempotent — the
    // rewrite helper no-ops once no stale refs remain.
    try {
      for (const g of groups) {
        if (g?.migratedTo && g.id) await rewriteLocalEventGroupIds(g.id, g.migratedTo)
      }
    } catch (e) { console.warn('[REKEY] startup rewrite error:', e.message) }

    // Phase 3: auto-purge any migrated group whose grace period has elapsed.
    // Runs before joinGroup so we don't waste a swarm topic on cores we're
    // about to delete. Errors are swallowed — purge is best-effort at boot.
    try {
      const purged = await purgeAllMigratedGroups({ force: false })
      const wiped = new Set(purged.filter(r => r.ok).map(r => r.oldGroupId))
      if (wiped.size > 0) {
        console.log('[REKEY] startup purged', wiped.size, 'expired migrated groups')
        for (let i = groups.length - 1; i >= 0; i--) {
          if (wiped.has(groups[i].id)) groups.splice(i, 1)
        }
      }
    } catch (e) { console.warn('[REKEY] startup purge error:', e.message) }

    // TODO #142: set the `encrypted` latch on every group that already holds a
    // key. The latch (#124) is only ever written as a side effect of
    // putGroupRecord, and it shipped after groups that were already keyed, so
    // those records say `encrypted: false` while plainly being encrypted - the
    // one state the latch exists to prevent. Lose the key from such a record via
    // one of the #123 paths and it is indistinguishable from a legacy
    // unencrypted group, so keylessGroupStatus can no longer call it damaged and
    // the group silently reopens in the clear.
    //
    // Local-only, idempotent, one pass. Deliberately NOT gated on the personal
    // base like backfillMissingGroupEncryptionKeys: a single-device install has
    // no personal base and needs this most. Writing through putGroupRecord means
    // the latch is applied by the same guard as every other write.
    for (const g of groups) {
      if (needsEncryptedLatchBackfill(g)) {
        await putGroupRecord(g.id, g, 'latch-backfill').catch(() => {})
        console.log('[GROUPS] set encrypted latch on keyed group:', g.id)
      } else if (isEncryptedButKeyless(g)) {
        // Nothing to repair locally - recovery needs a fresh invite carrying
        // `enc=` or a keyed sibling. Say so loudly; this is a device that will
        // otherwise sit on the wrong swarm topic forever (TODO #123).
        console.warn('[GROUPS] group is encrypted but this device holds NO key:', g.id, '- needs a fresh invite to recover')
      }
    }

    // Startup dedup: clean up same-name duplicate members left over from
    // reinstall/wipe rejoins that occurred before the dedup logic was deployed.
    // Also adds stale entries to removedMembers so the cleanup propagates via Autobase.
    for (const g of groups) {
      const members = g.members ?? []
      if (members.length < 2) continue
      const nameCount = new Map()
      for (const m of members) {
        if (m.name && m.name !== 'Inviter') nameCount.set(m.name, (nameCount.get(m.name) || 0) + 1)
      }
      // Any name appearing more than once → run dedup
      if ([...nameCount.values()].some(c => c > 1)) {
        const deduped = new Map()
        for (const m of members) deduped.set(m.id, m)
        const staleRemoved = []
        const nameToId = new Map()
        for (const [id, m] of deduped) {
          if (!m.name || m.name === 'Inviter') continue
          const prevId = nameToId.get(m.name)
          if (prevId && prevId !== id) {
            const prevM = deduped.get(prevId)
            // Never merge two distinct people who have different identity keys.
            if (prevM?.identityPublicKey && m.identityPublicKey && prevM.identityPublicKey !== m.identityPublicKey) continue
            if (prevM?.nickname) deduped.set(id, { ...deduped.get(id), nickname: prevM.nickname })
            staleRemoved.push(prevM)
            deduped.delete(prevId)
          }
          nameToId.set(m.name, id)
        }
        if (deduped.size < members.length) {
          // Merge stale entries into removedMembers so the removal propagates
          const removedMap = new Map()
          for (const m of (g.removedMembers ?? [])) removedMap.set(m.id ?? m, m)
          for (const m of staleRemoved)              removedMap.set(m.id, m)
          const cleaned = { ...g, members: [...deduped.values()], removedMembers: [...removedMap.values()] }
          await putGroupRecord(g.id, cleaned, 'startup-dedup').catch(() => {})
          console.log('[STARTUP_DEDUP] cleaned duplicate members in group:', g.id, 'removed:', staleRemoved.map(m => m.name))
        }
      }
    }

    startPeerloomSeeding()

    // Initialize blind peering from user-configured key (if any)
    const savedKey = await getBlindPeerKey()
    if (savedKey) {
      await initBlindPeering(savedKey)
    }

    for (const g of groups) {
      // Tombstoned by removeBrokenGroup — the user forgot this group. A prior
      // session may have resurrected it via mirror/foregroundSync before the
      // tombstone existed; clean up now and skip the join.
      if (await isForgottenGroup(g.id)) {
        console.log('[STARTUP] clearing resurrected forgotten group:', g.id)
        await deleteGroup(g.id).catch(() => {})
        continue
      }
      // Skip migrated source groups whose target group exists locally — adopt
      // already completed in a prior session, so re-opening the old base is
      // unnecessary. Re-opening it can crash autobase apply when peer writer
      // cores were misclassified as orphans by an earlier sweep, so we leave
      // it dormant until the grace-period purge cleans it up.
      if (g.migratedTo) {
        // If the target group is tombstoned, this old record is orphaned —
        // clean it up too so startup doesn't keep trying to re-open it.
        if (await isForgottenGroup(g.migratedTo)) {
          console.log('[STARTUP] clearing orphan migrated-from group:', g.id, '→ target', g.migratedTo, 'is forgotten')
          await deleteGroup(g.id).catch(() => {})
          continue
        }
        const target = await db.get(NS.groups + g.migratedTo).catch(() => null)
        if (target?.value) {
          // #156: keep announcing the old topic during the grace window so
          // straggler members on a quorum-dead group receive the signed
          // migration marker over the control channel without re-opening oldBase.
          const mRow = await db.get('migrationMarker:' + g.id).catch(() => null)
          if (mRow?.value?.oldTopicHex && (!mRow.value.createdAt || (Date.now() - mRow.value.createdAt) <= MIGRATION_GRACE_MS)) {
            try { swarm?.join(b4a.from(mRow.value.oldTopicHex, 'hex'), { server: true, client: false }) } catch (e) {}
            await sharedCalendars.watch(g.id, g.groupKey).catch(() => {})
          }
          continue
        }
      }
      // Fire-and-forget: opening a group's Autobase must NOT block boot. A group
      // whose bootstrap blocks aren't in local storage yet (a wiped or
      // Storage-Reclaim-pruned indexer) makes base.ready() wait for a peer;
      // awaiting it here froze the whole app on the loading screen, because
      // _dbReady below gates every IPC call. joinGroup now announces the swarm
      // topic before ready(), so the group heals in the background once a peer
      // serves the blocks, while the UI loads immediately from the local mirror.
      joinGroup(g)
        .then(() => emitSync(g.id, { groupChanged: true }))
        .catch(async e => {
          console.error('joinGroup error:', e.message, 'groupId:', g.id)
          // STORAGE_EMPTY means the group's bootstrap Hypercore is gone from
          // the corestore. The group is unrecoverable — it can never sync again
          // without its bootstrap. Auto-delete the record so it stops
          // resurrecting after force-stop-and-reopen cycles when the tombstone
          // write from removeBrokenGroup doesn't fsync in time.
          if (/STORAGE_EMPTY/i.test(e?.message || '')) {
            console.log('[STARTUP] auto-deleting unrecoverable group:', g.id)
            await db.put('forgottenGroup:' + g.id, { ts: Date.now(), reason: 'storage_empty' }).catch(() => {})
            await deleteGroup(g.id).catch(() => {})
            return
          }
          await markGroupBroken(g.id, e)
        })
    }

    // Reload persisted pending member leaves so they can be delivered on next peer connection
    // The topic comes from the row (src/lib/pendingLeaveTopic.js): the raw
    // groupKey is the wrong topic for an encrypted group.
    try {
      await rejoinPendingLeaves({ db, swarm, hasBase: (id) => bases.has(id), pending: pendingMemberLeaves, watch: sharedCalendars.watch })
      for await (const { key, value } of db.createReadStream({ gt: 'deletedGroup:', lt: 'deletedGroup:\xff' })) {
        if (value.groupKey) await sharedCalendars.watch(key.slice('deletedGroup:'.length), value.groupKey)
      }
    } catch(e) {}

    console.log('DB ready; opening', groups.length, 'group(s) in background')
    _dbReady = true
    _dbReadyResolve()
    // Self-heal: drop any duplicate event keys (same id under different dates)
    // left behind by out-of-order Autobase replay (see listEvents dedupe).
    dedupeStaleEventKeys().catch(e => console.warn('event dedupe:', e.message))
    // Reopen the personal Autobase if the user previously enabled multi-device
    // (personalMeta:bootstrap present). No-op otherwise — single-device installs
    // never pay the setup cost. Chained resumePendingPair() recovers from a
    // crash between the pair handshake's granted→complete steps.
    ensurePersonalBase()
      .then(() => resumePendingPair())
      .catch(e => console.warn('[personal] ensure/resume error:', e.message))
    if (!_stopping) send({ type: 'event', event: 'ready' })
    // Rebuild the widget cache as soon as the DB is up. Nothing did this on a
    // cold start: the refresh ran on a mutation, on a sync that applied one, or
    // when the app came BACK to the foreground, and a launch from cold is none
    // of those. That is why opening the app once left the widget stale and
    // opening it a second time fixed it. (#174)
    scheduleWidgetCacheRefresh()
    scheduleMorningDigest().catch(e => console.warn('morning digest init:', e.message))
    startRealtimeSyncTick()
    startRetention()   // TODO #112: bound append-only growth on a 30-min cadence
    ensureSyncWatchSince().catch(() => {})   // #155 baseline; once, ever
  } catch(e) {
    console.error('Init failed:', e.message)
    // Hand back whatever this attempt opened before retrying. Those handles
    // hold the exclusive CORESTORE lock, and since it is per file description
    // the retry would be waiting on THIS process to let go — a wait that never
    // ends. Closing db closes the core it wraps, so only close `core` directly
    // when we never got as far as wrapping it.
    await closeStep('init/store', () => store && store.close())
    store = null
    if (db) {
      await closeStep('init/db', () => db.close())
      db = null
    } else {
      await closeStep('init/core', () => core && core.close())
    }
    core = null
    if (e.message && e.message.includes('lock') && attempt < 20) {
      await new Promise(r => setTimeout(r, 1000))
      return init(dir, attempt + 1)
    }
    send({ type: 'event', event: 'error', data: e.message })
  }
}

send({ type: 'event', event: 'bareReady' })
