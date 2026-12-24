// TODO #206 / issue #446: drag to move or resize events on the phone.
const test = require('node:test')
const assert = require('node:assert/strict')
const { canDragEvent, dragModeAt, snapMinutes, dragResult, createResult } = require('../src/ui-shared/lib/eventDrag.js')

const ME = 'me-0000000000000000'
const OTHER = 'other-000000000000'
const ev = { id: 'a', date: '2026-12-21', start: '09:00', end: '10:00', creatorId: ME }

test('moving keeps the length and can change the day', () => {
  assert.deepEqual(dragResult(ev, 'move', 90), { date: '2026-12-21', start: '10:30', end: '11:30' })
  assert.deepEqual(dragResult(ev, 'move', -30, 2), { date: '2026-12-23', start: '08:30', end: '09:30' })
  assert.deepEqual(dragResult(ev, 'move', 0, -1), { date: '2026-12-20', start: '09:00', end: '10:00' })
})

test('moving stops at the start and end of the day', () => {
  assert.deepEqual(dragResult(ev, 'move', -600), { date: '2026-12-21', start: '00:00', end: '01:00' })
  assert.deepEqual(dragResult(ev, 'move', 2000), { date: '2026-12-21', start: '23:00', end: '23:59' })
})

test('resizing moves only one edge and keeps 15 minutes', () => {
  assert.deepEqual(dragResult(ev, 'top', -45), { date: '2026-12-21', start: '08:15', end: '10:00' })
  assert.deepEqual(dragResult(ev, 'top', 120), { date: '2026-12-21', start: '09:45', end: '10:00' })
  assert.deepEqual(dragResult(ev, 'bottom', 30), { date: '2026-12-21', start: '09:00', end: '10:30' })
  assert.deepEqual(dragResult(ev, 'bottom', -120), { date: '2026-12-21', start: '09:00', end: '09:15' })
})

test('resizing never changes the day', () => {
  assert.deepEqual(dragResult(ev, 'bottom', 15, 3), { date: '2026-12-21', start: '09:00', end: '10:15' })
})

test('no change gives null', () => {
  assert.equal(dragResult(ev, 'move', 0), null)
  assert.equal(dragResult(ev, 'bottom', 0), null)
})

test('an event without an end keeps none when moved', () => {
  assert.deepEqual(dragResult({ ...ev, end: '' }, 'move', 60), { date: '2026-12-21', start: '10:00', end: '' })
})

test('drag snaps to 15 minutes', () => {
  assert.equal(snapMinutes(60, 60), 60)
  assert.equal(snapMinutes(20, 60), 15)
  assert.equal(snapMinutes(-8, 60), -15)
  assert.equal(snapMinutes(5, 60), 0)
})

test('edges resize, the middle moves', () => {
  assert.equal(dragModeAt(5, 60), 'top')
  assert.equal(dragModeAt(30, 60), 'move')
  assert.equal(dragModeAt(55, 60), 'bottom')
  assert.equal(dragModeAt(9, 18), 'move')
})

test('only editable timed one-day events can be dragged', () => {
  assert.equal(canDragEvent(ev, ME), true)
  assert.equal(canDragEvent({ ...ev, allDay: true }, ME), false)
  assert.equal(canDragEvent({ ...ev, start: '' }, ME), false)
  assert.equal(canDragEvent({ ...ev, endDate: '2026-12-22' }, ME), false)
  assert.equal(canDragEvent({ ...ev, creatorId: OTHER, editPermission: 'creator' }, ME), false)
  assert.equal(canDragEvent({ ...ev, creatorId: OTHER }, ME), true)
  assert.equal(canDragEvent({ ...ev, creatorId: 'system' }, ME), false)
  assert.equal(canDragEvent({ ...ev, isShadow: true, creatorId: OTHER }, ME), false)
  assert.equal(canDragEvent({ ...ev, isShadow: true, creatorId: ME }, ME), false)
})

test('a new event is an hour long until the finger moves, then reaches to the finger', () => {
  assert.deepEqual(createResult(615, 0), { start: '10:15', end: '11:15' })
  assert.deepEqual(createResult(615, 30), { start: '10:15', end: '10:45' })
  assert.deepEqual(createResult(615, 180), { start: '10:15', end: '13:15' })
  assert.deepEqual(createResult(615, -45), { start: '09:30', end: '10:15' })
})

test('a new event stays inside its day and is never empty', () => {
  assert.deepEqual(createResult(1425, 0), { start: '23:45', end: '23:59' })
  assert.deepEqual(createResult(1200, 600), { start: '20:00', end: '23:59' })
  assert.deepEqual(createResult(30, -120), { start: '00:00', end: '00:30' })
  assert.deepEqual(createResult(0, -30), { start: '00:00', end: '00:15' })
})
