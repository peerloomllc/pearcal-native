// ICS / iCalendar parser + generator. Pure functions — no React, no DOM.
// Lifted unchanged from src/ui/App.jsx during the desktop-renderer fork
// so both UIs can import without dragging the whole calendar component.

import { expandRecurring, stepRecurrenceDate, repeatDays, sameRepeatDays, fmtDate, parseDate } from './recurring.js'
import { withBirthdayTitle, birthdayTitle } from './birthdays.js'
import { timedEndDate, addDays } from './timedSpan.js'
import { resolveZone, convertTime, eventToLocal } from './timeZones.js'

function _icsUnescape (s) {
  return s.replace(/\\n/g, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\')
}

function _icsParseDate (s) {
  // YYYYMMDD → YYYY-MM-DD
  const d = s.slice(0, 8)
  return d.slice(0,4) + '-' + d.slice(4,6) + '-' + d.slice(6,8)
}

function _icsParseDateTime (s, params = '') {
  // YYYYMMDDTHHMMSS[Z]
  const tzid = params.match(/(?:^|;)TZID=("[^"]*"|[^;]*)/i)
  return {
    zone: /Z$/i.test(s.trim()) ? 'UTC' : tzid ? resolveZone(tzid[1]) : null,
    date: s.slice(0,4) + '-' + s.slice(4,6) + '-' + s.slice(6,8),
    time: s.slice(9,11) + ':' + s.slice(11,13),
  }
}

// RRULE weekday codes, indexed like Date.getDay().
const _WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

// Map an RRULE onto the recurrence fields PearCal stores (#184), or null when
// PearCal cannot represent it, in which case the event imports as a one-off on
// its DTSTART like it always did. BY* parts that only restate DTSTART are
// accepted, since that is how Yandex and others write a plain yearly date.
// A forever series whose DTSTART is years back starts from the first
// occurrence this year instead, the way a new birthday does, so the calendar
// is not filled from 1990 one year at a time. `budget.steps` limits how many
// dates may be counted through for that, over a whole file (TODO #281).
const MAX_RULE_STEPS = 2000000
export function rruleToRecurrence (rrule, date, today = new Date(), budget = { steps: MAX_RULE_STEPS }) {
  const parts = {}
  for (const kv of String(rrule || '').split(';')) {
    const eq = kv.indexOf('=')
    if (eq > 0) parts[kv.slice(0, eq).toUpperCase()] = kv.slice(eq + 1).toUpperCase()
  }
  const start = parseDate(date)
  const interval = parts.INTERVAL ? parseInt(parts.INTERVAL, 10) : 1
  if (!(interval >= 1)) return null
  for (const k of Object.keys(parts)) {
    if (!['FREQ', 'INTERVAL', 'UNTIL', 'COUNT', 'WKST', 'BYDAY', 'BYMONTH', 'BYMONTHDAY'].includes(k)) return null
  }
  if (parts.UNTIL && parts.COUNT) return null
  const monthOk = !parts.BYMONTH || parts.BYMONTH === String(start.getMonth() + 1)
  const dayOk = !parts.BYMONTHDAY || parts.BYMONTHDAY === String(start.getDate())
  const wd = _WEEKDAYS[start.getDay()]

  const rec = { recurrence: null, recurrenceInterval: 1, recurrenceNth: 0, recurrenceWeekday: 0 }
  if (parts.FREQ === 'DAILY') {
    if (parts.BYDAY || parts.BYMONTH || parts.BYMONTHDAY) return null
    rec.recurrence = 'daily'; rec.recurrenceInterval = interval
  } else if (parts.FREQ === 'WEEKLY') {
    if (parts.BYMONTH || parts.BYMONTHDAY) return null
    if (interval === 2) rec.recurrence = 'biweekly'
    else { rec.recurrence = 'weekly'; rec.recurrenceInterval = interval }
    if (parts.BYDAY && parts.BYDAY !== wd) {
      const days = parts.BYDAY.split(',').map(d => _WEEKDAYS.indexOf(d))
      if (days.includes(-1) || !days.includes(start.getDay())) return null
      rec.recurrenceDays = days
      // PearCal's weeks start on Monday. Another start only matters when weeks
      // are skipped and it puts the days in another order.
      const weekStart = parts.WKST ? _WEEKDAYS.indexOf(parts.WKST) : 1
      const order = repeatDays(rec)
      if (interval > 1 && order && order.some((d, i) => i && (d - weekStart + 7) % 7 < (order[i - 1] - weekStart + 7) % 7)) return null
      if (order) rec.recurrenceDays = order
      else delete rec.recurrenceDays
    }
  } else if (parts.FREQ === 'MONTHLY') {
    if (parts.BYMONTH || !dayOk) return null
    if (parts.BYDAY) {
      // One weekday with an ordinal, e.g. 2MO. The 5th and the last (-1) are
      // left out: PearCal's monthly-nth step cannot skip a month without one.
      const m = parts.BYDAY.match(/^\+?([1-4])([A-Z]{2})$/)
      const nth = Math.ceil(start.getDate() / 7)
      if (!m || interval !== 1 || parts.BYMONTHDAY || m[2] !== wd || Number(m[1]) !== nth) return null
      rec.recurrence = 'monthly-nth'; rec.recurrenceNth = nth; rec.recurrenceWeekday = start.getDay()
    } else {
      rec.recurrence = 'monthly'; rec.recurrenceInterval = interval
    }
  } else if (parts.FREQ === 'YEARLY') {
    if (parts.BYDAY || !monthOk || !dayOk) return null
    rec.recurrence = 'yearly'; rec.recurrenceInterval = interval
  } else {
    return null
  }

  if (parts.UNTIL) {
    if (!/^\d{8}/.test(parts.UNTIL)) return null
    return { ...rec, date, recurrenceEnd: _icsParseDate(parts.UNTIL), repeatForever: false }
  }
  if (parts.COUNT) {
    const count = parseInt(parts.COUNT, 10)
    if (!(count >= 1)) return null
    const cur = new Date(start)
    for (let i = 1; i < Math.min(count, 10000) && budget.steps-- > 0; i++) stepRecurrenceDate(cur, rec)
    return { ...rec, date, recurrenceEnd: fmtDate(cur), repeatForever: false }
  }
  const yearStart = new Date(today.getFullYear(), 0, 1)
  const cur = new Date(start)
  while (cur < yearStart) {
    if (budget.steps-- <= 0) return null
    stepRecurrenceDate(cur, rec)
  }
  return { ...rec, date: fmtDate(cur), recurrenceEnd: '', repeatForever: true }
}

// The calendar's own name, from X-WR-CALNAME, used to name a new personal
// calendar on import (TODO #189). Null when the file has none.
export function icsCalendarName (text) {
  const unfolded = String(text ?? '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '')
  const m = unfolded.match(/^X-WR-CALNAME(?:;[^:\r\n]*)?:(.*)$/m)
  if (!m) return null
  const name = m[1].replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ').trim()
  return name || null
}

// A series read in another zone, as a series in this device's zone.
function _seriesToLocal (ev) {
  const out = eventToLocal(ev)
  const days = Math.round((parseDate(out.date) - parseDate(ev.date)) / 86400000)
  if (!days) return out
  if (out.recurrenceEnd) out.recurrenceEnd = addDays(out.recurrenceEnd, days)
  if (out.skipDates) out.skipDates = new Set([...out.skipDates].map(d => addDays(d, days)))
  if (out.recurrence === 'monthly-nth') {
    const d = parseDate(out.date)
    out.recurrenceNth = Math.min(4, Math.ceil(d.getDate() / 7))
    out.recurrenceWeekday = d.getDay()
  }
  if (out.recurrenceDays) {
    const moved = out.recurrenceDays.map(d => (d + days + 7) % 7)
    // Skipping weeks, a day that crosses into another week no longer fits the
    // rule, so the event comes in once.
    const skips = out.recurrence === 'biweekly' || out.recurrenceInterval > 1
    out.recurrenceDays = moved
    if (skips && String(repeatDays(out)) !== String(moved)) {
      delete out.recurrenceDays
      Object.assign(out, { recurrence: 'none', recurrenceEnd: '', repeatForever: false })
    }
  }
  return out
}

// Times written in another time zone come back in this device's, unless
// `keepZone` is set: then they stay as written, with the event's `zone`, for a
// caller that repeats the event first and converts each date (eventToLocal).
export function parseIcs (text, today = new Date(), { keepZone = false } = {}) {
  const entries = _readEntries(text)
  // A series, and the entries that replace one of its dates (RECURRENCE-ID).
  const series = new Map()
  for (const cur of entries) if (cur.uid && !cur.replaces) series.set(cur.uid, cur)
  for (const cur of entries) {
    const of = cur.replaces && series.get(cur.uid)
    if (!of) continue
    of.skips.push(cur.replaces)
    if (!cur.title) cur.title = of.title
  }

  const events = []
  const budget = { steps: MAX_RULE_STEPS }
  for (const cur of entries) {
    if (cur.cancelled || !cur.title || !cur.date) continue
    const { rrule, skips, replaces, cancelled, _endDay: endDay, _endZone, ...ev } = cur
    let _endDay = endDay
    if (ev.zone && _endZone && _endZone !== ev.zone && ev.end) {
      const e = convertTime(_endDay, ev.end, _endZone, ev.zone)
      _endDay = e.date
      ev.end = e.time
    }
    if (ev.allDay && !(ev.endDate > ev.date)) delete ev.endDate
    // A one-off timed event that ends on a later day (TODO #198).
    if (!rrule && !ev.allDay && _endDay && _endDay > ev.date) ev.endDate = _endDay
    if (replaces && ev.uid) {
      ev.seriesUid = ev.uid
      ev.uid += '_' + _icsDate(_dayInZone(replaces, series.get(ev.uid)?.zone))
    }
    // The dates without an occurrence, in the event's own zone.
    const skipDates = new Set(skips.map(d => _dayInZone(d, ev.zone)))
    // UNTIL is in UTC; its day counts in the event's own zone.
    const rule = ev.zone && rrule
      ? rrule.replace(/UNTIL=(\d{8}T\d{6})Z/i, (_, u) => {
        const w = _icsParseDateTime(u)
        return 'UNTIL=' + _icsDate(convertTime(w.date, w.time, 'UTC', ev.zone).date)
      })
      : rrule
    const rec = rule ? rruleToRecurrence(rule, ev.date, today, budget) : null
    if (!rec && skipDates.has(ev.date)) continue
    if (rec && ev.endDate && rec.date !== ev.date) {
      // A forever series moved its start up to this year; keep the span.
      const days = Math.round((parseDate(rec.date) - parseDate(ev.date)) / 86400000)
      ev.endDate = addDays(ev.endDate, days)
    }
    const full = rec ? { ...ev, ...rec, ...(skipDates.size && { skipDates }) } : ev
    events.push(keepZone || !full.zone ? full : rec ? _seriesToLocal(full) : eventToLocal(full))
  }
  return events
}

// The day a date from the file falls on in `zone`.
function _dayInZone (d, zone) {
  return d.zone && zone && d.zone !== zone ? convertTime(d.date, d.time, d.zone, zone).date : d.date
}

// The file's VEVENTs as written, one object each.
function _readEntries (text) {
  // Unfold folded lines (continuation lines begin with space or tab)
  const unfolded = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '')
  const lines = unfolded.split(/\r\n|\r|\n/)
  const entries = []
  let cur = null
  let inside = null // a part of an event with its own properties, such as VALARM

  for (const raw of lines) {
    const line = raw.trim()
    if (line === 'BEGIN:VEVENT') { cur = { skips: [] }; inside = null; continue }
    if (line === 'END:VEVENT') { if (cur) entries.push(cur); cur = null; continue }
    if (!cur) continue
    if (inside) { if (line === 'END:' + inside) inside = null; continue }
    if (line.startsWith('BEGIN:')) { inside = line.slice(6); continue }

    const colonIdx = raw.indexOf(':')
    if (colonIdx < 0) continue
    const keyPart = raw.slice(0, colonIdx)
    const value   = raw.slice(colonIdx + 1)
    const semiIdx = keyPart.indexOf(';')
    const key     = semiIdx >= 0 ? keyPart.slice(0, semiIdx) : keyPart
    const params  = semiIdx >= 0 ? keyPart.slice(semiIdx + 1) : ''

    if (key === 'SUMMARY')     { cur.title    = _icsUnescape(value) }
    else if (key === 'DESCRIPTION') { cur.desc = _icsUnescape(value) }
    else if (key === 'LOCATION')    { cur.location = _icsUnescape(value) }
    else if (key === 'URL')         { cur.meetingLink = _icsUnescape(value) }
    else if (key === 'UID')         { cur.uid = value }
    else if (key === 'RRULE')       { cur.rrule = value }
    else if (key === 'X-PEARCAL-GROUPS') {
      cur.groups = value.split(',').map(s => s.trim()).filter(Boolean)
    }
    else if (key === 'DTSTART') {
      const allDay = params.includes('VALUE=DATE') || /^\d{8}$/.test(value)
      if (allDay) {
        cur.date   = _icsParseDate(value)
        cur.allDay = true
      } else {
        const { date, time, zone } = _icsParseDateTime(value, params)
        cur.date   = date
        cur.start  = time
        if (zone) cur.zone = zone
        cur.allDay = false
      }
    } else if (key === 'DTEND') {
      const allDay = params.includes('VALUE=DATE') || /^\d{8}$/.test(value)
      if (allDay) {
        // DTEND is exclusive for DATE values — subtract one day to get inclusive end
        cur.endDate = addDays(_icsParseDate(value), -1)
      } else {
        const p = _icsParseDateTime(value, params)
        cur.end = p.time
        cur._endDay = p.date
        cur._endZone = p.zone
      }
    }
    else if (key === 'STATUS')        { cur.cancelled = /^CANCELLED$/i.test(value.trim()) }
    else if (key === 'EXDATE')        { for (const d of value.split(',')) cur.skips.push(_icsParseDateTime(d.trim(), params)) }
    else if (key === 'RECURRENCE-ID') { cur.replaces = _icsParseDateTime(value.trim(), params) }
  }
  return entries
}

// The most events one calendar file or web calendar may bring in (TODO #281).
export const MAX_CALENDAR_EVENTS = 20000

// The events that fit and all their occurrences, in the order of the file, and
// how many events were left out. Those that ended longest ago go first.
export function fitEvents (events, max = MAX_CALENDAR_EVENTS) {
  const last = events.map(ev => ev.repeatForever ? '9999' : ev.recurrenceEnd || ev.endDate || ev.date)
  const order = events.map((_, i) => i).sort((a, b) => last[a] === last[b] ? a - b : last[a] < last[b] ? 1 : -1)
  const fits = []
  let n = 0
  for (const i of order) {
    const occs = expandRecurring(events[i])
    if (n + occs.length > max) break
    n += occs.length
    fits[i] = occs
  }
  const kept = events.filter((_, i) => fits[i])
  return { events: kept, occurrences: fits.filter(Boolean).flat(), left: events.length - kept.length }
}

// Which of the groups named by the file (X-PEARCAL-GROUPS) we are actually a
// member of. Only a PearCal-exported .ics carries that property, so a file from
// Google/Apple/Outlook returns an empty set and the caller knows there is no
// "keep what the file says" option worth offering.
export function icsFileGroups (events, groupIds) {
  const memberIds = groupIds instanceof Set ? groupIds : new Set(groupIds ?? [])
  const ids = new Set()
  for (const ev of events ?? []) {
    if (!Array.isArray(ev.groups)) continue
    for (const gid of ev.groups) if (memberIds.has(gid)) ids.add(gid)
  }
  return ids
}

// Decide where each parsed event lands, and which ones we already have.
//
// `dest` is the user's answer to the import prompt:
//   'file'      keep the groups the .ics declared (dropping any we left)
//   'personal'  every event private to this device's owner
//   <groupId>   share every event with that one group
//
// Unknown group ids never survive: a file can name a group we are not in, and
// writing an event into it would strand the event where nobody can read it.
export function routeIcsImport (events, { dest = 'personal', groupIds = [], existingEventIds } = {}) {
  const memberIds = groupIds instanceof Set ? groupIds : new Set(groupIds ?? [])
  const existing = existingEventIds instanceof Set ? existingEventIds : new Set(existingEventIds ?? [])
  return (events ?? []).map(ev => {
    const uid = ev.uid ? ev.uid.replace(/@pearcal$/, '') : null
    // A changed date of a series that is here already would show twice.
    const skipped = !!(uid && (existing.has(uid) || existing.has(ev.seriesUid)))
    let keptGroups
    if (dest === 'file') {
      keptGroups = Array.isArray(ev.groups) ? ev.groups.filter(gid => memberIds.has(gid)) : []
    } else if (dest === 'personal') {
      keptGroups = []
    } else {
      keptGroups = memberIds.has(dest) ? [dest] : []
    }
    return { ev, uid, skipped, keptGroups }
  })
}

function _icsEscape (s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n')
}

function _icsDate (dateStr) {
  return dateStr.replace(/-/g, '')
}

function _icsDateTime (dateStr, timeStr) {
  // Returns YYYYMMDDTHHMMSS (local time, no Z — avoids TZ conversion issues)
  return dateStr.replace(/-/g, '') + 'T' + timeStr.replace(/:/g, '') + '00'
}

// The fields that make two occurrences "the same event" for export.
function _occKey (ev) {
  return JSON.stringify([ev.title, !!ev.allDay, ev.start || '', ev.end || '', ev.desc || '',
    ev.location || '', ev.meetingLink || '', [...(ev.groups || [])].sort()])
}

// What the series' rule produces, judged from its first occurrence. A bounded
// series is exactly what expandRecurring made; a forever one runs to the last
// occurrence materialised so far.
function _expectedOccurrences (first, last) {
  if (!first.repeatForever) return expandRecurring({ ...first, recurrenceId: undefined })
  const out = []
  const cur = parseDate(first.date)
  const end = parseDate(last.date)
  while (cur <= end && out.length < 5000) {
    out.push(withBirthdayTitle({ ...first, date: fmtDate(cur) }))
    stepRecurrenceDate(cur, first)
  }
  return out
}

// One series as a single VEVENT + RRULE, or null when its stored occurrences
// no longer match the rule (one was edited, moved or deleted on its own). Those
// series export one VEVENT per occurrence, which older versions read too. They
// don't know EXDATE and RECURRENCE-ID and would show the edited dates twice.
function _collapseSeries (occs) {
  const sorted = [...occs].sort((a, b) => a.date.localeCompare(b.date))
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  if (!first.recurrence || first.recurrence === 'none') return null
  if (!first.repeatForever && !first.recurrenceEnd) return null
  const ruleKeys = ['recurrence', 'recurrenceInterval', 'recurrenceNth', 'recurrenceWeekday', 'recurrenceEnd', 'repeatForever', 'endDate']
  if (sorted.some(o => ruleKeys.some(k => (o[k] ?? '') !== (first[k] ?? '')) || !sameRepeatDays(o, first))) return null
  const expected = _expectedOccurrences(first, last)
  if (expected.length !== sorted.length) return null
  for (let i = 0; i < sorted.length; i++) {
    if (expected[i].date !== sorted[i].date || _occKey(expected[i]) !== _occKey(sorted[i])) return null
  }

  const n = Math.max(1, Math.floor(Number(first.recurrenceInterval)) || 1)
  let rule
  if (first.recurrence === 'daily') rule = 'FREQ=DAILY'
  else if (first.recurrence === 'weekly') rule = 'FREQ=WEEKLY'
  else if (first.recurrence === 'biweekly') rule = 'FREQ=WEEKLY;INTERVAL=2'
  else if (first.recurrence === 'monthly') rule = 'FREQ=MONTHLY'
  else if (first.recurrence === 'monthly-nth') {
    rule = 'FREQ=MONTHLY;BYDAY=' + (first.recurrenceNth ?? 1) + _WEEKDAYS[first.recurrenceWeekday ?? 0]
  } else if (first.recurrence === 'yearly') rule = 'FREQ=YEARLY'
  else return null
  if (n > 1 && ['daily', 'weekly', 'monthly', 'yearly'].includes(first.recurrence)) rule += ';INTERVAL=' + n
  const days = repeatDays(first)
  if (days) rule += ';BYDAY=' + days.map(d => _WEEKDAYS[d]).join(',')
  // UNTIL takes the same value type as DTSTART (RFC 5545 3.3.10).
  if (!first.repeatForever) {
    rule += ';UNTIL=' + _icsDate(first.recurrenceEnd) + (first.allDay ? '' : 'T235959')
  }
  // A birthday's first occurrence carries that year's age; the series doesn't.
  const title = first.birthday ? birthdayTitle({ ...first.birthday, year: null }, first.date) : first.title
  return { ...first, id: first.recurrenceId, title, rrule: rule }
}

export function generateIcs (events) {
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PeerLoom LLC//PearCal//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ]
  // Occurrences of one series collapse back into a single VEVENT with an
  // RRULE (#184), so a round trip keeps the series and a forever series keeps
  // its later years.
  const bySeries = new Map()
  for (const ev of events) {
    if (!ev.recurrenceId || ev.isShadow) continue
    if (!bySeries.has(ev.recurrenceId)) bySeries.set(ev.recurrenceId, [])
    bySeries.get(ev.recurrenceId).push(ev)
  }
  const out = []
  const emitted = new Set()
  for (const ev of events) {
    const occs = !ev.isShadow && ev.recurrenceId ? bySeries.get(ev.recurrenceId) : null
    if (!occs) { out.push(ev); continue }
    if (emitted.has(ev.recurrenceId)) continue
    emitted.add(ev.recurrenceId)
    const series = _collapseSeries(occs)
    if (series) out.push(series)
    else out.push(...occs)
  }

  for (const ev of out) {
    lines.push('BEGIN:VEVENT')
    lines.push('UID:' + ev.id + '@pearcal')
    lines.push('DTSTAMP:' + now)
    if (ev.allDay) {
      lines.push('DTSTART;VALUE=DATE:' + _icsDate(ev.date))
      // DTEND is exclusive for all-day events
      lines.push('DTEND;VALUE=DATE:' + _icsDate(addDays(ev.endDate || ev.date, 1)))
    } else {
      lines.push('DTSTART:' + _icsDateTime(ev.date, ev.start || '00:00'))
      if (ev.end) lines.push('DTEND:' + _icsDateTime(timedEndDate(ev), ev.end))
    }
    if (ev.rrule) lines.push('RRULE:' + ev.rrule)
    lines.push('SUMMARY:' + _icsEscape(ev.title))
    if (ev.desc)     lines.push('DESCRIPTION:' + _icsEscape(ev.desc))
    if (ev.location)    lines.push('LOCATION:' + _icsEscape(ev.location))
    if (ev.meetingLink) lines.push('URL:' + _icsEscape(ev.meetingLink))
    if (Array.isArray(ev.groups) && ev.groups.length) {
      lines.push('X-PEARCAL-GROUPS:' + ev.groups.join(','))
    }
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

// Files for the desktop's automatic export (#186): one .ics per chosen
// calendar, rewritten whenever events change so a local tool such as a home
// AI agent can read the calendar. `calendarIds` holds 'personal' and/or group
// ids. An event shared with two chosen groups appears in both files. Holidays
// are left out, as in the manual export. File names come from the calendar
// name so they read well in a folder; a clash gets the group id appended.
//
// TODO #189: 'personal' still means every personal event, so settings saved
// before personal calendars keep working. 'personal:{calendarId}' picks one
// personal calendar; `personalCalendars` supplies their names.
export function autoExportFiles (events, groups, calendarIds, personalCalendars = [], opts = {}) {
  const chosen = new Set(calendarIds ?? [])
  const ext = opts?.encrypted ? '.ics.enc' : '.ics'
  const cals = []
  if (chosen.has('personal')) cals.push({ id: 'personal', name: 'Personal' })
  for (const c of personalCalendars ?? []) {
    if (chosen.has('personal:' + c.id)) cals.push({ id: 'personal:' + c.id, calendarId: c.id, name: c.name || c.id })
  }
  for (const g of groups ?? []) if (chosen.has(g.id)) cals.push({ id: g.id, name: g.name || g.id })
  const own = (events ?? []).filter(e => !e.id?.startsWith('holiday-'))
  const used = new Set()
  return cals.map(cal => {
    const slug = String(cal.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'calendar'
    let name = 'pearcal-' + slug + ext
    if (used.has(name)) name = 'pearcal-' + slug + '-' + String(cal.id).replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toLowerCase() + ext
    used.add(name)
    const personal = own.filter(e => !Array.isArray(e.groups) || e.groups.length === 0)
    const evs = cal.id === 'personal'
      ? personal
      : cal.calendarId
        ? personal.filter(e => (e.calendarId || 'default') === cal.calendarId)
        : own.filter(e => Array.isArray(e.groups) && e.groups.includes(cal.id))
    return { name, content: generateIcs(evs) }
  })
}

// Fingerprint of an exported file that ignores DTSTAMP (the export time), so
// the phones' automatic export (#187) can tell an unchanged calendar from a
// changed one without reading the file back. djb2 over the stripped text.
export function icsFingerprint (content) {
  const s = String(content ?? '').replace(/^DTSTAMP:.*$/gm, '')
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36) + ':' + s.length
}

// Which files to write and which earlier ones to delete. `prev` maps file
// name to the fingerprint last written. Only names in `prev` are ever
// deleted, so files the user keeps in the same folder are left alone.
export function planAutoExport (files, prev = {}) {
  const fingerprints = {}
  const write = []
  for (const f of files ?? []) {
    const fp = icsFingerprint(f.content)
    fingerprints[f.name] = fp
    if (prev[f.name] !== fp) write.push(f)
  }
  const remove = Object.keys(prev).filter(name => !(name in fingerprints))
  return { write, remove, fingerprints }
}
