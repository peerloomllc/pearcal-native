// Timed events that end on a later day (TODO #198,
// proposals/2026-12-15-timed-multi-day-events.md).
//
// A timed event is `date` + `start`, ending at `end` on `endDate`. `endDate`
// is '' when it ends on its start day. Older records with `end < start` and no
// `endDate` mean "ends next day" (the overnight rule the widget already uses).
// Times are wall-clock 'HH:MM'; arithmetic is in whole days + minutes, so DST
// changes do not shift anything.

function dayNum (dateStr) {
  const [y, m, d] = (dateStr || '').split('-').map(Number)
  if ([y, m, d].some(Number.isNaN)) return NaN
  return Math.round(Date.UTC(y, m - 1, d) / 86400000)
}

function fromDayNum (n) {
  const dt = new Date(n * 86400000)
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

function toMin (t) {
  if (!t) return 0
  const [h, m] = t.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

function fromMin (n) {
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
}

export function addDays (dateStr, n) {
  const d = dayNum(dateStr)
  return Number.isNaN(d) ? '' : fromDayNum(d + n)
}

// The day a timed event ends on.
export function timedEndDate (ev) {
  if (ev.endDate && ev.endDate > ev.date) return ev.endDate
  if (ev.start && ev.end && ev.end < ev.start) return addDays(ev.date, 1)
  return ev.date
}

// True when a timed event ends on a later day than it starts.
export function isTimedMultiDay (ev) {
  return !!ev && !ev.allDay && !!ev.start && timedEndDate(ev) > ev.date
}

function bounds (ev) {
  const s = dayNum(ev.date) * 1440 + toMin(ev.start)
  const e = dayNum(timedEndDate(ev)) * 1440 + toMin(ev.end || ev.start)
  return [s, Math.max(e, s)]
}

// The part of a timed event that falls on `day`, in minutes from that day's
// midnight: { startMin, endMin, first, last }. `first` / `last` say whether the
// event starts / ends on this day. null when it does not touch the day.
export function timedSliceOn (ev, day) {
  const [s, e] = bounds(ev)
  const d0 = dayNum(day) * 1440
  const d1 = d0 + 1440
  if (s >= d1 || e < d0) return null
  if (e === d0 && s < d0) return null   // ends exactly at this day's midnight
  return {
    startMin: Math.max(s, d0) - d0,
    endMin: Math.min(e, d1) - d0,
    first: s >= d0,
    last: e <= d1,
  }
}

// For the editor: true when the end is not after the start.
export function endsBeforeStart ({ date, start, endDate, end }) {
  if (!date || !start || !end) return false
  const s = dayNum(date) * 1440 + toMin(start)
  const e = dayNum(endDate || date) * 1440 + toMin(end)
  return e <= s
}

// For the editor: move the start and keep the event's length. Returns the new
// { endDate, end } ('' endDate when it ends on the start day). A missing or
// non-positive length becomes one hour.
export function moveStartKeepLength (ev, nextDate, nextStart) {
  let len = 60
  if (ev.date && ev.start && ev.end) {
    const s = dayNum(ev.date) * 1440 + toMin(ev.start)
    const e = dayNum(ev.endDate || ev.date) * 1440 + toMin(ev.end)
    if (e > s) len = e - s
  }
  const ns = dayNum(nextDate) * 1440 + toMin(nextStart)
  const ne = ns + len
  const endDay = Math.floor(ne / 1440)
  const endDate = fromDayNum(endDay)
  return { endDate: endDate > nextDate ? endDate : '', end: fromMin(ne - endDay * 1440) }
}
