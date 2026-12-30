// Linking a device: the number and the messages behind it (TODO #304).
const test = require('node:test')
const assert = require('node:assert/strict')
const sodium = require('sodium-native')
const { pairCommit, pairMac, verifyPairMac, pairNumber, signPair, verifyPair, cleanDeviceName } = require('../src/lib/pairHandshake.js')

const [T, h, nS, nP, other] = ['a', 'b', 'c', 'd', 'e'].map(c => c.repeat(64))

test('the number is six digits and depends on every part', () => {
  const n = pairNumber(sodium, T, h, nS, nP)
  assert.match(n, /^\d{6}$/)
  assert.equal(pairNumber(sodium, T, h, nS, nP), n)
  for (const args of [[other, h, nS, nP], [T, other, nS, nP], [T, h, other, nP], [T, h, nS, other]]) assert.notEqual(pairNumber(sodium, ...args), n)
})

test('small numbers keep their zeros', () => {
  const all = Array.from({ length: 300 }, (_, i) => pairNumber(sodium, T, h, nS, i.toString(16).padStart(64, '0')))
  assert.ok(all.every(n => /^\d{6}$/.test(n)) && all.some(n => n[0] === '0'))
})

test('a mac fits its own message on its own connection only', () => {
  const mac = pairMac(sodium, T, h, ['hello2', pairCommit(sodium, nS)])
  assert.ok(verifyPairMac(sodium, T, h, ['hello2', pairCommit(sodium, nS)], mac))
  assert.ok(!verifyPairMac(sodium, T, h, ['ready', pairCommit(sodium, nS)], mac))
  assert.ok(!verifyPairMac(sodium, T, other, ['hello2', pairCommit(sodium, nS)], mac))
  assert.ok(!verifyPairMac(sodium, other, h, ['hello2', pairCommit(sodium, nS)], mac))
  for (const bad of [undefined, null, '', 'zz', mac.slice(2), [mac]]) assert.ok(!verifyPairMac(sodium, T, h, ['hello2', pairCommit(sodium, nS)], bad))
})

test('the signature is checked against the identity in the link', () => {
  const [pk, sk] = [Buffer.alloc(32), Buffer.alloc(64)]
  sodium.crypto_sign_keypair(pk, sk)
  const id = pk.toString('hex')
  const sig = signPair(sodium, h, nS, nP, sk)
  assert.ok(verifyPair(sodium, h, nS, nP, sig, id))
  assert.ok(verifyPair(sodium, h, nS, nP, sig, id.toUpperCase()))
  assert.ok(!verifyPair(sodium, h, nS, nP, sig, other))
  assert.ok(!verifyPair(sodium, other, nS, nP, sig, id))
  for (const bad of [undefined, null, '', sig.slice(2)]) assert.ok(!verifyPair(sodium, h, nS, nP, bad, id))
})

test('names from another device are cleaned', () => {
  assert.equal(cleanDeviceName('  Pixel\u202e 9\n '), 'Pixel 9')
  assert.equal(cleanDeviceName('x'.repeat(90)).length, 40)
  for (const v of [undefined, null, 5, {}]) assert.equal(cleanDeviceName(v), '')
})
