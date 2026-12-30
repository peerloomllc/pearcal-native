// Linking a device with a number on both. Copied from peerloom-device-link 0.5.1
// (src/handshake.js, `confirmLink`). Pure: no I/O.
//
// `T` is the secret in the link, `h` the connection's handshakeHash: the same on
// both ends of one connection, different on every other.
//
//   new -> old   hello2   commit = H(nS), mac
//   old -> new   ready    nP, mac
//   new -> old   reveal   nS, name, platform, caps, mac
//   both show    pairNumber(T, h, nS, nP)
//   old -> new   granted, after a tap on Link, signed over (h, nS, nP)
//
// `sodium` is passed in (sodium-native).

const HEX64 = /^[0-9a-f]{64}$/
const PAIR_NS = 'peerloom/pair/2'

function hash (sodium, parts, key) {
  const out = Buffer.alloc(32)
  const input = Buffer.from(JSON.stringify([PAIR_NS, ...parts]))
  if (key) sodium.crypto_generichash(out, input, key)
  else sodium.crypto_generichash(out, input)
  return out
}

const pairCommit = (sodium, nS) => hash(sodium, ['commit', nS]).toString('hex')

// `parts` starts with the message type, so one message's mac never fits another.
const pairMac = (sodium, T, h, parts) => hash(sodium, [h, ...parts], Buffer.from(T, 'hex')).toString('hex')

function verifyPairMac (sodium, T, h, parts, mac) {
  if (typeof mac !== 'string' || !HEX64.test(mac)) return false
  return sodium.sodium_memcmp(Buffer.from(pairMac(sodium, T, h, parts), 'hex'), Buffer.from(mac, 'hex'))
}

// Six digits, as text: '042915'.
function pairNumber (sodium, T, h, nS, nP) {
  const hex = hash(sodium, ['number', h, nS, nP], Buffer.from(T, 'hex')).toString('hex')
  return String(parseInt(hex.slice(0, 12), 16) % 1000000).padStart(6, '0')
}

function signPair (sodium, h, nS, nP, identitySecretKey) {
  const sig = Buffer.alloc(sodium.crypto_sign_BYTES)
  sodium.crypto_sign_detached(sig, hash(sodium, ['granted', h, nS, nP]), identitySecretKey)
  return sig.toString('hex')
}

function verifyPair (sodium, h, nS, nP, signature, identityPublicKey) {
  if (typeof signature !== 'string' || !/^[0-9a-f]{128}$/.test(signature) || !HEX64.test(String(identityPublicKey).toLowerCase())) return false
  return sodium.crypto_sign_verify_detached(Buffer.from(signature, 'hex'), hash(sodium, ['granted', h, nS, nP]), Buffer.from(identityPublicKey, 'hex'))
}

// A name from another device, shown in the question on this one.
const cleanDeviceName = (v) => typeof v === 'string'
  ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, 40)
  : ''

module.exports = { HEX64, pairCommit, pairMac, verifyPairMac, pairNumber, signPair, verifyPair, cleanDeviceName }
