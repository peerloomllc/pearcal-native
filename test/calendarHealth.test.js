const test = require('node:test')
const assert = require('node:assert/strict')
const { classifyCalendarHealth } = require('../src/lib/calendarHealth.js')

const TWO_MEMBERS = [{ id: 'a' }, { id: 'b' }]

test('healthy when group is normal', () => {
  const res = classifyCalendarHealth({
    group: { id: 'g1', members: TWO_MEMBERS },
    syncHealth: { state: 'ok', sinceMs: 1000, reason: 'recent' },
    indexers: { count: 3, majority: 2, canLose: 1, total: 500, signed: 495, behind: 5, behindPct: 1, policy: 'healthy' },
    writable: true,
  })
  assert.equal(res.state, 'healthy')
})

test('keyless takes precedence over broken-local, quorum-stalled and stale', () => {
  const res = classifyCalendarHealth({
    group: {
      id: 'g1',
      members: TWO_MEMBERS,
      keyless: { certainty: 'certain' },
      brokenAt: 123,
      brokenError: 'corrupt',
    },
    syncHealth: { state: 'stale', sinceMs: 200000000, reason: 'silent-too-long' },
    indexers: { count: 3, majority: 2, canLose: 1, total: 300, signed: 20, behind: 280, behindPct: 93, policy: 'quorum unreachable' },
  })
  assert.equal(res.state, 'keyless')
  assert.equal(res.reason, 'certain')
})

test('broken-local takes precedence over quorum-stalled and stale', () => {
  const res = classifyCalendarHealth({
    group: { id: 'g1', members: TWO_MEMBERS, brokenAt: 123, brokenError: 'Bad MAC' },
    syncHealth: { state: 'stale', sinceMs: 200000000, reason: 'silent-too-long' },
  })
  assert.equal(res.state, 'broken-local')
  assert.equal(res.reason, 'Bad MAC')
})

test('quorum-stalled when behind >= 50% with quorum unreachable', () => {
  const res = classifyCalendarHealth({
    group: { id: 'g1', members: TWO_MEMBERS },
    syncHealth: { state: 'ok', sinceMs: 1000, reason: 'recent' },
    indexers: { count: 3, majority: 2, canLose: 1, total: 329, signed: 24, behind: 305, behindPct: 93, policy: 'quorum unreachable' },
    writable: true,
  })
  assert.equal(res.state, 'quorum-stalled')
  assert.equal(res.reason, 'behind-quorum')
  assert.equal(res.behindPct, 93)
})

test('quorum-stalled when behind >= 50% and stale', () => {
  const res = classifyCalendarHealth({
    group: { id: 'g1', members: TWO_MEMBERS },
    syncHealth: { state: 'stale', sinceMs: 200000000, reason: 'silent-too-long' },
    indexers: { count: 3, majority: 2, canLose: 1, total: 329, signed: 24, behind: 305, behindPct: 93, policy: null },
  })
  assert.equal(res.state, 'quorum-stalled')
  assert.equal(res.reason, 'behind-quorum')
})

test('not quorum-stalled when behind >= 50% but healthy sync and policy not unreachable', () => {
  const res = classifyCalendarHealth({
    group: { id: 'g1', members: TWO_MEMBERS },
    syncHealth: { state: 'ok', sinceMs: 1000, reason: 'recent' },
    indexers: { count: 7, majority: 4, canLose: 3, total: 500, signed: 100, behind: 400, behindPct: 80, policy: 'repair 7 -> 3' },
  })
  assert.equal(res.state, 'healthy')
})

test('quorum-stalled when not writable, stale and not in recovery flow', () => {
  const res = classifyCalendarHealth({
    group: { id: 'g1', members: TWO_MEMBERS },
    syncHealth: { state: 'stale', sinceMs: 200000000, reason: 'never-synced' },
    writable: false,
  })
  assert.equal(res.state, 'quorum-stalled')
  assert.equal(res.reason, 'not-writable')
})

test('stale rather than quorum-stalled when group is in recovery waiting flow', () => {
  const res = classifyCalendarHealth({
    group: { id: 'g1', members: TWO_MEMBERS, recovery: 'waiting' },
    syncHealth: { state: 'stale', sinceMs: 200000000, reason: 'never-synced' },
    writable: false,
  })
  assert.equal(res.state, 'stale')
})

test('stale when open and writable but silent too long', () => {
  const res = classifyCalendarHealth({
    group: { id: 'g1', members: TWO_MEMBERS },
    syncHealth: { state: 'stale', sinceMs: 200000000, reason: 'silent-too-long' },
    writable: true,
  })
  assert.equal(res.state, 'stale')
  assert.equal(res.reason, 'silent-too-long')
  assert.equal(res.sinceMs, 200000000)
})

test('single-member group is never quorum-stalled', () => {
  const res = classifyCalendarHealth({
    group: { id: 'g1', members: [{ id: 'a' }] },
    syncHealth: { state: 'alone', sinceMs: null, reason: 'single-member' },
    indexers: { count: 2, majority: 2, canLose: 0, total: 200, signed: 10, behind: 190, behindPct: 95, policy: 'quorum unreachable' },
  })
  assert.equal(res.state, 'healthy')
})
