// Extra lookups after a group join (src/lib/lookAgain.js, fix/join-looks-again).
//
// A join makes one DHT lookup and the next is 10 minutes later. A joiner whose
// lookup runs before the inviter's announce has landed found no one and waited
// those 10 minutes. These tests count refresh() calls on a fake swarm, then run
// two real swarms on a local testnet with the inviter announcing late.
const test = require('node:test')
const assert = require('node:assert/strict')
const b4a = require('b4a')
const Hyperswarm = require('hyperswarm')
const createTestnet = require('hyperdht/testnet')
const { createLookAgain, baseHasPeer, LOOK_AGAIN_DELAYS_MS } = require('../src/lib/lookAgain.js')

const TOPIC = b4a.alloc(32, 7)

function fakeSwarm () {
  const state = { refreshes: 0, joins: 0, joined: true }
  const discovery = { refresh: () => { state.refreshes++; return Promise.resolve() } }
  return {
    state,
    swarm: {
      join: () => { state.joins++ },
      status: () => (state.joined ? discovery : null)
    }
  }
}

// Mock timers fire a timer set inside a tick only on a later tick, so a long
// jump advances one second at a time.
function withMockTimers (t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  return (ms) => {
    while (ms > 1000) { t.mock.timers.tick(1000); ms -= 1000 }
    t.mock.timers.tick(ms)
  }
}

test('default schedule looks again at 3, 10, 25, 55 and 115 s', () => {
  let sum = 0
  const at = LOOK_AGAIN_DELAYS_MS.map(d => (sum += d))
  assert.deepEqual(at, [3000, 10000, 25000, 55000, 115000])
})

test('with no peer it refreshes five times on schedule and never joins again', (t) => {
  const tick = withMockTimers(t)
  const { swarm, state } = fakeSwarm()
  const la = createLookAgain({ getSwarm: () => swarm, hasPeer: () => false })
  la.start('g1', TOPIC)
  tick(2999); assert.equal(state.refreshes, 0)
  tick(1); assert.equal(state.refreshes, 1)
  tick(7000); assert.equal(state.refreshes, 2)
  tick(15000); assert.equal(state.refreshes, 3)
  tick(30000); assert.equal(state.refreshes, 4)
  tick(60000); assert.equal(state.refreshes, 5)
  tick(600000); assert.equal(state.refreshes, 5)
  assert.equal(state.joins, 0)
  assert.equal(la.pending('g1'), false)
})

test('stops once the group has a connected peer', (t) => {
  const tick = withMockTimers(t)
  const { swarm, state } = fakeSwarm()
  let peer = false
  const la = createLookAgain({ getSwarm: () => swarm, hasPeer: () => peer })
  la.start('g1', TOPIC)
  tick(10000); assert.equal(state.refreshes, 2)
  peer = true
  tick(200000); assert.equal(state.refreshes, 2)
  assert.equal(la.pending('g1'), false)
})

test('stops once the topic is left', (t) => {
  const tick = withMockTimers(t)
  const { swarm, state } = fakeSwarm()
  const la = createLookAgain({ getSwarm: () => swarm, hasPeer: () => false })
  la.start('g1', TOPIC)
  tick(3000); assert.equal(state.refreshes, 1)
  state.joined = false
  tick(200000); assert.equal(state.refreshes, 1)
  assert.equal(la.pending('g1'), false)
})

test('stop and stopAll clear pending timers', (t) => {
  const tick = withMockTimers(t)
  const { swarm, state } = fakeSwarm()
  const la = createLookAgain({ getSwarm: () => swarm, hasPeer: () => false })
  la.start('g1', TOPIC)
  la.start('g2', TOPIC)
  assert.equal(la.size(), 2)
  la.stop('g1')
  assert.equal(la.size(), 1)
  la.stopAll()
  assert.equal(la.size(), 0)
  tick(200000)
  assert.equal(state.refreshes, 0)
})

test('starting again restarts the schedule instead of stacking a second one', (t) => {
  const tick = withMockTimers(t)
  const { swarm, state } = fakeSwarm()
  const la = createLookAgain({ getSwarm: () => swarm, hasPeer: () => false })
  la.start('g1', TOPIC)
  tick(2000)
  la.start('g1', TOPIC)
  tick(1000); assert.equal(state.refreshes, 0)
  tick(2000); assert.equal(state.refreshes, 1)
  tick(200000); assert.equal(state.refreshes, 5)
})

test('a closed app (no swarm) stops the schedule', (t) => {
  const tick = withMockTimers(t)
  const { swarm, state } = fakeSwarm()
  let current = swarm
  const la = createLookAgain({ getSwarm: () => current, hasPeer: () => false })
  la.start('g1', TOPIC)
  tick(3000); assert.equal(state.refreshes, 1)
  current = null
  tick(200000); assert.equal(state.refreshes, 1)
  assert.equal(la.pending('g1'), false)
})

test('an empty schedule does nothing (tests can override it)', (t) => {
  const tick = withMockTimers(t)
  const { swarm, state } = fakeSwarm()
  const la = createLookAgain({ getSwarm: () => swarm, hasPeer: () => false, delays: [] })
  la.start('g1', TOPIC)
  assert.equal(la.size(), 0)
  tick(200000)
  assert.equal(state.refreshes, 0)
})

test('baseHasPeer reads peers off the base cores', () => {
  assert.equal(baseHasPeer(null), false)
  assert.equal(baseHasPeer({ local: { peers: [] }, activeWriters: [] }), false)
  assert.equal(baseHasPeer({ local: { peers: [1] } }), true)
  assert.equal(baseHasPeer({ local: { peers: [] }, activeWriters: [{ core: { peers: [1] } }] }), true)
  assert.equal(baseHasPeer({ local: { peers: [] }, view: { core: { peers: [1] } } }), true)
})

// The joiner joins first and finishes its one lookup with nobody there. The
// inviter then announces (server only, so it never dials the joiner itself).
// Only a later lookup by the joiner can find it.
async function joinerFindsLateInviter (delays, waitMs) {
  const testnet = await createTestnet(3)
  const joiner = new Hyperswarm({ bootstrap: testnet.bootstrap })
  const inviter = new Hyperswarm({ bootstrap: testnet.bootstrap })
  joiner.on('connection', (c) => c.on('error', () => {}))
  inviter.on('connection', (c) => c.on('error', () => {}))
  const la = createLookAgain({
    getSwarm: () => joiner,
    hasPeer: () => joiner.connections.size > 0,
    delays
  })
  try {
    const topic = b4a.alloc(32, 11)
    await joiner.join(topic, { server: true, client: true }).flushed()
    await joiner.flush()
    la.start('g1', topic)
    await inviter.join(topic, { server: true, client: false }).flushed()
    const deadline = Date.now() + waitMs
    while (Date.now() < deadline && joiner.connections.size === 0) {
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    return joiner.connections.size > 0
  } finally {
    la.stopAll()
    await joiner.destroy()
    await inviter.destroy()
    await testnet.destroy()
  }
}

test('testnet: a joiner finds an inviter that announced after its lookup', async () => {
  assert.equal(await joinerFindsLateInviter([300, 300, 600, 1200], 4000), true)
})

test('testnet: without looking again it does not (the bug)', async () => {
  assert.equal(await joinerFindsLateInviter([], 2500), false)
})
