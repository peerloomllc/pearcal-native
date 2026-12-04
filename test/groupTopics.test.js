// leaveGroup leaves the group's swarm topic (src/lib/groupTopics.js,
// bugfix/leave-group-leaves-topic).
//
// leaveGroup closed the base and never left the topic, so the device kept
// announcing and looking it up until the app restarted. These tests run a real
// swarm on a local testnet and check swarm.status(topic) after a leave, count
// leave calls on a fake swarm, then check src/bare.js is wired to use it.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const b4a = require('b4a')
const Hyperswarm = require('hyperswarm')
const createTestnet = require('hyperdht/testnet')
const { createGroupTopics } = require('../src/lib/groupTopics.js')

const TOPIC = b4a.alloc(32, 9)

function fakeSwarm ({ failLeave = false } = {}) {
  const state = { leaves: 0, joins: [] }
  return {
    state,
    leave: async () => { state.leaves++; if (failLeave) throw new Error('boom') },
    join: (topic, opts) => { state.joins.push(opts.server === true) },
  }
}

test('a real swarm: after leave the topic has no status', async (t) => {
  const testnet = await createTestnet(3)
  const swarm = new Hyperswarm({ bootstrap: testnet.bootstrap })
  t.after(async () => { await swarm.destroy(); await testnet.destroy() })
  const topics = createGroupTopics({ getSwarm: () => swarm })
  swarm.join(TOPIC, { server: true, client: true })
  topics.joined('g1', TOPIC)
  assert.equal(swarm.status(TOPIC) !== null, true)
  assert.equal(await topics.leave('g1'), true)
  assert.equal(swarm.status(TOPIC), null)
  assert.equal(topics.size(), 0)
})

test('a real swarm: keepLookingUp leaves the topic client only', async (t) => {
  const testnet = await createTestnet(3)
  const swarm = new Hyperswarm({ bootstrap: testnet.bootstrap })
  t.after(async () => { await swarm.destroy(); await testnet.destroy() })
  const topics = createGroupTopics({ getSwarm: () => swarm })
  swarm.join(TOPIC, { server: true, client: true })
  topics.joined('g1', TOPIC)
  await topics.leave('g1', { keepLookingUp: true })
  const d = swarm.status(TOPIC)
  assert.equal(d !== null, true)
  assert.equal(d.isServer, false)
  assert.equal(d.isClient, true)
})

test('one leave call for the recorded topic, then none', async () => {
  const swarm = fakeSwarm()
  const topics = createGroupTopics({ getSwarm: () => swarm })
  topics.joined('g1', TOPIC)
  assert.equal(await topics.leave('g1'), true)
  assert.equal(swarm.state.leaves, 1)
  assert.equal(swarm.state.joins.length, 0)
  assert.equal(await topics.leave('g1'), false)
  assert.equal(swarm.state.leaves, 1)
})

test('the fallback topic is left when none was recorded', async () => {
  const swarm = fakeSwarm()
  const topics = createGroupTopics({ getSwarm: () => swarm })
  assert.equal(await topics.leave('g2', { fallback: TOPIC }), true)
  assert.equal(swarm.state.leaves, 1)
})

test('a failing leave is caught and still re-joins client only when asked', async () => {
  const swarm = fakeSwarm({ failLeave: true })
  const topics = createGroupTopics({ getSwarm: () => swarm })
  topics.joined('g1', TOPIC)
  assert.equal(await topics.leave('g1', { keepLookingUp: true }), true)
  assert.equal(swarm.state.leaves, 1)
  assert.deepEqual(swarm.state.joins, [false])
})

test('no swarm: leave does nothing and says so', async () => {
  const topics = createGroupTopics({ getSwarm: () => null })
  topics.joined('g1', TOPIC)
  assert.equal(await topics.leave('g1'), false)
  assert.equal(topics.size(), 0)
})

// src/bare.js cannot be loaded under node, so check the wiring in the source.
const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'bare.js'), 'utf8')
function bodyOf (name) {
  const start = SRC.indexOf('async function ' + name + ' (')
  assert.equal(start >= 0, true)
  const next = SRC.indexOf('\nasync function ', start + 1)
  return SRC.slice(start, next)
}

test('bare.js: the group join records its topic', () => {
  assert.equal(bodyOf('_joinGroupImpl').includes('groupTopics.joined(group.id, topic)'), true)
})

test('bare.js: leaveGroup leaves the topic before closing the base', () => {
  const body = bodyOf('leaveGroup')
  const leaveAt = body.indexOf('groupTopics.leave(')
  const closeAt = body.indexOf('base.close()')
  assert.equal(leaveAt >= 0, true)
  assert.equal(leaveAt < closeAt, true)
  assert.equal(body.includes('groupLookAgain.stop(groupId)'), true)
})
