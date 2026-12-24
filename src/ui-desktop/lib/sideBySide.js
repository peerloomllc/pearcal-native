import { timedSliceOn } from '../../ui-shared/lib/timedSpan.js'

// Shortest event as drawn, so a very short one does not cover the event right
// after it.
const MIN_DRAWN_PX = 20

// Places a day's timed events next to each other when they overlap. Returns
// [{ ev, col, cols }] in start order: `cols` is how many share the width, 1 for
// an event that overlaps nothing.
export function sideBySide (events, day, hourH = 56) {
  const minDrawnMin = MIN_DRAWN_PX / hourH * 60
  const items = events.map(ev => {
    const { startMin, endMin } = timedSliceOn(ev, day)
    return { ev, start: startMin, end: Math.max(ev.end ? endMin : startMin + 30, startMin + minDrawnMin) }
  }).sort((a, b) => a.start - b.start || b.end - a.end)
  const out = []
  let ends = [], first = 0
  const closeGroup = () => { for (; first < out.length; first++) out[first].cols = ends.length }
  for (const { ev, start, end } of items) {
    if (ends.every(e => e <= start)) { closeGroup(); ends = [] }
    let col = ends.findIndex(e => e <= start)
    if (col < 0) col = ends.length
    ends[col] = end
    out.push({ ev, col, cols: 1 })
  }
  closeGroup()
  return out
}
