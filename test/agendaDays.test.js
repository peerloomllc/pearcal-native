// Desktop agenda view (GitHub #481).
const test = require('node:test')
const assert = require('node:assert/strict')

const ev = (id, date, start, more = {}) => ({ id, title: id, date, start, end: start ? '23:59' : '', allDay: !start, ...more })
const list = async (events, from) => {
  const { agendaDays } = await import('../src/ui-desktop/lib/agendaDays.js')
  return agendaDays(events, from).map(d => [d.day, ...d.events.map(e => e.id)])
}

test('starts at the date, skips empty days and earlier events', async () => {
  assert.deepEqual(await list([ev('later', '2027-01-03', '09:00'), ev('before', '2026-12-23', '09:00')], '2026-12-24'),
    [['2026-12-24'], ['2027-01-03', 'later']])
})

test('all-day first, then by time', async () => {
  assert.deepEqual(await list([ev('b', '2026-12-24', '10:00'), ev('a', '2026-12-24', '09:00'), ev('day', '2026-12-24')], '2026-12-24'),
    [['2026-12-24', 'day', 'a', 'b']])
})

test('an event over several days is on each day, also when it began earlier', async () => {
  const trip = ev('trip', '2026-12-22', '', { endDate: '2026-12-25' })
  const night = ev('night', '2026-12-24', '22:00', { end: '02:00', endDate: '2026-12-25' })
  const midnight = ev('midnight', '2026-12-24', '21:00', { end: '00:00', endDate: '2026-12-25' })
  assert.deepEqual(await list([ev('early', '2026-12-25', '01:00'), night, midnight, trip], '2026-12-24'),
    [['2026-12-24', 'trip', 'midnight', 'night'], ['2026-12-25', 'trip', 'night', 'early']])
})

test('an unexpanded repeating event is listed on each of its days', async () => {
  const w = ev('w', '2026-12-17', '09:00', { recurrence: 'weekly', recurrenceEnd: '2027-01-08' })
  assert.deepEqual((await list([w], '2026-12-24')).map(d => d[0]), ['2026-12-24', '2026-12-31', '2027-01-07'])
})
