// Which store namespace the personal base lives in (TODO #210,
// proposals/2026-12-21-joined-device-own-log.md).
//
// A device that created its own personal base and then joined another device's
// must not reuse its old local core: its Autobase boot pointer belongs to the
// old base, and the device never receives anything again. Such a device opens
// the joined base in a namespace of its own, stored as `ns` in
// personalMeta:bootstrap. Everyone else stays in 'personal'.
//
// Every link gets a new name, so a new writer key: a device that lost the link
// (power loss, wiped data) would otherwise write over the entries its old key
// still has on the other devices, and nobody can tell it in time.

const b4a = require('b4a')
const { randomBytes, hash } = require('hypercore-crypto')

const DEFAULT_NS = 'personal'

function personalNamespace (meta) {
  return meta?.ns || DEFAULT_NS
}

function joinedNamespace (baseKeyHex) {
  return DEFAULT_NS + ':' + baseKeyHex + ':' + b4a.toString(randomBytes(8), 'hex')
}

// The record to store when joining `baseKeyHex`. Pairing again to the base the
// device still has keeps its namespace.
function joinedMeta (prev, baseKeyHex, now = Date.now()) {
  const switching = !!prev?.key && prev.key !== baseKeyHex
  const ns = prev?.key === baseKeyHex ? prev.ns : joinedNamespace(baseKeyHex)
  const retiredWriter = switching ? null : prev?.retiredWriter
  return {
    switching,
    meta: { key: baseKeyHex, createdAt: now, adoptedFromPair: true, ...(ns ? { ns } : {}), ...(retiredWriter ? { retiredWriter } : {}), ...(!switching && prev?.grantedAt ? { grantedAt: prev.grantedAt } : {}), ...(!switching && prev?.old ? { old: prev.old } : {}) }
  }
}

// Whether the local core once started a base of its own. `ownLocalHex` is the
// 'autobase/local' record on it: Autobase writes it on the core a base starts
// from, and unlike the first blocks it is never cleared by retention.
// The device that created the joined base has it too, and pairing again marks
// it adoptedFromPair, so its core is recognised by its key.
function reusedOwnCore (meta, localKeyHex, ownLocalHex) {
  if (!meta?.adoptedFromPair || meta.ns || localKeyHex === meta.key) return false
  return ownLocalHex === localKeyHex
}

// Whether a sibling holds the grant that ends at `grantedAt`, or anything after
// it. Not its contiguous length: retention clears the oldest blocks there too.
function holdsGrant (peer, grantedAt, length) {
  if (peer.remoteContiguousLength >= grantedAt) return true
  for (let i = grantedAt - 1; i < length; i++) if (peer.remoteBitfield?.get(i)) return true
  return false
}

// Where linked devices find each other, as hex. An encrypted base has an address
// of its own, a base from before encryption uses its key.
function personalAddress (base) {
  const address = base.encryptionKey ? hash([b4a.from('pearcal-personal-topic-v1:'), base.key]) : base.key
  return b4a.toString(address, 'hex')
}

module.exports = { personalAddress, personalNamespace, joinedNamespace, joinedMeta, reusedOwnCore, holdsGrant }
