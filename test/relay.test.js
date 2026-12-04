// TODO #130 — the direct-first blind-relay policy. Pure decision extracted to
// src/lib/relay.js. (feature/blind-relay-backstop)
const test = require('node:test')
const assert = require('node:assert/strict')
const z32 = require('z32')
const {
  relayThroughFor, RELAY_PUBLIC_KEY, RELAY_PUBLIC_KEY_Z, RELAY_PUBLIC_KEY_HEX
} = require('../src/lib/relay.js')

const KEY = Buffer.alloc(32, 7)

test('DIRECT-FIRST: a normal first attempt never offers the relay', () => {
  assert.equal(relayThroughFor({ force: false, randomized: false, useRelay: true, relayKey: KEY }), null)
})

test('escalates to the relay only once a direct punch has failed', () => {
  assert.equal(relayThroughFor({ force: true, randomized: false, useRelay: true, relayKey: KEY }), KEY)
})

test('a double-randomized NAT relays immediately — a direct punch can never land', () => {
  assert.equal(relayThroughFor({ force: false, randomized: true, useRelay: true, relayKey: KEY }), KEY)
})

test('THE PRIVACY TOGGLE: off means never relay, however hard the punch is failing', () => {
  assert.equal(relayThroughFor({ force: true, randomized: true, useRelay: false, relayKey: KEY }), null)
  assert.equal(relayThroughFor({ force: true, randomized: false, useRelay: false, relayKey: KEY }), null)
})

test('no baked relay key is a pure no-op — behaves exactly as before the relay existed', () => {
  for (const force of [true, false]) {
    for (const randomized of [true, false]) {
      assert.equal(relayThroughFor({ force, randomized, useRelay: true, relayKey: null }), null)
    }
  }
})

test('undefined useRelay is treated as OFF — callers must pass the resolved setting', () => {
  // bare.js resolves the persisted value (default on) before calling; a missing
  // flag here means the caller forgot, and silently relaying would be worse.
  assert.equal(relayThroughFor({ force: true, randomized: false, relayKey: KEY }), null)
})

test('the baked relay key decodes to a 32-byte public key', () => {
  assert.ok(RELAY_PUBLIC_KEY, 'a relay key is baked in')
  assert.equal(RELAY_PUBLIC_KEY.length, 32)
  assert.equal(RELAY_PUBLIC_KEY_Z.length, 52)
})

test('THE DRIFT GUARD: the hex we decode is the z32 we show and deployed', () => {
  // relay.js decodes hex (so it needs no z32 dependency at runtime) but the z32
  // string is the human-facing form. If someone rotates the relay and updates one
  // constant without the other, dials would go to a box that is not the relay.
  assert.equal(Buffer.from(z32.decode(RELAY_PUBLIC_KEY_Z)).toString('hex'), RELAY_PUBLIC_KEY_HEX)
})

// PeerLoom Seeder dials: direct first, then through the relay after a failed
// holepunch to that key; never with the switch off.
test('relayingDht: direct first, relay after a failed punch, per key', () => {
  const { relayingDht } = require('../src/lib/relay.js')
  const EventEmitter = require('node:events')
  const RELAY = Buffer.alloc(32, 9)
  const KEY = Buffer.alloc(32, 7)
  const make = (on) => {
    const calls = []
    const dht = { randomized: false, other () { return 'kept' }, connect (key, opts) { const s = new EventEmitter(); calls.push({ opts, s }); return s } }
    return { calls, w: relayingDht(dht, { useRelay: () => on, relayKey: RELAY }) }
  }
  const punch = Object.assign(new Error('x'), { code: 'HOLEPUNCH_ABORTED' })
  const a = make(true)
  a.w.connect(KEY, { keyPair: 'kp' })
  assert.deepEqual(a.calls[0].opts, { keyPair: 'kp' })
  a.calls[0].s.emit('error', punch)
  a.w.connect(KEY, { keyPair: 'kp' })
  assert.deepEqual(a.calls[1].opts, { keyPair: 'kp', relayThrough: RELAY })
  a.w.connect(Buffer.alloc(32, 1), {})
  assert.deepEqual(a.calls[2].opts, {})
  assert.equal(a.w.other(), 'kept')
  const b = make(false)
  b.w.connect(KEY, {})
  b.calls[0].s.emit('error', punch)
  b.w.connect(KEY, {})
  assert.deepEqual(b.calls[1].opts, {})
})

