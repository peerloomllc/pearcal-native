const b4a = require('b4a')

// Copy of ../peerloom-core/src/saved-entries.js. Change it there first.
//
// Read entries that were saved before Autobase was watching for them.
//
// All groups share one store, so a connection made for one group also brings news about
// writers of a group that is still being opened. Autobase only notices news that comes
// in while it watches. It never looks at the rest, also not after a restart, until that
// writer writes again. Indexers are always read, so this is about plain writers.
//
// Call once, right after `new Autobase(...)`. It compares what the store has of a writer
// with what has been read: for every writer when the group is open, and for one writer
// when its log is opened later, because an entry can be saved just before Autobase
// starts to watch that log.
async function readSavedEntries (base) {
  const compare = async (key, length) => {
    const writer = await base.system.get(key)
    if (writer && !writer.isRemoved && length > writer.length && !base.closing) base.hintWakeup([{ key, length }])
  }

  const watch = base._wakeup._add.bind(base._wakeup)
  base._wakeup._add = async (core) => {
    const watching = await watch(core)
    if (watching && base.opened) saved(core).then((length) => compare(core.header.key, length)).catch(() => {})
    return watching
  }

  await base.ready()
  for await (const { key } of base.system.list()) {
    if (base.closing) return
    if (b4a.equals(key, base.local.key)) continue
    const core = base.store.get({ key, active: false })
    try {
      await core.ready()
      await compare(key, core.length)
    } finally { await core.close() }
  }
}

// The length of a log, after a save that is under way.
async function saved (core) {
  await core.state.mutex.lock()
  core.state.mutex.unlock()
  return core.state.length
}

module.exports = { readSavedEntries }
