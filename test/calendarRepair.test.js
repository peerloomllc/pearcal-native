const test = require('node:test')
const assert = require('node:assert/strict')
const os = require('os')
const path = require('path')
const fs = require('fs')
const Corestore = require('corestore')
const b4a = require('b4a')

const sodium = require('sodium-native')
const { buildMarker, verifyMarker } = require('../src/lib/migration.js')
const { rekeyGroup } = require('../src/lib/rekey.js')

function makeKeypair () {
  const pk = b4a.alloc(sodium.crypto_sign_PUBLICKEYBYTES)
  const sk = b4a.alloc(sodium.crypto_sign_SECRETKEYBYTES)
  sodium.crypto_sign_keypair(pk, sk)
  return { publicKey: b4a.toString(pk, 'hex'), secretKey: b4a.toString(sk, 'hex') }
}

test('migration marker authenticates newEncryptionKey and rejects tampering', () => {
  const kp = makeKeypair()
  const profile = { id: kp.publicKey, publicKey: kp.publicKey, secretKey: kp.secretKey }
  const descriptor = {
    oldGroupId: 'g-old',
    newGroupId: 'g-new',
    newGroupKey: 'aa'.repeat(32),
    newEncryptionKey: 'bb'.repeat(32),
    preparedAt: 1000,
  }
  const marker = buildMarker(descriptor, profile, 2000)
  assert.equal(marker.newEncryptionKey, 'bb'.repeat(32))
  assert.equal(verifyMarker(marker, { expectedOwnerId: profile.id, expectedOldGroupId: 'g-old' }), true)

  // Tampering with newEncryptionKey invalidates the signature
  const tampered = { ...marker, newEncryptionKey: 'cc'.repeat(32) }
  assert.equal(verifyMarker(tampered, { expectedOwnerId: profile.id, expectedOldGroupId: 'g-old' }), false)

  // Non-owner signature fails expectedOwnerId check
  const other = makeKeypair()
  assert.equal(verifyMarker(marker, { expectedOwnerId: other.publicKey, expectedOldGroupId: 'g-old' }), false)
})

test('rekeyGroup builds encrypted base from fallbackSnapshot when oldBase is absent', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pearcal-rekey-'))
  const store = new Corestore(dir)
  try {
    const encKey = '12'.repeat(32)
    const fallbackSnapshot = {
      avatars: [],
      events: [{
        key: 'events:2026-12-25:ev1',
        value: { id: 'ev1', title: 'Dinner', date: '2026-12-25', groups: ['g-old', 'g-other'] },
      }],
      rsvps: [],
    }
    const fallbackGroupRecord = {
      id: 'g-old',
      name: 'Family',
      ownerId: 'owner1',
      members: [{ id: 'owner1', name: 'Tim' }],
      encryptionKey: 'ff'.repeat(32),
      brokenAt: 12345,
      brokenError: 'corrupt',
    }
    const { newBase, descriptor } = await rekeyGroup({
      oldBase: null,
      oldGroupId: 'g-old',
      newGroupId: 'g-new',
      store,
      encryptionKey: encKey,
      fallbackSnapshot,
      fallbackGroupRecord,
    })

    assert.equal(descriptor.newGroupId, 'g-new')
    assert.equal(descriptor.newEncryptionKey, encKey)
    assert.equal(b4a.toString(newBase.encryptionKey, 'hex'), encKey)

    const groupNode = await newBase.view.get('groups:g-new')
    assert.equal(groupNode.value.name, 'Family')
    assert.equal(groupNode.value.encrypted, true)
    assert.equal(groupNode.value.encryptionKey, undefined)
    assert.equal(groupNode.value.brokenAt, undefined)

    const evNode = await newBase.view.get('events:2026-12-25:ev1')
    assert.deepEqual(evNode.value.groups, ['g-new', 'g-other'])

    await newBase.close()
  } finally {
    await store.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