// PearList field report 2026-12-04: two phones on mobile data never synced.
// hyperdht ends direct dials in more ways than the three codes Hyperswarm and the
// old PUNCH_FAILED counted. Any dial that never opened now switches that peer.
test('relayingDht: any failed direct dial switches that peer to the relay', () => {
  const relay = require('../src/lib/relay.js')
  const EventEmitter = require('node:events')
  const RELAY = Buffer.alloc(32, 9)
  const KEY = Buffer.alloc(32, 7)
  for (const code of ['HOLEPUNCH_ABORTED', 'CANNOT_HOLEPUNCH', 'HOLEPUNCH_PROBE_TIMEOUT', 'REMOTE_NOT_HOLEPUNCHING', 'REMOTE_ABORTED', 'REQUEST_TIMEOUT', 'HANDSHAKE_UNFINISHED', undefined]) {
    relay.resetRelayStats()
    const calls = []
    const dht = { randomized: false, connect (key, opts) { const s = new EventEmitter(); calls.push({ opts, s }); return s } }
    const w = relay.relayingDht(dht, { useRelay: () => true, relayKey: RELAY })
    w.connect(KEY, {})
    calls[0].s.emit('error', Object.assign(new Error('x'), code ? { code } : {}))
    w.connect(KEY, {})
    assert.deepEqual(calls[1].opts, { relayThrough: RELAY }, String(code))
    assert.equal(relay.lastDirectFailure().code, code || 'UNKNOWN')
    assert.equal(typeof relay.lastDirectFailure().at, 'number')
    assert.equal(relay.relayDialCount(), 1)
  }
  relay.resetRelayStats()
})

test('relayingDht: a peer that was never reached, or a dial that opened, does not switch', () => {
  const relay = require('../src/lib/relay.js')
  const EventEmitter = require('node:events')
  const RELAY = Buffer.alloc(32, 9)
  const KEY = Buffer.alloc(32, 7)
  const make = () => {
    const calls = []
    const dht = { randomized: false, connect (key, opts) { const s = new EventEmitter(); calls.push({ opts, s }); return s } }
    return { calls, w: relay.relayingDht(dht, { useRelay: () => true, relayKey: RELAY }) }
  }
  for (const code of relay.NOT_A_PATH_FAILURE) {
    relay.resetRelayStats()
    const { calls, w } = make()
    w.connect(KEY, {})
    calls[0].s.emit('error', Object.assign(new Error('x'), { code }))
    w.connect(KEY, {})
    assert.deepEqual(calls[1].opts, {}, code)
    assert.equal(relay.lastDirectFailure(), null)
  }
  relay.resetRelayStats()
  const { calls, w } = make()
  w.connect(KEY, {})
  calls[0].s.emit('open')
  calls[0].s.emit('error', Object.assign(new Error('x'), { code: 'ETIMEDOUT' }))
  w.connect(KEY, {})
  assert.deepEqual(calls[1].opts, {}, 'opened, then dropped: the path was fine')
  assert.equal(relay.relayDialCount(), 0)
  relay.resetRelayStats()
})

test('relayingDht: a network change goes direct first again', () => {
  const relay = require('../src/lib/relay.js')
  const EventEmitter = require('node:events')
  const RELAY = Buffer.alloc(32, 9)
  const KEY = Buffer.alloc(32, 7)
  const calls = []
  const dht = new EventEmitter()
  dht.randomized = false
  dht.connect = (key, opts) => { const s = new EventEmitter(); calls.push({ opts, s }); return s }
  const w = relay.relayingDht(dht, { useRelay: () => true, relayKey: RELAY })
  w.connect(KEY, {})
  calls[0].s.emit('error', Object.assign(new Error('x'), { code: 'CANNOT_HOLEPUNCH' }))
  dht.emit('network-change')
  w.connect(KEY, {})
  assert.deepEqual(calls[1].opts, {})
  relay.resetRelayStats()
})

test('relayingDht: wrapping an already wrapped DHT returns it unchanged', () => {
  const { relayingDht } = require('../src/lib/relay.js')
  const dht = { randomized: false, connect () {} }
  const once = relayingDht(dht, { useRelay: () => true, relayKey: Buffer.alloc(32, 9) })
  assert.equal(relayingDht(once, { useRelay: () => true, relayKey: Buffer.alloc(32, 9) }), once)
})
