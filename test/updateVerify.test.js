const test = require('node:test')
const assert = require('node:assert')
const crypto = require('crypto')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { verifyUpdate, signedDigest } = require('../electron/src/main/update-verify.js')

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
const signingKey = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
const sign = (text, key = privateKey) => crypto.sign(null, Buffer.from(text), key).toString('base64')
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pearcal-update-')), 'download')
fs.writeFileSync(file, 'the new version')
test.after(() => fs.rmSync(path.dirname(file), { recursive: true }))
const sum = (name, text = 'the new version') => crypto.createHash('sha256').update(text).digest('hex') + '  ' + name + '\n'
const EXE = 'pearcal-Setup-v1.0.68.exe'
const APPIMAGE = 'pearcal-v1.0.68-x86_64.AppImage'
const check = (o) => {
  const sidecar = o.sidecar ?? sum(o.name)
  return verifyUpdate({ file, installed: '1.0.67', signingKey, sidecar, signature: sign(sidecar), ...o })
}

test('a signed, newer update may be installed', async () => {
  assert.equal(await check({ name: EXE }), '1.0.68')
  assert.equal(await check({ name: APPIMAGE }), '1.0.68')
  assert.equal(await check({ name: EXE, installed: '1.0.9' }), '1.0.68')
})

test('anything else may not', async () => {
  const other = crypto.generateKeyPairSync('ed25519').privateKey
  await assert.rejects(check({ name: EXE, signature: sign(sum(EXE), other) }), /not signed/)
  await assert.rejects(check({ name: EXE, signature: '' }), /not signed/)
  await assert.rejects(check({ name: EXE, sidecar: sum(EXE, 'another file') }), /does not match/)
  await assert.rejects(check({ name: EXE, sidecar: sum('pearcal-Setup-v1.0.66.exe') }), /not for/)
  await assert.rejects(check({ name: EXE, installed: '1.0.68' }), /not newer/)
  await assert.rejects(check({ name: EXE, installed: '1.0.100' }), /not newer/)
  await assert.rejects(check({ name: 'pearguard-v1.0.68.exe' }), /not a PearCal update/)
  await assert.rejects(check({ name: 'pearcal-v1.0.68.apk' }), /not a PearCal update/)
})

test('without a key of its own the check uses the release key', () => {
  assert.throws(() => signedDigest({ name: EXE, sidecar: sum(EXE), signature: sign(sum(EXE)) }), /not signed/)
})

test('the release script signs what the app checks, under the names it knows', () => {
  const sh = fs.readFileSync(path.join(__dirname, '../scripts/release.sh'), 'utf8')
  assert.match(sh, /release_sign_checksum "\$_artifact"/)
  assert.match(sh, /CHECKSUM_ARTIFACTS\+=\("\$\{_artifact\}\.sha256" "\$\{_artifact\}\.sha256\.sig"\)/)
})
