// A linked device that never got write access to the personal base asks for
// it again (TODO #209, proposals/2026-12-21-half-linked-device.md).
//
// Linked devices share one identity key (from the recovery phrase), so the
// request is signed by it and a writable sibling checks the signature against
// its own identityPublicKey. `sodium` is passed in (sodium-native).

const HEX64 = /^[0-9a-f]{64}$/i

function signedText (bootstrap, writerKey) {
  return Buffer.from('pearcal-personal-writer:' + bootstrap.toLowerCase() + ':' + writerKey.toLowerCase())
}

function buildPersonalWriterRequest (sodium, identityKeyPair, bootstrap, writerKey) {
  const sig = Buffer.alloc(sodium.crypto_sign_BYTES)
  sodium.crypto_sign_detached(sig, signedText(bootstrap, writerKey), identityKeyPair.secretKey)
  return { type: 'personalWriterRequest', bootstrap, writerKey, sig: sig.toString('hex') }
}

// { ok: true } or { ok: false, reason }. Only the message itself is checked
// here; the caller still checks writable, already-a-writer and the markers.
function checkPersonalWriterRequest (sodium, msg, { bootstrap, identityPublicKey }) {
  if (!msg || !HEX64.test(msg.writerKey ?? '') || !HEX64.test(msg.bootstrap ?? '')) return { ok: false, reason: 'malformed' }
  if (!/^[0-9a-f]{128}$/i.test(msg.sig ?? '')) return { ok: false, reason: 'malformed' }
  if (!bootstrap || msg.bootstrap.toLowerCase() !== bootstrap.toLowerCase()) return { ok: false, reason: 'other_base' }
  if (!identityPublicKey) return { ok: false, reason: 'no_identity' }
  const ok = sodium.crypto_sign_verify_detached(Buffer.from(msg.sig, 'hex'), signedText(msg.bootstrap, msg.writerKey), Buffer.from(identityPublicKey))
  return ok ? { ok: true } : { ok: false, reason: 'bad_signature' }
}

module.exports = { buildPersonalWriterRequest, checkPersonalWriterRequest }
