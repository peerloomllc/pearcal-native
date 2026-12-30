const test = require('node:test')
const assert = require('node:assert/strict')
const b4a = require('b4a')
const sodium = require('sodium-native')
const { signedLeave, leaveSigner } = require('../src/lib/leaveNotice.js')

function keyPair () {
  const publicKey = b4a.alloc(sodium.crypto_sign_PUBLICKEYBYTES)
  const secretKey = b4a.alloc(sodium.crypto_sign_SECRETKEYBYTES)
  sodium.crypto_sign_keypair(publicKey, secretKey)
  return { publicKey, secretKey }
}

const ana = keyPair()
const here = b4a.alloc(64, 1)
const sent = (over) => JSON.parse(JSON.stringify(signedLeave({ groupId: 'g1', memberId: 'ana', connection: here, identityKeyPair: ana, ...over })))

test('the notice says who signed it, and older versions still find their fields', () => {
  const msg = sent()
  assert.equal(msg.memberLeft, 'ana')
  assert.equal(msg.groupId, 'g1')
  assert.equal('old' in msg, false)
  assert.equal(leaveSigner(msg, here), b4a.toString(ana.publicKey, 'hex'))
})

test('it only counts on the connection, for the member and in the calendar it was signed for', () => {
  assert.equal(leaveSigner(sent(), b4a.alloc(64, 2)), null)
  assert.equal(leaveSigner({ ...sent(), memberLeft: 'ben' }, here), null)
  assert.equal(leaveSigner({ ...sent(), groupId: 'g2' }, here), null)
  assert.equal(leaveSigner({ ...sent(), identityPublicKey: b4a.toString(keyPair().publicKey, 'hex') }, here), null)
})

test('damaged fields are not a signature', () => {
  for (const sig of [undefined, null, 5, '', 'zz', {}]) assert.equal(leaveSigner({ ...sent(), sig }, here), null)
  for (const identityPublicKey of [undefined, 5, '', {}]) assert.equal(leaveSigner({ ...sent(), identityPublicKey }, here), null)
})

test('a proof for a member id from before 1.0.22 goes along', () => {
  const old = { id: 'ana', sig: 'ff' }
  assert.deepEqual(sent({ old }).old, old)
})
