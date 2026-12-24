// The days of the agenda view: `from` itself, then every later day that has
// events, each with its events in order (all-day ones first). An event that
// covers several days is listed on each of them.

import { expandRecurring } from '../../ui-shared/lib/recurring.js'
import { addDays, timedEndDate, timedSliceOn } from '../../ui-shared/lib/timedSpan.js'

export function agendaDays (events, from) {
  const days = new Map([[from, []]])
  const add = (day, ev) => { if (!days.has(day)) days.set(day, []); days.get(day).push(ev) }
  for (const ev of events) {
    const isTemplate = ev.recurrence && ev.recurrence !== 'none' && ev.recurrenceEnd && !ev.recurrenceId
    for (const e of isTemplate ? expandRecurring(ev) : [ev]) {
      const last = e.allDay ? (e.endDate && e.endDate > e.date ? e.endDate : e.date) : timedEndDate(e)
      for (let d = e.date > from ? e.date : from; d <= last; d = addDays(d, 1)) {
        // A timed event that ends at midnight does not touch its last day.
        if (e.allDay || !e.start || timedSliceOn(e, d)) add(d, e)
      }
    }
  }
  const at = e => e.allDay ? '' : (e.start || '')
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, list]) => ({
    day,
    events: list.sort((a, b) => {
      // An event that began on an earlier day comes before today's timed ones.
      const [x, y] = [a, b].map(e => !e.allDay && e.date === day ? at(e) : '')
      return (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0) || x.localeCompare(y)
    }),
  }))
}
