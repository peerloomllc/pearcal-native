// Moving linked devices to an encrypted store (TODO #268).
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('hypercore-crypto')
const move = require('../src/lib/personalMove.js')
const { calendarKey } = require('../src/lib/calendars.js')

const hex = b => Buffer.from(b).toString('hex')
const A = 'aa'.repeat(32)
const B = 'bb'.repeat(32)

test('the move is switched off', () => {
  assert.equal(move.MOVE_LINKED_DEVICES, false)
})

test('a sealed key opens for its own device only', () => {
  const [mine, other] = [crypto.keyPair(), crypto.keyPair()]
  const sealed = move.sealFor(hex(mine.publicKey), { key: A, enc: B })
  assert.deepEqual(move.openSealed(sealed, mine), { key: A, enc: B })
  assert.equal(move.openSealed(sealed, other), null)
  assert.equal(move.openSealed('not base64!', mine), null)
  assert.equal(move.openSealed(move.sealFor(hex(mine.publicKey), { key: 'short', enc: B }), mine), null)
})

test('every device picks the same move, in whatever order it hears of them', () => {
  const [a, b] = [{ to: A }, { to: B }]
  assert.equal(move.pickMove([a, b]), a)
  assert.equal(move.pickMove([b, a]), a)
  assert.equal(move.pickMove([]), null)
})

test('a device can move once its row says so and has the key to seal to', () => {
  assert.equal(move.canMove({ caps: [move.CAN_MOVE], sealKey: A }), true)
  for (const row of [null, {}, { caps: [move.CAN_MOVE] }, { caps: ['other'], sealKey: A }, { caps: 'moveStore1', sealKey: A }]) assert.equal(move.canMove(row), false)
})

function memoryView (rows = {}) {
  return {
    rows,
    get: async key => key in rows ? { value: rows[key] } : null,
    put: async (key, value) => { rows[key] = value },
    del: async key => { delete rows[key] },
  }
}

test('entries change the shared view as before', async () => {
  const view = memoryView()
  const apply = op => move.applyToPersonalView(op, view)
  const cal = updatedAt => ({ op: 'put', type: 'personalCalendar', key: calendarKey('c1'), value: { id: 'c1', updatedAt } })
  assert.equal(await apply({ op: 'put', type: 'event', key: 'events:d:1', value: { id: '1' } }), true)
  assert.equal(await apply({ op: 'put', type: 'reminders', key: 'reminders:1', value: null }), true)
  assert.equal(await apply(cal(5)), true)
  assert.equal(await apply(cal(4)), false, 'an older calendar row does not replace a newer one')
  assert.equal(await apply({ ...cal(9), key: calendarKey('other') }), false)
  assert.equal(await apply({ op: 'put', type: 'identityProfile', key: 'identityProfile', value: { name: 'new', updatedAt: 5 } }), true)
  assert.equal(await apply({ op: 'put', type: 'identityProfile', key: 'identityProfile', value: { name: 'old', updatedAt: 4 } }), false)
  assert.equal(await apply({ op: 'del', type: 'event', key: 'events:d:1' }), true)
  for (const type of ['deviceMeta', 'deviceGroupWriter', 'somethingNew']) assert.equal(await apply({ op: 'put', type, key: type + ':1', value: {} }), false)
  assert.deepEqual(Object.keys(view.rows).sort(), [calendarKey('c1'), 'identityProfile', 'reminders:1'].sort())
  assert.equal(view.rows[calendarKey('c1')].updatedAt, 5)
  assert.equal(view.rows.identityProfile.name, 'new')
})

test('a move entry is kept once, and a later one only adds devices', async () => {
  const view = memoryView()
  const entry = (sealed, seen = { [A]: 3 }) => ({ op: 'put', type: 'personalMove', key: move.MOVE_PREFIX + A, value: { to: A, sealed, seen } })
  assert.equal(await move.applyToPersonalView(entry({ [A]: 'one' }), view), true)
  assert.equal(await move.applyToPersonalView(entry({ [A]: 'two', [B]: 'late' }, { [A]: 99 }), view), true)
  assert.deepEqual(view.rows[move.MOVE_PREFIX + A], { to: A, sealed: { [A]: 'one', [B]: 'late' }, seen: { [A]: 3 } })
  for (const bad of [{ ...entry({}), key: move.MOVE_PREFIX + B }, entry([]), entry({ short: 'x' }), entry({}, { [A]: -1 }), entry({}, null), entry({ [A]: 'x'.repeat(3000) })]) {
    assert.equal(await move.applyToPersonalView(bad, view), false)
  }
})

test('an entry is sent again unless the new store has something newer', () => {
  const put = value => ({ op: 'put', value })
  assert.equal(move.shouldCarry(put({ updatedAt: 5 }), null), true)
  assert.equal(move.shouldCarry(put({ updatedAt: 5 }), { updatedAt: 4 }), true)
  assert.equal(move.shouldCarry(put({ updatedAt: 5 }), { updatedAt: 6 }), false)
  assert.equal(move.shouldCarry(put({ leftAt: 5 }), { leftAt: 6 }), false)
  assert.equal(move.shouldCarry(put([10]), [20]), true, 'reminders carry no time')
  assert.equal(move.shouldCarry({ op: 'del' }, { updatedAt: 1 }), true)
  assert.equal(move.shouldCarry({ op: 'del' }, null), false)
})
