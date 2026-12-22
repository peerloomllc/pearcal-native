// Which store namespace the personal base lives in (TODO #210,
// proposals/2026-12-21-joined-device-own-log.md).
//
// A device that created its own personal base and then joined another device's
// must not reuse its old local core: its Autobase boot pointer belongs to the
// old base, and the device never receives anything again. Such a device opens
// the joined base in a namespace of its own, stored as `ns` in
// personalMeta:bootstrap. Everyone else stays in 'personal'.

const DEFAULT_NS = 'personal'

function personalNamespace (meta) {
  return meta?.ns || DEFAULT_NS
}

function joinedNamespace (baseKeyHex) {
  return DEFAULT_NS + ':' + baseKeyHex
}

// The record to store when joining `baseKeyHex`. A device leaving another base
// gets a new namespace; pairing again to the same base keeps what it has.
function joinedMeta (prev, baseKeyHex, now = Date.now()) {
  const switching = !!prev?.key && prev.key !== baseKeyHex
  const ns = switching ? joinedNamespace(baseKeyHex) : prev?.ns
  const retiredWriter = switching ? null : prev?.retiredWriter
  return {
    switching,
    meta: { key: baseKeyHex, createdAt: now, adoptedFromPair: true, ...(ns ? { ns } : {}), ...(retiredWriter ? { retiredWriter } : {}), ...(!switching && prev?.grantedAt ? { grantedAt: prev.grantedAt } : {}) }
  }
}

// `firstNode` is block 0 of the local core, null when it is empty. A core that
// started its own base has no heads there; one that joined points at the base.
// The device that created the joined base also has no heads, and pairing again
// marks it adoptedFromPair, so its core is recognised by its key.
function reusedOwnCore (meta, localKeyHex, firstNode) {
  if (!meta?.adoptedFromPair || meta.ns || localKeyHex === meta.key) return false
  return Array.isArray(firstNode?.heads) && firstNode.heads.length === 0
}

module.exports = { personalNamespace, joinedNamespace, joinedMeta, reusedOwnCore }
