// Two phones on mobile data that cannot open a direct path must fall back to the
// relay. Ported from PearList (pearlist PR #216 and #272, field reports
// 2026-10-15 and 2026-12-04).
//
// Runs two real Hyperswarms on a local DHT testnet with a real blind relay. Every
// direct dial is made to fail with CANNOT_HOLEPUNCH, one of the many ways
// hyperdht ends a direct dial. Hyperswarm only switches a peer to the relay after
// three other codes, so on its own it keeps dialling direct. The swarm is wired
// the same way as the main swarm in src/bare.js: its relayThrough policy plus its
// DHT wrapped by relayingDht.
//
// What this proves is that the next dial ASKS for the relay and the two connect.
// On a localhost testnet the dial may still reach the other side directly before
// the relay carries data. Whether the relay carries it on real mobile networks
// is hyperdht's job and needs two phones on mobile data.

const test = require('node:test')
const assert = require('node:assert/strict')
const b4a = require('b4a')
const DHT = require('hyperdht')
const Hyperswarm = require('hyperswarm')
const BlindRelay = require('blind-relay')
const createTestnet = require('hyperdht/testnet')
const relay = require('../src/lib/relay.js')

async function startRelayNode (bootstrap) {
  const dht = new DHT({ bootstrap })
  const server = new BlindRelay.Server({ createStream: (opts) => dht.createRawStream({ ...opts, framed: true }) })
  const listener = dht.createServer((socket) => {
    server.accept(socket, { id: socket.remotePublicKey }).on('error', () => {})
  })
  await listener.listen()
  return { key: listener.publicKey, close: async () => { await listener.close(); await dht.destroy() } }
}

// Every dial that does not ask for the relay fails the way an unpunchable mobile
// network does. Counts the dials that did ask.
function directDialsFail (dht, relayKey, counts, code) {
  function connect (key, opts = {}) {
    const socket = dht.connect(key, opts)
    if (opts.relayThrough && b4a.equals(opts.relayThrough, relayKey)) counts.relayed++
    else queueMicrotask(() => socket.destroy(Object.assign(new Error('simulated'), { code })))
    return socket
  }
  return new Proxy(dht, {
    get (target, prop) {
      if (prop === 'connect') return connect
      const v = Reflect.get(target, prop, target)
      return typeof v === 'function' ? v.bind(target) : v
    }
  })
}

function phone ({ bootstrap, relayKey, withFix, counts, code }) {
  const swarm = new Hyperswarm({
    bootstrap,
    relayThrough: (force, s) => relay.relayThroughFor({ force, randomized: !!(s && s.dht && s.dht.randomized), useRelay: true, relayKey })
  })
  const failing = directDialsFail(swarm.dht, relayKey, counts, code)
  swarm.dht = withFix ? relay.relayingDht(failing, { useRelay: () => true, relayKey }) : failing
  swarm.on('connection', (conn) => conn.on('error', () => {}))
  return swarm
}

async function tryToConnect (ms, withFix, code) {
  const testnet = await createTestnet(3)
  const node = await startRelayNode(testnet.bootstrap)
  relay.resetRelayStats?.()
  const counts = { relayed: 0 }
  const android = phone({ bootstrap: testnet.bootstrap, relayKey: node.key, withFix, counts, code })
  const iphone = phone({ bootstrap: testnet.bootstrap, relayKey: node.key, withFix, counts, code })
  try {
    const topic = b4a.alloc(32, 9)
    const connected = new Promise((resolve) => android.once('connection', () => resolve(true)))
    await android.join(topic, { server: true, client: true }).flushed()
    iphone.join(topic, { server: true, client: true })
    let timer
    const timedOut = new Promise((resolve) => { timer = setTimeout(() => resolve(false), ms) })
    const ok = await Promise.race([connected, timedOut])
    clearTimeout(timer)
    return { ok, relayed: counts.relayed, lastFailure: relay.lastDirectFailure?.(), relayDials: relay.relayDialCount?.() }
  } finally {
    await android.destroy()
    await iphone.destroy()
    await node.close()
    await testnet.destroy()
    relay.resetRelayStats?.()
  }
}

test('without the wrapper: direct dials that fail with CANNOT_HOLEPUNCH never reach the relay', { timeout: 60000 }, async () => {
  const { ok, relayed } = await tryToConnect(15000, false, 'CANNOT_HOLEPUNCH')
  assert.equal(ok, false, 'Hyperswarm alone kept dialling direct')
  assert.equal(relayed, 0, 'and never asked the relay')
})

test('with the wrapper: a dial refused as CANNOT_HOLEPUNCH falls back to the relay and the phones connect', { timeout: 60000 }, async () => {
  const { ok, relayed, lastFailure, relayDials } = await tryToConnect(20000, true, 'CANNOT_HOLEPUNCH')
  assert.ok(relayed > 0, 'asked the relay')
  assert.equal(ok, true, 'connected')
  assert.equal(lastFailure && lastFailure.code, 'CANNOT_HOLEPUNCH')
  assert.ok(relayDials > 0, 'counted the relayed dials')
})
