// Copy of ../peerloom-core/src/own-log.js. Change it there first.
//
// Keep a device's own log whole: save every write to disk soon after it is made,
// and fetch missing entries before the next write.
//
// After a power loss a device can hold fewer of its own entries than its peers
// do. Autobase treats its own log as complete and never downloads the rest, and
// the next append then waits for them in a loop that freezes the whole app.
// pearpetal/proposals/2026-12-28-lost-entries-lock-up.md
//
// Only the part Autobase has not read yet is checked, so old blocks an app
// cleared on purpose do not matter.

const WAIT_MS = 10000
const SAVE_MS = 200

// The length our log should have: our own, or the longest a peer has seen.
function knownLength (core) {
  let n = core.length
  for (const p of core.peers || []) if (p.remoteFork === core.fork && p.remoteLength > n) n = p.remoteLength
  return n
}

// Autobase writes at the position its open state remembers, and entries that
// arrive from a peer do not move that. Writing then would fork the log, and
// saving that state cuts the log back to where it was.
function stale (base) {
  const state = base._applyState
  return !!(state && state.local && state.local.opened && state.local.length < base.local.length)
}

// Nothing to do, answered without waiting: Autobase has read all of our log.
function upToDate (base) {
  if (!base.local || !base.localWriter) return true
  const known = knownLength(base.local)
  return base.localWriter.length >= known && base.local.length >= known && !stale(base)
}

// The part of our log Autobase has not read yet is on this device.
async function complete (base) {
  const core = base.local
  const start = Math.min(base.localWriter ? base.localWriter.length : 0, core.length)
  return start === core.length || core.has(start, core.length)
}

// Start again from what is on disk, as a restart of the app would. Closing the
// outdated state first drops it: Autobase's own reboot saves it, which cuts the
// log back.
async function refreshState (base) {
  const old = base._applyState
  await old.close()
  base._applyState = new old.constructor(base)
  await base._applyState.ready()
  await base._reboot(base._applyState.key)
}

async function fetchOwnLog (base, waitMs) {
  const until = Date.now() + waitMs
  let download = null
  try {
    while (!upToDate(base)) {
      if (base.closing) throw new Error('Autobase is closing')
      if (Date.now() >= until) throw new Error('This device is still fetching its own earlier entries. Try again in a moment.')
      const core = base.local
      if (core.length >= knownLength(core) && await complete(base)) {
        await base.update()
        if (upToDate(base)) return
      } else if (!download) {
        download = core.download({ start: Math.min(base.localWriter.length, core.length), end: -1 })
      }
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  } finally {
    if (download) download.destroy()
  }
}

// Write the store to disk shortly after an append. Otherwise the system decides
// when, and a crash or power loss drops entries that peers already have. A write
// made at the next start, before a peer is reached, then forks the log, and
// nothing below can prevent that. A burst of writes shares one save.
function saver (base, saveMs) {
  let timer = null
  let saving = false
  let again = false
  async function save () {
    timer = null
    if (saving) { again = true; return }
    saving = true
    // Never fail a write over this: closing the store saves it as well.
    try { await base.store.storage.db.flush() } catch {}
    saving = false
    if (again) { again = false; soon() }
  }
  function soon () {
    if (!timer && !base.closing) timer = setTimeout(save, saveMs)
  }
  return soon
}

// Guard a base's append. Call once, right after `new Autobase(...)`. Missing
// entries are also fetched when a peer shows they exist, without a write.
function guardOwnLog (base, { waitMs = WAIT_MS, saveMs = SAVE_MS } = {}) {
  const saveSoon = saver(base, saveMs)
  let running = null
  let watched = null

  const fetch = () => {
    if (!running) running = fetchOwnLog(base, waitMs).finally(() => { running = null })
    return running
  }
  const onlength = () => {
    if (upToDate(base) || base.closing) return
    fetch().then(() => base.update()).catch(() => {})
  }
  // setLocal() swaps the core, so look again on every write.
  const watch = () => {
    if (!base.local || base.local === watched) return
    if (watched) watched.off('append', onlength)
    watched = base.local
    watched.on('append', onlength)
  }
  // The log can already have grown while the base was opening.
  base.ready().then(() => { watch(); onlength() }, () => {})

  // Refresh an outdated state before Autobase works with it.
  const drain = base._drain
  base._drain = async function () {
    if (stale(base) && await complete(base)) await refreshState(base)
    return drain.call(base)
  }

  // Missing entries can also turn up while a write is on its way inside Autobase.
  // It then retries that write without a pause, and nothing else gets to run. So
  // hold the write back, let the entries arrive in between, and give up in time.
  const waiting = () => !!base._appending && base._appending.length > 0 && !upToDate(base)
  const addLocalHeads = base._addLocalHeads
  base._addLocalHeads = function () {
    return upToDate(base) ? addLocalHeads.call(base) : null
  }
  let dropped = null
  const drop = (err) => {
    if (!waiting()) return
    dropped = err
    base._appended += base._appending.length
    base._appending = null
  }
  const bump = base._bump
  base._bump = async function () {
    await bump()
    if (!waiting() || base.closing) return
    fetch().catch(drop)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }

  const original = base.append
  const append = async (args) => {
    const before = dropped
    const length = await original.apply(base, args)
    if (dropped !== before && args[0] !== null) throw dropped
    saveSoon()
    return length
  }
  base.append = function (...args) {
    watch()
    if (upToDate(base)) return append(args)
    const ready = fetch()
    // Autobase's own acknowledgement (null): skip it. An error here would turn
    // its acknowledgements off for good.
    if (args[0] === null) return ready.then(() => append(args), () => {})
    return ready.then(() => append(args))
  }
  return base
}

module.exports = { guardOwnLog }
