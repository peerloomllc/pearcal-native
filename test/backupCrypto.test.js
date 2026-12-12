// TODO #197: password-encrypted automatic backups (proposals/2026-12-12-auto-encrypted-backups.md).
const test = require('node:test')
const assert = require('node:assert/strict')
const {
  encryptBackupText,
  decryptBackupText,
  isEncryptedBackup,
} = require('../src/lib/backupCrypto.js')

const SAMPLE_ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//PearCal//EN',
  'BEGIN:VEVENT',
  'UID:ev-secret-1',
  'DTSTART;VALUE=DATE:20261215',
  'SUMMARY:Doctor appointment (private)',
  'DESCRIPTION:Bring lab results - café',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n')

test('#197: encrypt and decrypt round-trip preserves exact .ics content and leaks no plaintext', () => {
  const sealed = encryptBackupText(SAMPLE_ICS, 'correct horse battery staple')
  assert.equal(isEncryptedBackup(sealed), true)
  assert.ok(!sealed.includes('Doctor appointment'), 'title leaked into ciphertext')
  assert.ok(!sealed.includes('20261215'), 'date leaked into ciphertext')
  assert.ok(!sealed.includes('lab results'), 'description leaked into ciphertext')
  assert.ok(!sealed.includes('BEGIN:VCALENDAR'), 'ICS header leaked into ciphertext')

  const parsed = JSON.parse(sealed)
  assert.equal(parsed.app, 'pearcal')
  assert.equal(parsed.version, 1)
  assert.equal(parsed.format, 'ics')
  assert.equal(parsed.enc.kdf, 'argon2id')
  assert.equal(parsed.enc.cipher, 'xsalsa20poly1305')

  const back = decryptBackupText(sealed, 'correct horse battery staple')
  assert.equal(back, SAMPLE_ICS)
})

test('#197: encrypting twice uses fresh salt and nonce each time', () => {
  const a = JSON.parse(encryptBackupText(SAMPLE_ICS, 'pw123'))
  const b = JSON.parse(encryptBackupText(SAMPLE_ICS, 'pw123'))
  assert.notEqual(a.enc.salt, b.enc.salt)
  assert.notEqual(a.enc.nonce, b.enc.nonce)
  assert.notEqual(a.enc.ct, b.enc.ct)
})

test('#197: wrong password throws wrong password', () => {
  const sealed = encryptBackupText(SAMPLE_ICS, 'right-pass')
  assert.throws(() => decryptBackupText(sealed, 'wrong-pass'), /wrong password/)
})

test('#197: tampered ciphertext or nonce fails authentication', () => {
  const obj = JSON.parse(encryptBackupText(SAMPLE_ICS, 'right-pass'))
  const ctBuf = Buffer.from(obj.enc.ct, 'base64')
  ctBuf[0] ^= 0xff
  obj.enc.ct = ctBuf.toString('base64')
  assert.throws(() => decryptBackupText(JSON.stringify(obj), 'right-pass'), /wrong password/)

  const obj2 = JSON.parse(encryptBackupText(SAMPLE_ICS, 'right-pass'))
  const nonceBuf = Buffer.from(obj2.enc.nonce, 'base64')
  nonceBuf[0] ^= 0x01
  obj2.enc.nonce = nonceBuf.toString('base64')
  assert.throws(() => decryptBackupText(JSON.stringify(obj2), 'right-pass'), /wrong password/)
})

test('#197: invalid password or hostile parameters are rejected', () => {
  assert.throws(() => encryptBackupText(SAMPLE_ICS, ''), /password required/)
  assert.throws(() => decryptBackupText('{}', ''), /password required/)
  assert.throws(() => decryptBackupText('not json', 'pw'), /invalid encrypted backup/)

  const obj = JSON.parse(encryptBackupText(SAMPLE_ICS, 'pw'))
  obj.enc.memlimit = 1024 * 1024 * 1024 // 1 GB hostile parameter
  assert.throws(() => decryptBackupText(JSON.stringify(obj), 'pw'), /invalid backup parameters/)

  const obj2 = JSON.parse(encryptBackupText(SAMPLE_ICS, 'pw'))
  obj2.app = 'other'
  assert.throws(() => decryptBackupText(JSON.stringify(obj2), 'pw'), /unsupported backup format/)
})

test('#197: UI envelope detector matches encrypted backups and ignores plain ICS or other JSON', async () => {
  const { isEncryptedBackup: uiDetect } = await import('../src/ui-shared/lib/backupEnvelope.js')
  const sealed = encryptBackupText(SAMPLE_ICS, 'pw')
  assert.equal(uiDetect(sealed), true)
  assert.equal(uiDetect(SAMPLE_ICS), false)
  assert.equal(uiDetect('{"app":"pearpetal","enc":{"ct":"abc"}}'), false)
  assert.equal(uiDetect('not-json'), false)
  assert.equal(isEncryptedBackup(SAMPLE_ICS), false)
})
