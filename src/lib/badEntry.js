'use strict'

// apply() skips an entry it cannot read. This looks only at the entry itself, so
// every device skips the same ones and they keep agreeing on the content. Errors
// from storage must still reach Autobase: do not replace this with a try/catch.

const HEX64 = /^[0-9a-f]{64}$/i

const isWriterKey = (k) => typeof k === 'string' && HEX64.test(k)
const isKey = (k) => typeof k === 'string' && k.length > 0
const isObject = (v) => typeof v === 'object' && v !== null
const isListOrNothing = (v) => v === null || v === undefined || Array.isArray(v)

// Why the entry cannot be used, or null when it can. `nullValue`: this kind of
// entry may carry null as its value.
function badEntry (op, { nullValue = false } = {}) {
  if (op.addWriter) return isWriterKey(op.addWriter) ? null : 'writer key'
  if (op.op === 'del') return isKey(op.key) ? null : 'key'
  if (op.op !== 'put') return null
  if (!isKey(op.key)) return 'key'
  if (op.value === undefined || (op.value === null && !nullValue)) return 'value'
  if (op.type === 'group') {
    if (!isObject(op.value)) return 'value'
    for (const f of ['members', 'removedMembers', 'pendingInvites']) {
      const list = op.value[f]
      if (!isListOrNothing(list) || list?.some(m => m === null || m === undefined)) return f
    }
  }
  if (op.type === 'event') {
    if (!isObject(op.value)) return 'value'
    for (const f of ['invitees', 'groups']) if (!isListOrNothing(op.value[f])) return f
  }
  return null
}

module.exports = { badEntry, isWriterKey }
