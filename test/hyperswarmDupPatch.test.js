const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const Hyperswarm = require('hyperswarm')
const { applyDupFix, HEAR_MS } = require('../src/lib/hyperswarmDupPatch')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
class Conn extends EventEmitter {
  constructor (name, bytes) { super(); this.name = name; this.remotePublicKey = 'k'; this.rawBytesRead = this.rawBytesWritten = bytes; this.destroying = false }
  destroy () { this.destroying = true }
}
// A stand-in whose own rule is "the new one always takes over".
function swarm (existing) {
  class S { _handleServerConnection (conn) { const existingIsOutdated = true; if (existingIsOutdated) this.taken = conn.name } }
  assert.equal(applyDupFix(S), true)
  const s = new S()
  s._allConnections = new Map(existing ? [['k', existing]] : [])
  return s
}

test('the patch applies to the installed Hyperswarm, once', () => {
  assert.equal(applyDupFix(Hyperswarm), true)
  const patched = Hyperswarm.prototype._handleServerConnection
  assert.equal(applyDupFix(Hyperswarm), true)
  assert.ok(Hyperswarm.prototype._handleServerConnection === patched)
})

test('a changed Hyperswarm is left alone', () => {
  class S { _handleServerConnection () {} }
  assert.equal(applyDupFix(S), false)
})

test('a silent newcomer is dropped, the working connection stays', async () => {
  const old = new Conn('old', 10); const conn = new Conn('new', 0); const s = swarm(old)
  s._handleServerConnection(conn)
  await sleep(HEAR_MS + 200)
  assert.equal(s.taken, undefined)
  assert.equal(conn.destroying, true)
  assert.equal(old.destroying, false)
})

test('a newcomer that is heard from takes over at once', async () => {
  const conn = new Conn('new', 0); const s = swarm(new Conn('old', 10))
  s._handleServerConnection(conn)
  await sleep(100)
  assert.equal(s.taken, undefined)
  conn.rawBytesRead = 18
  await sleep(150)
  assert.equal(s.taken, 'new')
  assert.equal(conn.listenerCount('error'), 0)
})

test('the newcomer takes over when the old connection closes meanwhile', async () => {
  const old = new Conn('old', 10); const s = swarm(old)
  s._handleServerConnection(new Conn('new', 0))
  old.destroying = true
  await sleep(150)
  assert.equal(s.taken, 'new')
})

test('no old connection, or one not used yet: no wait', () => {
  for (const old of [null, new Conn('old', 0)]) {
    const s = swarm(old)
    s._handleServerConnection(new Conn('new', 0))
    assert.equal(s.taken, 'new')
  }
})
