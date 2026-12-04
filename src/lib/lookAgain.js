// Extra peer lookups after a group join (fix/join-looks-again).
//
// swarm.join() makes one DHT lookup, then hyperswarm waits REFRESH_INTERVAL
// (10 minutes, lib/peer-discovery.js) before the next. A device that joins a
// group just after redeeming an invite often makes that lookup before the
// inviter's announce has reached the DHT, finds no one and then sits for ~10
// minutes. resyncGroup's bounce 1-2 s later is usually still too early.
//
// So after a join we look the topic up again at 3, 10, 25, 55 and 115 s, using
// the topic's own discovery refresh (swarm.status(topic).refresh()). No new
// join, topic or stored field, so nothing changes on the wire. The schedule
// stops once the group has a connected peer, once the topic is left
// (swarm.status returns null) or on stop/stopAll. Same fix as PearPetal PR #191
// and peerloom-core PR #28.

// Gaps between lookups. Cumulative: 3, 10, 25, 55, 115 s after the join.
const LOOK_AGAIN_DELAYS_MS = [3000, 7000, 15000, 30000, 60000]

// True when any core of the group's base has a live replication peer.
function baseHasPeer (base) {
  if (!base) return false
  const cores = []
  const add = (c) => { if (c && typeof c.peers !== 'undefined') cores.push(c) }
  try { add(base.local) } catch {}
  try { for (const w of base.activeWriters || []) if (w) add(w.core) } catch {}
  try { add(base.system && base.system.core) } catch {}
  try { add(base.view && base.view.core) } catch {}
  for (const c of cores) {
    try { if (c.peers && c.peers.length > 0) return true } catch {}
  }
  return false
}

// getSwarm() returns the current swarm (it is rebuilt on a foreground bounce, so
// it is read on every tick). hasPeer(groupId) says whether the group already
// has a connected peer. onLookup(groupId, n) is called just before lookup n.
function createLookAgain ({
  getSwarm,
  hasPeer,
  delays = LOOK_AGAIN_DELAYS_MS,
  onLookup = null
} = {}) {
  const timers = new Map() // groupId -> pending timeout

  function stop (groupId) {
    const t = timers.get(groupId)
    if (t) { clearTimeout(t); timers.delete(groupId) }
  }

  function stopAll () {
    for (const t of timers.values()) clearTimeout(t)
    timers.clear()
  }

  function start (groupId, topic) {
    stop(groupId)
    const list = Array.isArray(delays) ? delays : []
    if (!groupId || !topic || !list.length) return
    let i = 0
    const next = () => {
      if (i >= list.length) return
      const n = i
      const t = setTimeout(() => {
        if (timers.get(groupId) !== t) return
        timers.delete(groupId)
        try {
          const swarm = getSwarm && getSwarm()
          if (!swarm || typeof swarm.status !== 'function') return
          if (hasPeer && hasPeer(groupId)) return
          const d = swarm.status(topic)
          if (!d || typeof d.refresh !== 'function') return
          if (onLookup) { try { onLookup(groupId, n) } catch {} }
          const p = d.refresh()
          if (p && typeof p.catch === 'function') p.catch(() => {})
        } catch { return }
        next()
      }, list[i++])
      if (t && typeof t.unref === 'function') t.unref()
      timers.set(groupId, t)
    }
    next()
  }

  return { start, stop, stopAll, pending: (groupId) => timers.has(groupId), size: () => timers.size }
}

module.exports = { createLookAgain, baseHasPeer, LOOK_AGAIN_DELAYS_MS }
