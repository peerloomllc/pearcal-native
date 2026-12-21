// TODO #209: a half-linked device asks for write access again, signed by the
// identity linked devices share.
const test = require('node:test')
const assert = require('node:assert/strict')
const sodium = require('sodium-native')
const { buildPersonalWriterRequest, checkPersonalWriterRequest } = require('../src/lib/personalWriterRequest.js')

function keyPair () {
  const publicKey = Buffer.alloc(sodium.crypto_sign_PUBLICKEYBYTES)
  const secretKey = Buffer.alloc(sodium.crypto_sign_SECRETKEYBYTES)
  sodium.crypto_sign_keypair(publicKey, secretKey)
  return { publicKey, secretKey }
}
const me = keyPair()
const BOOT = 'ab'.repeat(32)
const KEY = 'cd'.repeat(32)
const req = buildPersonalWriterRequest(sodium, me, BOOT, KEY)

test('a request from the same identity for this base passes', () => {
  assert.equal(req.type, 'personalWriterRequest')
  assert.deepEqual(checkPersonalWriterRequest(sodium, req, { bootstrap: BOOT, identityPublicKey: me.publicKey }), { ok: true })
  assert.deepEqual(checkPersonalWriterRequest(sodium, JSON.parse(JSON.stringify(req)), { bootstrap: BOOT.toUpperCase(), identityPublicKey: me.publicKey }), { ok: true })
})

test('another identity is refused', () => {
  assert.equal(checkPersonalWriterRequest(sodium, req, { bootstrap: BOOT, identityPublicKey: keyPair().publicKey }).reason, 'bad_signature')
})

test('a request for another personal base is refused', () => {
  assert.equal(checkPersonalWriterRequest(sodium, req, { bootstrap: 'ef'.repeat(32), identityPublicKey: me.publicKey }).reason, 'other_base')
})

test('a changed writer key breaks the signature', () => {
  assert.equal(checkPersonalWriterRequest(sodium, { ...req, writerKey: '11'.repeat(32) }, { bootstrap: BOOT, identityPublicKey: me.publicKey }).reason, 'bad_signature')
})

test('malformed requests are refused', () => {
  for (const bad of [null, {}, { ...req, sig: 'x' }, { ...req, writerKey: 'zz' }, { ...req, bootstrap: undefined }]) {
    assert.equal(checkPersonalWriterRequest(sodium, bad, { bootstrap: BOOT, identityPublicKey: me.publicKey }).ok, false)
  }
  assert.equal(checkPersonalWriterRequest(sodium, req, { bootstrap: BOOT, identityPublicKey: null }).reason, 'no_identity')
})
