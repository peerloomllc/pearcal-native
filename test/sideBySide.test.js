// Desktop day and week views: overlapping timed events share the width (GitHub #481, #482).
const test = require('node:test')
const assert = require('node:assert/strict')

const D = '2026-12-24'
const ev = (id, start, end, more = {}) => ({ id, date: D, start, end, ...more })
const place = async (events, day = D, hourH) => {
  const { sideBySide } = await import('../src/ui-desktop/lib/sideBySide.js')
  return Object.fromEntries(sideBySide(events, day, hourH).map(p => [p.ev.id, p.col + '/' + p.cols]))
}

test('events at the same time get a column each', async () => {
  assert.deepEqual(await place([ev('a', '10:00', '11:00'), ev('b', '10:00', '11:00'), ev('c', '10:30', '12:00')]), { a: '0/3', b: '1/3', c: '2/3' })
})

test('events that only touch, or stand alone, keep the full width', async () => {
  assert.deepEqual(await place([ev('b', '11:00', '12:00'), ev('a', '10:00', '11:00'), ev('c', '15:00', '16:00')]), { a: '0/1', b: '0/1', c: '0/1' })
})

test('a freed column is used again', async () => {
  assert.deepEqual(await place([ev('long', '09:00', '12:00'), ev('a', '09:00', '10:00'), ev('b', '10:00', '11:00')]), { long: '0/2', a: '1/2', b: '1/2' })
})

test('very short events and events without an end count as tall as they are drawn', async () => {
  assert.deepEqual(await place([ev('a', '10:00', '10:05'), ev('b', '10:10', '11:00')]), { a: '0/2', b: '1/2' })
  assert.deepEqual(await place([ev('a', '10:00', ''), ev('b', '10:15', '11:00')]), { a: '0/2', b: '1/2' })
})

test('zooming the hours changes how long a short event counts', async () => {
  const day = [ev('a', '10:00', '10:10'), ev('b', '10:10', '11:00')]
  assert.deepEqual(await place(day, D, 168), { a: '0/1', b: '0/1' })
  assert.deepEqual(await place(day, D, 28), { a: '0/2', b: '1/2' })
})

test('an overnight event shares the morning it reaches into', async () => {
  const night = ev('night', '22:00', '02:00', { date: '2026-12-23', endDate: D })
  assert.deepEqual(await place([ev('a', '01:00', '03:00'), night]), { night: '0/2', a: '1/2' })
})
