// Recurring-event expansion. Pure function — given a series template
// with `recurrence` + `recurrenceEnd` (or `repeatForever`), materialise
// occurrence records up to the 500-cap. When `repeatForever` is true,
// `recurrenceEnd` is ignored and a synthetic 12-month horizon from the
// start date is used; the bare worklet's `extendForeverSeries` boot hook
// re-extends the tail. See TODO #82 Phase 3.

import { withBirthdayTitle } from './birthdays.js'

export const FOREVER_INITIAL_WINDOW_MONTHS = 12

const _fmt = d => String(d.getFullYear()) + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0')
const _parse = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d) }

// The weekdays a weekly event repeats on (#257), numbered like getDay() and in
// week order, or null when it repeats on one day only. Weeks start on Monday
// here whatever the "Start week on" setting says, so every device gets the same
// dates from "every 2 weeks".
const _fromMonday = d => (d + 6) % 7
export function repeatDays (ev) {
  if ((ev?.recurrence !== 'weekly' && ev?.recurrence !== 'biweekly') || !Array.isArray(ev.recurrenceDays)) return null
  const days = [0, 1, 2, 3, 4, 5, 6].filter(d => ev.recurrenceDays.includes(d))
  return days.length > 1 ? days.sort((a, b) => _fromMonday(a) - _fromMonday(b)) : null
}

// The event as it is saved: the day of its own date is always one of the days,
// and an event that repeats on one day carries no list.
export function withRepeatDays ({ recurrenceDays, ...ev }) {
  if (!Array.isArray(recurrenceDays) || !ev.date) return ev
  const days = repeatDays({ ...ev, recurrenceDays: [...recurrenceDays, _parse(ev.date).getDay()] })
  return days ? { ...ev, recurrenceDays: days } : ev
}

// The chosen days after the event's date changed from one day to another.
export function moveRepeatDay (days, fromDate, toDate) {
  if (!Array.isArray(days) || !fromDate || !toDate) return days
  const from = _parse(fromDate).getDay()
  const to = _parse(toDate).getDay()
  return days.includes(to) ? days : [...days.filter(d => d !== from), to]
}

export function sameRepeatDays (a, b) {
  return JSON.stringify(repeatDays(a)) === JSON.stringify(repeatDays(b))
}

// The first date of a series made again after its weekdays changed: `date`, or
// the next one that is on a chosen day.
export function firstRepeatDate (date, ev) {
  const days = repeatDays(ev) ?? [_parse(ev.date).getDay()]
  const cur = _parse(date)
  while (!days.includes(cur.getDay())) cur.setDate(cur.getDate() + 1)
  return _fmt(cur)
}

// Step a Date in place by one cadence unit. Mutates `cur`. Pulled out so
// the boot-time tail-extension reuses the same step logic.
//
// The "Custom…" recurrence option (TODO #102) stores its cadence as one of the
// existing units (daily/weekly/monthly/yearly) plus `recurrenceInterval` (N),
// so "every 10 days" is recurrence:'daily', interval:10. Absent/<1 intervals
// fall back to 1, so events authored before the field existed — and peers on
// older builds — behave exactly as before. `biweekly` keeps its fixed 14-day
// step (a convenience preset that predates the interval field).
export function stepRecurrenceDate (cur, ev) {
  const n = Math.max(1, Math.floor(Number(ev.recurrenceInterval)) || 1)
  const days = repeatDays(ev)
  if (days) {
    const today = _fromMonday(cur.getDay())
    const next = days.map(_fromMonday).find(d => d > today)
    const weeks = ev.recurrence === 'biweekly' ? 2 : n
    cur.setDate(cur.getDate() + (next !== undefined ? next - today : 7 * weeks - today + _fromMonday(days[0])))
  }
  else if (ev.recurrence === 'daily')         cur.setDate(cur.getDate() + n)
  else if (ev.recurrence === 'weekly')   cur.setDate(cur.getDate() + 7 * n)
  else if (ev.recurrence === 'biweekly') cur.setDate(cur.getDate() + 14)
  else if (ev.recurrence === 'monthly')  cur.setMonth(cur.getMonth() + n)
  else if (ev.recurrence === 'monthly-nth') {
    cur.setDate(1); cur.setMonth(cur.getMonth() + 1)
    const wd = ev.recurrenceWeekday ?? 0; const nth = ev.recurrenceNth ?? 1
    let count = 0
    while (true) {
      if (cur.getDay() === wd) { count++; if (count === nth) break }
      cur.setDate(cur.getDate() + 1)
    }
  }
  else if (ev.recurrence === 'yearly')   cur.setFullYear(cur.getFullYear() + n)
}

