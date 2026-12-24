// proposals/2026-12-24-default-reminders.md
const test = require('node:test')
const assert = require('node:assert/strict')
const { defaultReminders, defaultRemindersUpdate } = require('../src/lib/reminders.js')

test('without a list, the old single setting counts', () => {
  assert.deepEqual(defaultReminders(null), [15])
  assert.deepEqual(defaultReminders({}), [15])
  assert.deepEqual(defaultReminders({ defaultReminder: 60 }), [60])
  assert.deepEqual(defaultReminders({ defaultReminder: 0 }), [])
  assert.deepEqual(defaultReminders({ defaultReminder: -1 }), [-1])
  assert.deepEqual(defaultReminders({ defaultReminder: -2 }), [-2])
})

test('a saved list is read back, and an older version gets its first entry', () => {
  for (const [list, first] of [[[1440, 30], 1440], [[-2, 30, 5], -2], [[], 0]]) {
    const saved = defaultRemindersUpdate(list)
    assert.equal(saved.defaultReminder, first)
    assert.deepEqual(defaultReminders(saved), list)
  }
})

test('a change made in an older version wins over the list', () => {
  const saved = defaultRemindersUpdate([1440, 30])
  assert.deepEqual(defaultReminders({ ...saved, defaultReminder: 10 }), [10])
  assert.deepEqual(defaultReminders({ ...saved, defaultReminder: 0 }), [])
  assert.deepEqual(defaultReminders({ ...defaultRemindersUpdate([]), defaultReminder: 15 }), [15])
})
