// TODO #130 — the PeerLoom blind relay, PearCal's off-LAN backstop.
//
// Hyperswarm hole-punches directly whenever it can. On a symmetric / double-
// randomised NAT it never can, and the punch aborts with HOLEPUNCH_ABORTED after
// ~10s. PearCal is phone-TO-phone, so BOTH ends are typically on carrier CGNAT —
// the hardest case there is. A blind relay is one public box both ends can reach
// outbound; hyperdht pairs the two half-connections through it and forwards the
// bytes. The stream stays Noise-encrypted end to end, so the relay carries
// ciphertext plus metadata (which two keys talk, how many bytes) and never a
// readable calendar. Transient encrypted transit, not storage.
//
// The relay node itself is PearTune's (proposal peartune/proposals/2026-07-23-
// blind-relay.md, deployed 2026-07-23) and is deliberately app-agnostic — a blind
// byte-forwarder cares nothing about the app on top. PearCal points at the same
// key; nothing is deployed here.
//
// This file is the pure policy so it is unit-testable — bare.js touches BareKit
// at load and cannot be required from tests. Same split as groupRecord.js.

'use strict'

const b4a = require('b4a')

// The deployed PeerLoom relay's public key. Its private seed lives only on the
// relay box (relay.seed, 0600) + Tim's password manager.
//
// Held BOTH ways on purpose. The z32 form is what the relay node prints, what the
// suite quotes and what the UI shows, so it is the one a human compares against a
// deployment. The hex form is what we actually decode, so this module pulls in no
// dependency that bare.js does not already have (b4a is everywhere; z32 was only a
// transitive dep). test/relay.test.js asserts the two agree, so they cannot drift.
const RELAY_PUBLIC_KEY_Z = 'qshao3eawtzecrt5p7buswr4meyyhw6q6b51qtxazd8wwfdp8uqy'
const RELAY_PUBLIC_KEY_HEX = '75b9886518a46e86123b6f433b509a5a000e53cef0772745f8b8cf4a146d3cdc'

// Null would mean "no relay configured", which relayThroughFor treats as a pure
// no-op — the rollback for this whole feature is emptying this constant.
const RELAY_PUBLIC_KEY = RELAY_PUBLIC_KEY_HEX ? b4a.from(RELAY_PUBLIC_KEY_HEX, 'hex') : null

// The direct-first relay policy — the function Hyperswarm calls per outbound
// connect (`relayThrough` accepts either a key or a `(force, swarm) => key|null`
// fn). Returns the relay key to route through, or null for direct-only.
//
//   force      - Hyperswarm sets peerInfo.forceRelaying=true after a
//                HOLEPUNCH_ABORTED / HOLEPUNCH_DOUBLE_RANDOMIZED_NATS /
//                REMOTE_NOT_HOLEPUNCHABLE for this peer, then retries. This is
//                what makes us direct-FIRST: null on the normal attempt, the key
//                only once a direct punch has actually failed.
//   randomized - this device's own NAT is double-randomized, i.e. a direct punch
//                can never land. Relay from the first attempt (this mirrors
//                Hyperswarm's own default gate, `force || swarm.dht.randomized`).
//   useRelay   - the user's privacy toggle (Profile → Connection, default on).
//                Off means pure peer-to-peer: never touch PeerLoom's relay, and
//                accept that a 0%-punch network simply will not connect.
//   relayKey   - the baked relay key, or null when no relay is configured.
//
// Order matters: the toggle and the is-a-relay-even-configured check gate first,
// so a user who opted out never relays regardless of what their NAT is doing.
function relayThroughFor ({ force, randomized, useRelay, relayKey }) {
  if (!useRelay || !relayKey) return null
  return (force || randomized) ? relayKey : null
}

// Hyperswarm's own list of errors after which it switches a peer to the relay
// (hyperswarm/index.js shouldForceRelaying). Kept for reference; relayingDht
// below switches on far more than these.
const PUNCH_FAILED = new Set(['HOLEPUNCH_ABORTED', 'HOLEPUNCH_DOUBLE_RANDOMIZED_NATS', 'REMOTE_NOT_HOLEPUNCHABLE'])

