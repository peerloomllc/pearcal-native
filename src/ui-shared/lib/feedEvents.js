// Also loaded by bare.js for the home-screen widget, so no React and no DOM.
import { parseIcs, fitEvents } from './ics.js'
import { eventToLocal } from './timeZones.js'

export const DEFAULT_FEED_COLOR = '#4BBDCC'

// Read-only PearCal events from one feed's text, recurrences expanded. Times are
// in `tzName`, or without it in this device's zone.
export function feedEvents (sub, text, today = new Date(), tzName = undefined) {
  return readFeed(sub, text, today, tzName).events
}

// `left`: how many entries were left out because the calendar is too large.
export function readFeed (sub, text, today = new Date(), tzName = undefined) {
  if (!sub || !text) return { events: [], left: 0 }
  let parsed
  try { parsed = parseIcs(text, today, { keepZone: true }) } catch { return { events: [], left: 0 } }
  const list = []
  for (let i = 0; i < parsed.length; i++) {
    const p = parsed[i]
    const base = 'web-' + sub.id + '-' + String(p.uid || i).replace(/[^A-Za-z0-9_.@-]/g, '') + '-' + p.date
    const ev = {
      id: base,
      title: p.title,
      date: p.date,
      endDate: p.endDate ?? '',
      allDay: p.allDay ?? true,
      start: p.start ?? '',
      end: p.end ?? '',
      desc: p.desc ?? '',
      location: p.location ?? '',
      meetingLink: p.meetingLink ?? '',
      groups: [],
      invitees: [],
      color: sub.color || DEFAULT_FEED_COLOR,
      colors: [],
      recurrence: p.recurrence ?? 'none',
      recurrenceEnd: p.recurrenceEnd ?? '',
      repeatForever: !!p.repeatForever,
      recurrenceNth: p.recurrenceNth ?? 0,
      recurrenceWeekday: p.recurrenceWeekday ?? 0,
      recurrenceInterval: p.recurrenceInterval ?? 1,
      ...(p.recurrenceDays && { recurrenceDays: p.recurrenceDays }),
      recurrenceId: '',
      creatorId: 'web-calendar',
      editPermission: 'creator',
      subscriptionId: sub.id,
      readOnly: true,
      zone: p.zone,
      skipDates: p.skipDates,
    }
    list.push(ev)
  }
  const { occurrences, left } = fitEvents(list)
  return { events: occurrences.map(occ => eventToLocal(occ, tzName)), left }
}
