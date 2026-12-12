// Password-based encryption for automatic calendar backups (TODO #197,
// proposals/2026-12-12-auto-encrypted-backups.md).
//
// Matches PearPetal's encrypted backup envelope: Argon2id (INTERACTIVE) key
// derivation + XSalsa20-Poly1305 secretbox using the sodium-native already
// bundled in the Bare worklet and Electron main process.

const sodium = require('sodium-native')
const b4a = require('b4a')

const BACKUP_APP = 'pearcal'
const BACKUP_VERSION = 1
const MAX_OPSLIMIT = 10
const MAX_MEMLIMIT = 256 * 1024 * 1024

function isEncryptedBackup (rawText) {
  if (typeof rawText !== 'string') return false
  const trimmed = rawText.trim()
  if (!trimmed.startsWith('{')) return false
  try {
    const obj = JSON.parse(trimmed)
    return obj?.app === BACKUP_APP && !!obj?.enc && typeof obj.enc.ct === 'string'
  } catch {
    return false
  }
}

function encryptBackupText (plaintext, password) {
  if (typeof plaintext !== 'string') throw new Error('backup content must be a string')
  if (typeof password !== 'string' || password.length === 0) throw new Error('password required')

  const opslimit = sodium.crypto_pwhash_OPSLIMIT_INTERACTIVE
  const memlimit = sodium.crypto_pwhash_MEMLIMIT_INTERACTIVE
  const salt = b4a.alloc(sodium.crypto_pwhash_SALTBYTES)
  const nonce = b4a.alloc(sodium.crypto_secretbox_NONCEBYTES)
  sodium.randombytes_buf(salt)
  sodium.randombytes_buf(nonce)

  const key = b4a.alloc(sodium.crypto_secretbox_KEYBYTES)
  try {
    sodium.crypto_pwhash(
      key,
      b4a.from(password, 'utf8'),
      salt,
      opslimit,
      memlimit,
      sodium.crypto_pwhash_ALG_ARGON2ID13
    )
    const msg = b4a.from(plaintext, 'utf8')
    const ct = b4a.alloc(msg.length + sodium.crypto_secretbox_MACBYTES)
    sodium.crypto_secretbox_easy(ct, msg, nonce, key)
    return JSON.stringify({
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      format: 'ics',
      enc: {
        kdf: 'argon2id',
        opslimit,
        memlimit,
        salt: b4a.toString(salt, 'base64'),
        nonce: b4a.toString(nonce, 'base64'),
        cipher: 'xsalsa20poly1305',
        ct: b4a.toString(ct, 'base64'),
      },
    })
  } finally {
    key.fill(0)
  }
}

function decryptBackupText (rawText, password) {
  if (typeof rawText !== 'string') throw new Error('invalid encrypted backup')
  if (typeof password !== 'string' || password.length === 0) throw new Error('password required')

  let obj
  try { obj = JSON.parse(rawText.trim()) } catch { throw new Error('invalid encrypted backup') }
  if (obj?.app !== BACKUP_APP || obj?.version !== BACKUP_VERSION) {
    throw new Error('unsupported backup format')
  }
  const enc = obj.enc
  if (!enc || enc.kdf !== 'argon2id' || enc.cipher !== 'xsalsa20poly1305') {
    throw new Error('unsupported backup cipher')
  }
  const opslimit = Number(enc.opslimit)
  const memlimit = Number(enc.memlimit)
  if (!Number.isInteger(opslimit) || opslimit < 1 || opslimit > MAX_OPSLIMIT) {
    throw new Error('invalid backup parameters')
  }
  if (!Number.isInteger(memlimit) || memlimit < 8192 || memlimit > MAX_MEMLIMIT) {
    throw new Error('invalid backup parameters')
  }
  if (typeof enc.salt !== 'string' || typeof enc.nonce !== 'string' || typeof enc.ct !== 'string') {
    throw new Error('invalid encrypted backup')
  }

  const salt = b4a.from(enc.salt, 'base64')
  const nonce = b4a.from(enc.nonce, 'base64')
  const ct = b4a.from(enc.ct, 'base64')
  if (salt.length !== sodium.crypto_pwhash_SALTBYTES ||
      nonce.length !== sodium.crypto_secretbox_NONCEBYTES ||
      ct.length < sodium.crypto_secretbox_MACBYTES) {
    throw new Error('invalid encrypted backup')
  }

  const key = b4a.alloc(sodium.crypto_secretbox_KEYBYTES)
  try {
    sodium.crypto_pwhash(
      key,
      b4a.from(password, 'utf8'),
      salt,
      opslimit,
      memlimit,
      sodium.crypto_pwhash_ALG_ARGON2ID13
    )
    const out = b4a.alloc(ct.length - sodium.crypto_secretbox_MACBYTES)
    const ok = sodium.crypto_secretbox_open_easy(out, ct, nonce, key)
    if (!ok) throw new Error('wrong password')
    return b4a.toString(out, 'utf8')
  } finally {
    key.fill(0)
  }
}

module.exports = {
  BACKUP_APP,
  BACKUP_VERSION,
  isEncryptedBackup,
  encryptBackupText,
  decryptBackupText,
}