// `skipDates`: a Set of days without an occurrence, from a calendar file. Not
// stored.
export function expandRecurring ({ skipDates, ...ev }) {
  if (!ev.recurrence || ev.recurrence === 'none') return [ev]
  if (!ev.recurrenceEnd && !ev.repeatForever) return [ev]
  const start = _parse(ev.date)
  const end = ev.repeatForever
    ? new Date(start.getFullYear(), start.getMonth() + FOREVER_INITIAL_WINDOW_MONTHS, start.getDate())
    : _parse(ev.recurrenceEnd)
  let cur = new Date(start)
  if (cur > end) return [ev]
  const recurrenceId = ev.id
  const out = []
  let i = 0
  while (cur <= end && i < 500) {
    // A birthday's title carries the age for its own year (#182).
    if (!skipDates?.has(_fmt(cur))) out.push(withBirthdayTitle({ ...ev, id: i === 0 ? ev.id : ev.id + '_r' + i, date: _fmt(cur), recurrenceId }))
    stepRecurrenceDate(cur, ev)
    i++
  }
  return out
}

// "This & Future" when deleting (#257): the occurrences to delete, and the ones
// that stay with the end of the series set to the last date left. Without that
// end a forever series would be topped up again.
export function planDeleteFuture (events, ev) {
  const series = events.filter(e => !e.isShadow && e.recurrenceId === ev.recurrenceId)
  const gone = series.filter(e => e.date >= ev.date)
  const kept = series.filter(e => e.date < ev.date)
  const last = kept.reduce((d, e) => e.date > d ? e.date : d, '')
  const ended = kept
    .filter(e => e.repeatForever || !e.recurrenceEnd || e.recurrenceEnd > last)
    .map(e => ({ ...e, repeatForever: false, recurrenceEnd: last }))
  return { gone, ended }
}

// Tail extension for `repeatForever` series (TODO #82 Phase 3). Moved here
// from the phone's App.jsx for #183: the desktop never extended them, so a
// desktop-only user's forever series (birthdays included) ended a year in.
//
// Re-extend when the latest materialised occurrence is within this many days
// of `now`; add another year of occurrences each time.
export const FOREVER_REEXTEND_THRESHOLD_DAYS = 90
export const FOREVER_EXTEND_WINDOW_MONTHS = 12

// The occurrences to add: for any series whose latest occurrence is still
// flagged `repeatForever: true` and falls inside the threshold window, the
// next year of them. Pure; the caller saves them.
//
// Only the LATEST occurrence's flag matters. If a user toggled forever OFF
// with scope='future' at some midpoint, every occurrence at or after that
// point is now forever=false, so the latest is forever=false and we skip
// extension - the series ends naturally at its materialized tail. Mixed
// flags (e.g. r0..r9 true, r10..r364 false) are handled correctly by this
// rule without any special-casing.
export function planForeverExtensions (events, now = new Date()) {
  if (!Array.isArray(events)) return []
  const thresholdMs = FOREVER_REEXTEND_THRESHOLD_DAYS * 24 * 60 * 60 * 1000

  // Group ALL series occurrences (regardless of flag) so we can inspect the
  // latest's flag below.
  const seriesMap = new Map()
  for (const ev of events) {
    if (!ev || ev.isShadow || !ev.recurrenceId) continue
    if (!seriesMap.has(ev.recurrenceId)) seriesMap.set(ev.recurrenceId, [])
    seriesMap.get(ev.recurrenceId).push(ev)
  }

  const newOccurrences = []
  for (const [rid, occurrences] of seriesMap) {
    occurrences.sort((a, b) => a.date.localeCompare(b.date))
    const last = occurrences[occurrences.length - 1]
    if (!last.repeatForever) continue
    const lastDate = _parse(last.date)
    if (lastDate.getTime() - now.getTime() > thresholdMs) continue

    let maxIdx = 0
    for (const occ of occurrences) {
      const m = occ.id.match(/_r(\d+)$/)
      if (m) maxIdx = Math.max(maxIdx, parseInt(m[1], 10))
    }

    const target = new Date(lastDate.getFullYear(), lastDate.getMonth() + FOREVER_EXTEND_WINDOW_MONTHS, lastDate.getDate())
    const cur = new Date(lastDate)
    let i = maxIdx
    let added = 0
    const HARD_CAP = 500
    while (added < HARD_CAP) {
      stepRecurrenceDate(cur, last)
      if (cur > target) break
      i++
      added++
      newOccurrences.push(withBirthdayTitle({
        ...last,
        id: rid + '_r' + i,
        date: _fmt(cur),
        recurrenceId: rid,
      }))
    }
  }
  return newOccurrences
}

// Date-formatting helpers exported for callers that need to align dates
// with expandRecurring's output (e.g. extendForeverSeries in bare.js).
export const fmtDate = _fmt
export const parseDate = _parse