// hyperdht ends a direct dial in many more ways than those three:
// HOLEPUNCH_PROBE_TIMEOUT, CANNOT_HOLEPUNCH, REMOTE_NOT_HOLEPUNCHING,
// REMOTE_ABORTED, a dht-rpc REQUEST_TIMEOUT mid-probe, an unfinished handshake.
// After those Hyperswarm keeps dialling direct forever, and two phones on mobile
// data never sync (PearList field reports 2026-10-15 and 2026-12-04). So any dial
// that errors before it opens switches that peer to the relay, except these
// codes, which say nothing about the path between the two devices: the peer was
// not found or not reached at all, the swarm is suspended or shutting down, or
// the connection was a duplicate.
const NOT_A_PATH_FAILURE = new Set([
  'PEER_NOT_FOUND', 'PEER_CONNECTION_FAILED', 'SUSPENDED', 'NODE_DESTROYED',
  'DUPLICATE_CONNECTION', 'SERVER_INCOMPATIBLE', 'SERVER_ERROR',
  'KEYPAIR_ALREADY_USED', 'ALREADY_LISTENING'
])

// The newest failed direct dial, for the relay line in Settings, so a field
// report can say what happened instead of "it did not sync".
let lastFailure = null
// How many dials THIS device sent through the relay. hyperdht's own relaying
// counters only climb on the side that accepted.
let relayDials = 0
function lastDirectFailure () { return lastFailure }
function relayDialCount () { return relayDials }
// For tests, and for bare.js when it tears the backend down.
function resetRelayStats () { lastFailure = null; relayDials = 0 }

const WRAPPED = Symbol('relayingDht')

// Wraps a DHT so every outbound dial is direct first, per remote key: after a
// direct dial to a key fails, later dials to it go through the relay. Used for
// the main swarm's DHT (so peer dials get the wider rule above) and so for
// PeerLoom Seeder dials, which use dht.connect outside Hyperswarm. A seeder on a
// Start9 is reachable from a phone on the same network only through the relay.
// From PearCircle (pearcircle #245), PearOffice and PearList (#216, #272).
//   useRelay - () => the live toggle; relayKey - as above.
function relayingDht (dht, { useRelay, relayKey }) {
  if (dht && dht[WRAPPED]) return dht
  const failed = new Set()
  // A failed punch is a fact about the network it happened on. After a network
  // change (mobile data to wifi, say) go direct first again, so two phones that
  // now share a wifi do not keep routing through the relay.
  if (typeof dht.on === 'function') dht.on('network-change', () => failed.clear())
  function connect (remotePublicKey, opts = {}) {
    const key = b4a.toString(remotePublicKey, 'hex')
    const relayThrough = relayThroughFor({ force: failed.has(key), randomized: !!dht.randomized, useRelay: useRelay(), relayKey })
    // Hyperswarm may already have asked for the relay itself.
    const viaRelay = !!(relayThrough || opts.relayThrough)
    if (viaRelay) relayDials++
    const socket = dht.connect(remotePublicKey, relayThrough ? { ...opts, relayThrough } : opts)
    let opened = false
    socket.on('open', () => { opened = true })
    socket.on('error', (err) => {
      // A connection that opened and later dropped found its path. Only a
      // direct dial that never opened says anything about the route.
      if (opened || viaRelay) return
      const code = (err && err.code) || 'UNKNOWN'
      if (NOT_A_PATH_FAILURE.has(code)) return
      failed.add(key)
      lastFailure = { code, at: Date.now() }
    })
    return socket
  }
  return new Proxy(dht, {
    get (target, prop) {
      if (prop === WRAPPED) return true
      if (prop === 'connect') return connect
      const v = Reflect.get(target, prop, target)
      return typeof v === 'function' ? v.bind(target) : v
    }
  })
}

module.exports = {
  RELAY_PUBLIC_KEY,
  RELAY_PUBLIC_KEY_Z,
  RELAY_PUBLIC_KEY_HEX,
  relayThroughFor,
  relayingDht,
  PUNCH_FAILED,
  NOT_A_PATH_FAILURE,
  lastDirectFailure,
  relayDialCount,
  resetRelayStats
}
