// Alerts for web calendar events (proposals/2026-12-24-web-calendar-reminders.md).
const test = require('node:test')
const assert = require('node:assert/strict')
const { webCalendarAlerts, WEB_ALERT_LIMIT } = require('../src/lib/reminders.js')
const { makeSubscriptionRecord } = require('../src/lib/webCalendars.js')

const CHI = 'America/Chicago'
const NOW = Date.parse('2026-12-24T18:00:00Z') // 12:00 in Chicago
const ev = (id, date, start, more = {}) => ({ id, title: id, date, start, end: start ? '23:00' : '', allDay: !start, ...more })
const at = a => a.map(x => new Date(x.fireAt).toISOString().slice(5, 16) + ' ' + x.title)

test('the switch is off by default, survives other edits and can be turned off', () => {
  const a = makeSubscriptionRecord({ id: 's', url: 'x.org' }, null, 1)
  assert.ok(!('reminders' in a))
  const b = makeSubscriptionRecord({ ...a, reminders: true }, a, 2)
  assert.equal(b.reminders, true)
  assert.equal(makeSubscriptionRecord({ id: 's', name: 'n' }, b, 3).reminders, true)
  assert.ok(!('reminders' in makeSubscriptionRecord({ ...b, reminders: false }, b, 4)))
  assert.ok(!('reminders' in makeSubscriptionRecord({ id: 's', deleted: true }, b, 5)))
})

test('default reminder plus the start, past ones left out', () => {
  const evs = [ev('soon', '2026-12-24', '12:10'), ev('late', '2026-12-24', '15:00'), ev('past', '2026-12-24', '11:00')]
  assert.deepEqual(at(webCalendarAlerts(evs, [15], NOW, CHI)), [
    '12-24T18:10 soon is starting now', '12-24T20:45 late', '12-24T21:00 late is starting now'])
})

test('with the default set to none, only the start', () => {
  assert.deepEqual(at(webCalendarAlerts([ev('a', '2026-12-25', '09:00'), ev('day', '2026-12-25')], [], NOW, CHI)), ['12-25T15:00 a is starting now'])
})

test('all-day events, "morning of" and "day before"', () => {
  assert.deepEqual(at(webCalendarAlerts([ev('day', '2026-12-26')], [60], NOW, CHI)), ['12-26T14:00 day'])
  const evs = [ev('a', '2026-12-26', '20:00'), ev('b', '2026-12-26', '07:00')]
  assert.deepEqual(at(webCalendarAlerts(evs, [-1], NOW, CHI)).filter(x => !x.includes('starting')), ['12-26T15:00 a', '12-26T15:00 b'])
  assert.deepEqual(at(webCalendarAlerts(evs, [-2], NOW, CHI)).filter(x => !x.includes('starting')), ['12-25T15:00 a', '12-25T15:00 b'])
})

test('every default reminder', () => {
  assert.deepEqual(at(webCalendarAlerts([ev('a', '2026-12-26', '20:00')], [1440, 30], NOW, CHI)),
    ['12-26T02:00 a', '12-27T01:30 a', '12-27T02:00 a is starting now'])
})

test('at most the limit, the soonest, whatever the zone or order', () => {
  const many = Array.from({ length: 3000 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 11, 20) + i * 40 * 60000).toISOString()
    return ev('e' + i, d.slice(0, 10), d.slice(11, 16))
  }).reverse()
  for (const tz of [CHI, 'Asia/Tokyo', 'Pacific/Honolulu', 'Pacific/Kiritimati']) {
    for (const rem of [[15], [10080], [1440, 30]]) {
      const got = webCalendarAlerts(many, rem, NOW, tz)
      const all = webCalendarAlerts(many, rem, NOW, tz, 1e9)
      assert.equal(got.length, WEB_ALERT_LIMIT)
      assert.deepEqual(got.map(x => x.fireAt), all.slice(0, WEB_ALERT_LIMIT).map(x => x.fireAt), tz + ' ' + rem)
      assert.ok(got.every(x => x.fireAt > NOW))
    }
  }
})
