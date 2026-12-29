// TODO #210: a device with its own personal base joins another device's.
const test = require('node:test')
const assert = require('node:assert/strict')
const { personalAddress, personalNamespace, joinedMeta, reusedOwnCore, holdsGrant } = require('../src/lib/personalNamespace.js')

const A = 'aa'.repeat(32)
const B = 'bb'.repeat(32)

test('every link of a fresh device gets its own namespace', () => {
  const { switching, meta } = joinedMeta(null, B, 5)
  assert.equal(switching, false)
  assert.ok(personalNamespace(meta).startsWith('personal:' + B + ':'))
  assert.deepEqual(meta, { key: B, createdAt: 5, adoptedFromPair: true, ns: meta.ns })
  assert.notEqual(joinedMeta(null, B, 5).meta.ns, meta.ns)
})

test('a device leaving its own base gets a namespace for the new one', () => {
  const { switching, meta } = joinedMeta({ key: A, createdAt: 1 }, B, 5)
  assert.equal(switching, true)
  assert.ok(personalNamespace(meta).startsWith('personal:' + B + ':'))
})

test('pairing again to the same base keeps the namespace', () => {
  const first = joinedMeta({ key: A }, B).meta
  const again = joinedMeta(first, B)
  assert.equal(again.switching, false)
  assert.equal(again.meta.ns, first.ns)
  assert.equal(joinedMeta({ ...first, retiredWriter: A }, B).meta.retiredWriter, A)
  assert.equal(joinedMeta({ key: B, adoptedFromPair: true, grantedAt: 7 }, B).meta.grantedAt, 7)
  assert.equal(joinedMeta({ key: B, adoptedFromPair: true }, B).meta.ns, undefined)
})

test('only a joined device on the core of its own base counts as stuck', () => {
  const joined = { key: B, adoptedFromPair: true }
  assert.equal(reusedOwnCore(joined, A, A), true)
  assert.equal(reusedOwnCore(joined, A, B), false)
  assert.equal(reusedOwnCore(joined, A, null), false)
  assert.equal(reusedOwnCore({ key: A }, A, A), false)
  assert.equal(reusedOwnCore({ ...joined, ns: 'personal:' + B }, A, A), false)
})

test('an encrypted base has an address of its own, an older one uses its key', () => {
  const key = Buffer.from(B, 'hex')
  const address = personalAddress({ key, encryptionKey: Buffer.alloc(32, 1) })
  assert.match(address, /^[0-9a-f]{64}$/)
  assert.notEqual(address, B)
  assert.equal(address, personalAddress({ key, encryptionKey: Buffer.alloc(32, 2) }))
  assert.equal(personalAddress({ key, encryptionKey: null }), B)
})

test('the device that created the base is never stuck, even after pairing again', () => {
  const again = joinedMeta({ key: B, createdAt: 1 }, B).meta
  assert.equal(again.adoptedFromPair, true)
  assert.equal(reusedOwnCore(again, B, B), false)
})

test('a sibling that cleared its old blocks still holds the grant', () => {
  const peer = (contiguous, blocks) => ({ remoteContiguousLength: contiguous, remoteBitfield: { get: i => blocks.includes(i) } })
  assert.equal(holdsGrant(peer(7, []), 7, 7), true)
  assert.equal(holdsGrant(peer(0, [6]), 7, 7), true)
  assert.equal(holdsGrant(peer(0, [9]), 7, 10), true)
  assert.equal(holdsGrant(peer(0, [5]), 7, 10), false)
})
