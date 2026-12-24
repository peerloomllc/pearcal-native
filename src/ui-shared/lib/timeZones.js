// Time zones in calendar files. PearCal stores wall-clock times without a zone,
// so a time written in another zone is converted to this device's when read.

import { timedEndDate } from './timedSpan.js'

// Outlook and Exchange write Windows zone names.
const WINDOWS_ZONES = {
  'Hawaiian Standard Time': 'Pacific/Honolulu', 'Alaskan Standard Time': 'America/Anchorage',
  'Pacific Standard Time': 'America/Los_Angeles', 'US Mountain Standard Time': 'America/Phoenix',
  'Mountain Standard Time': 'America/Denver', 'Central Standard Time': 'America/Chicago',
  'Central Standard Time (Mexico)': 'America/Mexico_City', 'Canada Central Standard Time': 'America/Regina',
  'Central America Standard Time': 'America/Guatemala', 'SA Pacific Standard Time': 'America/Bogota',
  'Eastern Standard Time': 'America/New_York', 'US Eastern Standard Time': 'America/Indianapolis',
  'Atlantic Standard Time': 'America/Halifax', 'SA Western Standard Time': 'America/La_Paz',
  'Pacific SA Standard Time': 'America/Santiago', 'Venezuela Standard Time': 'America/Caracas',
  'Newfoundland Standard Time': 'America/St_Johns', 'E. South America Standard Time': 'America/Sao_Paulo',
  'Argentina Standard Time': 'America/Buenos_Aires', 'SA Eastern Standard Time': 'America/Cayenne',
  'Azores Standard Time': 'Atlantic/Azores', 'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'GMT Standard Time': 'Europe/London', 'Morocco Standard Time': 'Africa/Casablanca',
  'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw', 'Romance Standard Time': 'Europe/Paris',
  'W. Central Africa Standard Time': 'Africa/Lagos', 'E. Europe Standard Time': 'Europe/Chisinau',
  'FLE Standard Time': 'Europe/Kiev', 'GTB Standard Time': 'Europe/Bucharest',
  'South Africa Standard Time': 'Africa/Johannesburg', 'Egypt Standard Time': 'Africa/Cairo',
  'Israel Standard Time': 'Asia/Jerusalem', 'Middle East Standard Time': 'Asia/Beirut',
  'Turkey Standard Time': 'Europe/Istanbul', 'Russian Standard Time': 'Europe/Moscow',
  'Arab Standard Time': 'Asia/Riyadh', 'Arabic Standard Time': 'Asia/Baghdad',
  'E. Africa Standard Time': 'Africa/Nairobi', 'Iran Standard Time': 'Asia/Tehran',
  'Arabian Standard Time': 'Asia/Dubai', 'Pakistan Standard Time': 'Asia/Karachi',
  'India Standard Time': 'Asia/Calcutta', 'Nepal Standard Time': 'Asia/Katmandu',
  'Bangladesh Standard Time': 'Asia/Dhaka', 'SE Asia Standard Time': 'Asia/Bangkok',
  'China Standard Time': 'Asia/Shanghai', 'Singapore Standard Time': 'Asia/Singapore',
  'Taipei Standard Time': 'Asia/Taipei', 'W. Australia Standard Time': 'Australia/Perth',
  'Tokyo Standard Time': 'Asia/Tokyo', 'Korea Standard Time': 'Asia/Seoul',
  'Cen. Australia Standard Time': 'Australia/Adelaide', 'AUS Central Standard Time': 'Australia/Darwin',
  'E. Australia Standard Time': 'Australia/Brisbane', 'AUS Eastern Standard Time': 'Australia/Sydney',
  'Tasmania Standard Time': 'Australia/Hobart', 'New Zealand Standard Time': 'Pacific/Auckland',
}

const formats = new Map() // zone -> Intl.DateTimeFormat, or null for an unknown zone

function formatFor (zone) {
  if (!formats.has(zone)) {
    let f = null
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23',
        year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
      })
    } catch { /* unknown zone */ }
    formats.set(zone, f)
  }
  return formats.get(zone)
}

// The zone a TZID names, or null when it is not one we know. Some programs put
// a path in front: /freeassociation.sourceforge.net/Europe/Berlin.
export function resolveZone (tzid) {
  const name = String(tzid ?? '').replace(/^"|"$/g, '').trim()
  if (!name) return null
  if (WINDOWS_ZONES[name]) return WINDOWS_ZONES[name]
  const parts = name.split('/').filter(Boolean)
  for (const n of [parts.length, 3, 2]) {
    const tail = parts.slice(-n).join('/')
    if (formatFor(tail)) return tail
  }
  return null
}

const pad = n => String(n).padStart(2, '0')

// The wall clock in `zone` at a moment, as if it were UTC, in ms.
function wallMs (ms, zone) {
  const p = {}
  for (const { type, value } of formatFor(zone).formatToParts(new Date(ms))) p[type] = +value
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute)
}

// 'YYYY-MM-DD' + 'HH:MM' moved from one zone to another. Without `to`, to this
// device's own zone.
export function convertTime (date, time, from, to) {
  const target = Date.parse(date + 'T' + time + ':00Z')
  if (Number.isNaN(target) || !formatFor(from)) return { date, time }
  let ms = target
  for (let i = 0; i < 2; i++) ms += target - wallMs(ms, from)
  if (to) {
    const s = new Date(wallMs(ms, to)).toISOString()
    return { date: s.slice(0, 10), time: s.slice(11, 16) }
  }
  const d = new Date(ms)
  return {
    date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
    time: pad(d.getHours()) + ':' + pad(d.getMinutes()),
  }
}

// A timed event with a `zone`, in this device's time (or in `to`) and without it.
export function eventToLocal ({ zone, ...ev }, to) {
  if (!zone || !ev.start) return ev
  const s = convertTime(ev.date, ev.start, zone, to)
  const out = { ...ev, date: s.date, start: s.time }
  if (ev.end) {
    const e = convertTime(timedEndDate(ev), ev.end, zone, to)
    out.end = e.time
    // A repeating event ends the next day by having its end before its start.
    if (!ev.recurrence || ev.recurrence === 'none') out.endDate = e.date > s.date ? e.date : ''
  }
  return out
}
