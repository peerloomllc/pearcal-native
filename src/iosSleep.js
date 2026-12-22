// Letting an iPhone put PearCal to sleep (from PearList's src/iosSleep.js, PR
// #284). When the app leaves the screen, bare-kit asks iOS for background time
// and gives it back once this worklet has nothing left to do. The swarm's
// connections and our timers never go quiet, so iOS ended the app after about
// 32 s (iPhone SE, 2026-12-22) and every return was a cold start. So the
// connections close a little after leaving, late enough to send a last edit,
// the worklet idles, which also holds the timers, and the connections open
// again on return.
//
// iPhones only. Android keeps syncing in the background.
const CLOSE_AFTER_MS = 10000

function sleepWithApp (bare, getSwarm, { closeAfterMs = CLOSE_AFTER_MS, log = () => {} } = {}) {
  let timer = null
  let away = false
  let closed = false // closed at least once
  // Chained, so a quick return lets the close finish before opening again.
  let last = Promise.resolve()
  const step = (name) => {
    last = last.then(async () => {
      const swarm = getSwarm()
      if (!swarm) return
      try { await swarm[name](); log('swarm:' + name) } catch (e) { log('swarm:' + name + ':failed', { err: e && e.message }) }
    })
  }
  bare.on('suspend', () => {
    away = true
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      closed = true
      step('suspend')
      last = last.then(() => { if (away) { log('idle'); bare.idle() } })
    }, closeAfterMs)
  })
  bare.on('resume', () => {
    away = false
    if (timer) { clearTimeout(timer); timer = null } else step('resume')
  })
  // null when they were never closed, else resolves once they are open again.
  return { settled: () => (closed ? last : null) }
}

module.exports = { sleepWithApp }
