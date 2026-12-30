// Is this file a PearCal update that PeerLoom signed, and newer than this version?
//
// Next to every desktop file a release carries `<name>.sha256` (its checksum) and
// `<name>.sha256.sig` (our Ed25519 signature over that checksum file, base64). The key
// that signs is not in any repo or build. The public half is below. The signed text
// carries the file name, and with it the version. The same check is in PearGuard
// (desktop/src/main/update-verify.js).

const crypto = require('crypto')
const fs = require('fs')

const SIGNING_KEY = 'MCowBQYDK2VwAyEA5zi+H7/urjWacBp9CSJCxa1urBXJbFLxtye771zJ+7Q='
// The names scripts/release.sh gives the two files PearCal updates itself with.
const NAME = /^pearcal-(?:Setup-v(\d+\.\d+\.\d+)\.exe|v(\d+\.\d+\.\d+)-x86_64\.AppImage)$/

// 1.0.10 is newer than 1.0.9.
function isNewer (a, b) {
  const [x, y] = [a, b].map(v => String(v).split('.').map(Number))
  const i = [0, 1, 2].find(n => x[n] !== y[n])
  return i !== undefined && x[i] > y[i]
}

// The digest of `name` from its `<hex>  <filename>` sidecar, once the signature over
// that text is good.
function signedDigest ({ name, sidecar, signature, signingKey = SIGNING_KEY }) {
  const key = crypto.createPublicKey({ key: Buffer.from(signingKey, 'base64'), format: 'der', type: 'spki' })
  if (!crypto.verify(null, Buffer.from(sidecar), key, Buffer.from(signature, 'base64'))) {
    throw new Error(`the checksum of ${name} is not signed by PeerLoom`)
  }
  const m = sidecar.match(/^([0-9a-f]{64})  (.+)\n?$/)
  if (!m || m[2] !== name) throw new Error(`the signed checksum is not for ${name}`)
  return m[1]
}

function sha256File (file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    fs.createReadStream(file).on('error', reject).on('data', d => hash.update(d)).on('end', () => resolve(hash.digest('hex')))
  })
}

// Throws when `file`, published as `name`, must not be installed over `installed`.
async function verifyUpdate ({ file, name, sidecar, signature, installed, signingKey }) {
  const m = name.match(NAME)
  if (!m) throw new Error(`${name} is not a PearCal update`)
  const version = m[1] ?? m[2]
  if (!isNewer(version, installed)) throw new Error(`${version} is not newer than ${installed}`)
  if (await sha256File(file) !== signedDigest({ name, sidecar, signature, signingKey })) {
    throw new Error(`${name} does not match its signed checksum`)
  }
  return version
}

module.exports = { signedDigest, verifyUpdate }
