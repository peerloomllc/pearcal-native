const test = require('node:test')
const assert = require('node:assert/strict')
const { hasLeft, isNewJoin, leaveTime, joinTime } = require('../src/lib/leaveRecord.js')

test('the newest of joining and leaving wins', () => {
  assert.equal(hasLeft(null, 100), false)
  assert.equal(hasLeft({ leftAt: 200 }, 100), true)
  assert.equal(hasLeft({ leftAt: 200 }, 200), true)
  assert.equal(hasLeft({ leftAt: 200 }, 201), false)
  assert.equal(hasLeft({ leftAt: 200 }, undefined), true)
})

test('only a join that knew of the leave brings a calendar back', () => {
  assert.equal(isNewJoin({ leftAt: 200 }, { joinedAt: 300 }), false)
  assert.equal(isNewJoin({ leftAt: 200 }, { joinedAt: 300, afterLeave: 100 }), false)
  assert.equal(isNewJoin({ leftAt: 200 }, { joinedAt: 300, afterLeave: 200 }), true)
})

test('a clock that is behind does not undo a leave or a new join', () => {
  const leftAt = leaveTime(500, 300)
  assert.equal(hasLeft({ leftAt }, 500), true)
  assert.equal(hasLeft({ leftAt }, joinTime({ leftAt }, 400)), false)
  assert.equal(joinTime(null, 400), 400)
})
