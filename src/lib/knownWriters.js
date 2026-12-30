// Copy of ../peerloom-core/src/known-writers.js. Change it there first.
//
// Peers announce which writers have something new (protomux-wakeup). Call once, right
// after `new Autobase(...)`: only announcements about writers the calendar knows count.
// A writer it learns about later is opened by its addWriter op.
function wakeKnownWritersOnly (base) {
  const hintWakeup = base.hintWakeup.bind(base)
  base.hintWakeup = async (hints) => {
    const known = []
    for (const hint of Array.isArray(hints) ? hints : [hints]) {
      if (base.closing) return
      try { if (base.system && !(await base.system.get(hint.key))) continue } catch {}
      known.push(hint)
    }
    if (known.length && !base.closing) hintWakeup(known)
  }
  return base
}

module.exports = { wakeKnownWritersOnly }
