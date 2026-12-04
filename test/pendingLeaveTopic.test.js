// A held "member left" notice is looked for on the group's real topic after a
// restart (src/lib/pendingLeaveTopic.js, bugfix/pending-leave-encrypted-topic).
//
// The startup rejoin built the topic from the raw groupKey. An encrypted group
// joins a hashed topic instead, so the notice was never delivered. These tests
// write pendingLeave: rows the way syncMemberLeft does, run the startup pass
// against a fake swarm and compare the joined topic with the original join as
// hex strings. Then they check src/bare.js is wired to use it.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const b4a = require('b4a')
const { topicForGroupKey } = require('../src/seed.js')
const { rejoinPendingLeaves, pendingLeaveTopicHex } = require('../src/lib/pendingLeaveTopic.js')

const groupKey = 'c'.repeat(64)
const legacyHex = b4a.toString(b4a.from(groupKey, 'hex'), 'hex')
// What _joinGroupImpl joins for an encrypted group (groupSwarmTopic's keyed branch).
const encHex = b4a.toString(topicForGroupKey(groupKey), 'hex')

// Sorted in-memory stand-in for the local Hyperbee: get + range read.
function fakeDb (rows) {
  const map = new Map(Object.entries(rows))
  return {
    async get (key) { return map.has(key) ? { key, value: map.get(key) } : null },
    async * createReadStream ({ gt, lt }) {
      for (const key of [...map.keys()].sort()) {
        if (key > gt && key < lt) yield { key, value: map.get(key) }
      }
    }
  }
}

function fakeSwarm () {
  const joins = []
  return { joins, join (topic, opts) { joins.push({ hex: b4a.toString(topic, 'hex'), server: opts.server, client: opts.client }) } }
}

test('encrypted group: restart rejoins the topic the group originally joined', async () => {
  const db = fakeDb({
    'pendingLeave:g1:m1': { groupId: 'g1', memberId: 'm1', groupKey, topicHex: encHex, ts: 1 },
    'pendingLeaveKey:g1': { topicHex: encHex }
  })
  const swarm = fakeSwarm()
  const pending = new Set()
  await rejoinPendingLeaves({ db, swarm, hasBase: () => false, pending })
  assert.equal(swarm.joins.length, 1)
  assert.equal(swarm.joins[0].hex, encHex)
  assert.notEqual(swarm.joins[0].hex, legacyHex)
  assert.equal(swarm.joins[0].server, false)
  assert.equal(swarm.joins[0].client, true)
  assert.equal(pending.has(JSON.stringify({ groupId: 'g1', memberId: 'm1' })), true)
})

test('older row without topicHex uses the pendingLeaveKey row when there is one', async () => {
  const db = fakeDb({
    'pendingLeave:g2:m1': { groupId: 'g2', memberId: 'm1', groupKey, ts: 1 },
    'pendingLeaveKey:g2': { topicHex: encHex }
  })
  const swarm = fakeSwarm()
  await rejoinPendingLeaves({ db, swarm })
  assert.equal(swarm.joins.length, 1)
  assert.equal(swarm.joins[0].hex, encHex)
})

test('old row with only a groupKey falls back to the raw groupKey topic', async () => {
  const db = fakeDb({ 'pendingLeave:g3:m1': { groupId: 'g3', memberId: 'm1', groupKey, ts: 1 } })
  const swarm = fakeSwarm()
  const pending = new Set()
  await rejoinPendingLeaves({ db, swarm, pending })
  assert.equal(swarm.joins.length, 1)
  assert.equal(swarm.joins[0].hex, legacyHex)
  assert.equal(pending.size, 1)
})

test('a group whose base is open is not re-joined, and a row with no key is skipped', async () => {
  const db = fakeDb({
    'pendingLeave:g4:m1': { groupId: 'g4', memberId: 'm1', groupKey, topicHex: encHex },
    'pendingLeave:g5:m1': { groupId: 'g5', memberId: 'm1' }
  })
  const swarm = fakeSwarm()
  const pending = new Set()
  await rejoinPendingLeaves({ db, swarm, hasBase: (id) => id === 'g4', pending })
  assert.equal(swarm.joins.length, 0)
  assert.equal(pending.size, 2)
})

test('pendingLeaveTopicHex prefers the row, then the key row, then the groupKey', () => {
  assert.equal(pendingLeaveTopicHex({ groupKey, topicHex: 'aa' }, { topicHex: 'bb' }), 'aa')
  assert.equal(pendingLeaveTopicHex({ groupKey }, { topicHex: 'bb' }), 'bb')
  assert.equal(pendingLeaveTopicHex({ groupKey }, null), legacyHex)
  assert.equal(pendingLeaveTopicHex({}, null), null)
})

test('src/bare.js stores the topic and uses it at startup and on delivery', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bare.js'), 'utf8')
  assert.equal(/'pendingLeave:' \+ groupId \+ ':' \+ memberId, \{[^}]*topicHex/.test(src), true, 'syncMemberLeft row carries topicHex')
  assert.equal(src.includes('await rejoinPendingLeaves({ db, swarm'), true, 'startup uses rejoinPendingLeaves')
  assert.equal(src.includes('pendingLeaveTopicHex(leaveRow'), true, 'delivery leaves the same topic')
  assert.equal(src.includes("const topic = b4a.from(groupKey.slice(0, 64).padEnd(64, '0'), 'hex')\n            swarm.join(topic, { server: false, client: true })"), false, 'raw groupKey rejoin is gone')
})
