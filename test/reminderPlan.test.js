// How many alerts are set and how far they reach (TODO #277).
const test = require('node:test')
const assert = require('node:assert/strict')
const { alertLimit, planAlerts, webCalendarAlerts } = require('../src/lib/reminders.js')

const list = (n, prefix, from = 0) => Array.from({ length: n }, (_, i) => ({ eventId: prefix + i, fireAt: from + i * 10, title: prefix + i }))

test('60 on an iPhone, 400 elsewhere', () => {
  assert.deepEqual(['ios', 'android', 'desktop', undefined].map(alertLimit), [60, 400, 400, 400])
})

test('all of them, soonest first, and nothing more to come', () => {
  const { alerts, until } = planAlerts([...list(3, 'a', 5)].reverse(), list(2, 'w'), 60)
  assert.deepEqual(alerts.map(a => a.eventId), ['w0', 'a0', 'w1', 'a1', 'a2'])
  assert.equal(until, null)
})

test('exactly the limit is still all', () => {
  assert.equal(planAlerts(list(60, 'a'), [], 60).until, null)
})

test('more than fit: the soonest, and when they end', () => {
  const { alerts, until } = planAlerts(list(61, 'a'), [], 60)
  assert.equal(alerts.length, 60)
  assert.equal(until, alerts[59].fireAt)
})

test('web calendars get two fifths, and end earlier when they have more', () => {
  const { alerts, until } = planAlerts(list(10, 'a'), list(25, 'w'), 60)
  assert.equal(alerts.filter(a => a.eventId.startsWith('w')).length, 24)
  assert.equal(until, 230)
})

test('an event alerts once at a time, and the start wins', () => {
  const own = [{ eventId: 'a', fireAt: 1, title: 'reminder' }, { eventId: 'a', fireAt: 1, title: 'starting' }, { eventId: 'b', fireAt: 1, title: 'b' }]
  assert.deepEqual(planAlerts(own, [], 60).alerts.map(a => a.title), ['starting', 'b'])
  const web = [{ id: 'w', title: 'w', date: '2026-12-26', start: '09:00', end: '10:00', allDay: false }]
  const got = webCalendarAlerts(web, [-1, 1440, -2], Date.parse('2026-12-24T00:00:00Z'), 'UTC')
  assert.deepEqual(got.map(a => new Date(a.fireAt).toISOString().slice(5, 16) + ' ' + a.title), ['12-25T09:00 w', '12-26T09:00 w is starting now'])
})
