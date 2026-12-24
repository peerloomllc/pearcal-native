// TODO #248: choose which fields the event form shows.
const test = require('node:test')
const assert = require('node:assert/strict')

const lib = import('../src/ui-shared/lib/formFields.js')
const look = async (hidden, filled, { seen = new Set(), all = false } = {}) => {
  const { shown, more } = (await lib).visibleFields(hidden, filled, seen, all)
  return Object.keys(filled).filter(shown).join() + (more ? ' +more' : '')
}

test('everything shows until something is hidden', async () => {
  const { hiddenFields } = await lib
  assert.deepEqual(hiddenFields(null), [])
  assert.deepEqual(hiddenFields({ hiddenFields: 'location' }), [])
  assert.equal(await look([], { location: false, notes: false }), 'location,notes')
})

test('a hidden field shows only with something in it, or after "Show all fields"', async () => {
  assert.equal(await look(['location'], { location: false, notes: false }), 'notes +more')
  assert.equal(await look(['location'], { location: true, notes: false }), 'location,notes')
  assert.equal(await look(['location'], { location: false, notes: false }, { all: true }), 'location,notes')
})

test('emptying a field does not make it disappear', async () => {
  const seen = new Set()
  await look(['location'], { location: true }, { seen })
  assert.equal(await look(['location'], { location: false }, { seen }), 'location')
})

test('hidden fields this form does not have, or does not know, change nothing', async () => {
  assert.equal(await look(['busyTime', 'future'], { location: false }), 'location')
})

test('reminders count as filled when they differ from the default', async () => {
  const { remindersFilled } = await lib
  assert.equal(remindersFilled([15], {}), false)
  assert.equal(remindersFilled([], {}), true)
  assert.equal(remindersFilled([15, 60], {}), true)
  assert.equal(remindersFilled([], { defaultReminder: 0 }), false)
  assert.equal(remindersFilled([60], { defaultReminder: 60 }), false)
  assert.equal(remindersFilled([-1], { defaultReminder: -1 }), false)
})

test('a switch adds or removes one name and keeps unknown ones', async () => {
  const { setFieldShown } = await lib
  assert.deepEqual(setFieldShown({}, 'notes', false), ['notes'])
  assert.deepEqual(setFieldShown({ hiddenFields: ['future', 'notes'] }, 'notes', false), ['future', 'notes'])
  assert.deepEqual(setFieldShown({ hiddenFields: ['future', 'notes'] }, 'notes', true), ['future'])
})
