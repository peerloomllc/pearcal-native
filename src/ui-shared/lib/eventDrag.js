// Drag to move or resize an event on the phone's Day and Week views (TODO #206,
// GitHub issue #446). Pure math, shared by both views and covered by
// test/eventDrag.test.js.

import { canEditEvent } from '../../ui-desktop/lib/eventPermissions.js'
import { isTimedMultiDay, addDays } from './timedSpan.js'

export const SNAP_MIN = 15
const MIN_LEN = 15
const DAY = 24 * 60

function toMin (t) {
  const [h, m] = (t || '00:00').split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

function fromMin (n) {
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
}

// Timed events on one day that this person may edit. All-day events, events
// that run past midnight, busy-time copies, holidays and
// events locked to their creator are left alone.
export function canDragEvent (ev, profileId) {
  if (!ev || ev.allDay || !ev.start) return false
  if (ev.isShadow) return false
  if (isTimedMultiDay(ev)) return false
  return canEditEvent(ev, profileId)
}

// Which part of the block the finger landed on. The top and bottom strips
// resize; anywhere else moves the whole event.
export function dragModeAt (yWithin, height) {
  const edge = Math.min(16, height / 3)
  if (yWithin <= edge) return 'top'
  if (yWithin >= height - edge) return 'bottom'
  return 'move'
}

export function snapMinutes (deltaY, hourHeight) {
  return Math.round(deltaY / hourHeight * 60 / SNAP_MIN) * SNAP_MIN
}

// The event's new { date, start, end } after a drag, or null when nothing
// changed. `dayShift` moves the event that many days (Week view only).
export function dragResult (ev, mode, deltaMin, dayShift = 0) {
  const s = toMin(ev.start)
  const hasEnd = !!ev.end
  const e = hasEnd ? toMin(ev.end) : s
  let ns = s
  let ne = e
  if (mode === 'move') {
    const len = e - s
    ns = Math.max(0, Math.min(DAY - len, s + deltaMin))
    ne = ns + len
  } else if (mode === 'top') {
    ns = Math.max(0, Math.min(e - MIN_LEN, s + deltaMin))
  } else if (mode === 'bottom') {
    ne = Math.max(s + MIN_LEN, Math.min(DAY, e + deltaMin))
  }
  const date = mode === 'move' && dayShift ? addDays(ev.date, dayShift) : ev.date
  const start = fromMin(ns)
  // An event saved without an end keeps none when it is only moved.
  const end = (hasEnd || mode === 'bottom' || mode === 'top') ? fromMin(Math.min(ne, DAY - 1)) : ''
  if (date === ev.date && start === ev.start && end === (ev.end || '')) return null
  return { date, start, end }
}

// The { start, end } of a new event drawn by holding an empty spot at `spotMin`
// and dragging `deltaMin` (TODO #244). An hour until the finger moves, then
// from the spot to the finger, up or down.
export function createResult (spotMin, deltaMin) {
  let to = Math.max(0, Math.min(DAY, spotMin + (deltaMin || 60)))
  if (to === spotMin) to += MIN_LEN // dragged up from midnight
  return { start: fromMin(Math.min(spotMin, to)), end: fromMin(Math.min(Math.max(spotMin, to), DAY - 1)) }
}
