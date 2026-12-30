'use strict'

// Which calendars this device and the one at the other end of a connection both
// have (TODO #275).
//
// Every calendar has a first log. Before two devices exchange a log, each proves
// that it knows the log's key, with a value that is different on every
// connection. Hypercore checks that before it adds the peer, and older versions
// and seeders do it too. So a peer on a calendar's first log has that calendar.

const b4a = require('b4a')

function createSharedCalendars ({ getStore, onShared }) {
  const watched = new Map() // groupId -> { key, core }
  const shared = new WeakMap() // muxer of a connection -> group ids

  function note (groupId, { protomux }) {
    if (!shared.has(protomux)) shared.set(protomux, new Set())
    const groups = shared.get(protomux)
    if (groups.has(groupId)) return
    groups.add(groupId)
    onShared(protomux, groupId)
  }

  async function watch (groupId, key) {
    if (watched.get(groupId)?.key === key) return
    await unwatch(groupId)
    const core = getStore().get({ key: b4a.from(key, 'hex') })
    watched.set(groupId, { key, core })
    core.on('peer-add', peer => note(groupId, peer))
    await core.ready()
    for (const peer of core.peers) note(groupId, peer)
  }

  async function unwatch (groupId) {
    const entry = watched.get(groupId)
    if (!entry) return
    watched.delete(groupId)
    await entry.core.close()
  }

  return {
    watch,
    unwatch,
    has: (mux, groupId) => watched.has(groupId) && !!shared.get(mux)?.has(groupId),
    of: (mux) => [...shared.get(mux) ?? []].filter(groupId => watched.has(groupId)),
    // Before a log is erased from storage.
    async release (discoveryKey) {
      for (const [groupId, { core }] of [...watched]) {
        if (core.discoveryKey && b4a.equals(core.discoveryKey, discoveryKey)) await unwatch(groupId)
      }
    },
    // The store closes the logs itself.
    clear: () => watched.clear(),
  }
}

module.exports = { createSharedCalendars }
