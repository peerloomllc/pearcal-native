'use strict'

// Moving devices that are already linked to an encrypted store (TODO #268,
// DECISIONS.md 2026-12-29): the parts that need no Autobase. The steps are in
// bare.js, "Moving linked devices to an encrypted store".
//
// The new store's key travels in an entry of the old store, sealed for each
// device separately. Sealing is a copy of ../peerloom-device-link/src/move.js.

const sodium = require('sodium-universal')
const b4a = require('b4a')
const calendarsLib = require('./calendars.js')
const webCalLib = require('./webCalendars.js')

// Off: no device moves, and none says that it could. Turning it on cannot be
// undone for devices that have moved.
const MOVE_LINKED_DEVICES = false

// A device whose list row carries this can follow a move.
const CAN_MOVE = 'moveStore1'

const HEX64 = /^[0-9a-f]{64}$/
const MAX_DEVICES = 64
const MAX_SEALED_CHARS = 2048
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)

function sealFor (sealKeyHex, payload) {
  const pk = b4a.alloc(sodium.crypto_box_PUBLICKEYBYTES)
  sodium.crypto_sign_ed25519_pk_to_curve25519(pk, b4a.from(sealKeyHex, 'hex'))
  const msg = b4a.from(JSON.stringify(payload))
  const out = b4a.alloc(msg.length + sodium.crypto_box_SEALBYTES)
  sodium.crypto_box_seal(out, msg, pk)
  return b4a.toString(out, 'base64')
}

// { key, enc, ns? }, or null when the entry is not for this device.
function openSealed (sealed, keyPair) {
  try {
    const c = b4a.from(sealed, 'base64')
    if (c.length <= sodium.crypto_box_SEALBYTES) return null
    const pk = b4a.alloc(sodium.crypto_box_PUBLICKEYBYTES)
    const sk = b4a.alloc(sodium.crypto_box_SECRETKEYBYTES)
    sodium.crypto_sign_ed25519_pk_to_curve25519(pk, keyPair.publicKey)
    sodium.crypto_sign_ed25519_sk_to_curve25519(sk, keyPair.secretKey)
    const out = b4a.alloc(c.length - sodium.crypto_box_SEALBYTES)
    if (!sodium.crypto_box_seal_open(out, c, pk, sk)) return null
    const payload = JSON.parse(b4a.toString(out))
    return HEX64.test(payload?.key ?? '') && HEX64.test(payload.enc ?? '') ? payload : null
  } catch { return null }
}

// The value of a `personalMove` entry: { to, sealed: { <writer>: <sealed key> },
// seen: { <writer>: <entries the copy includes> } }.
function isValidMove (v) {
  if (!isObject(v) || !HEX64.test(v.to ?? '') || !isObject(v.sealed) || !isObject(v.seen)) return false
  const sealed = Object.entries(v.sealed)
  const seen = Object.entries(v.seen)
  if (sealed.length > MAX_DEVICES || seen.length > MAX_DEVICES) return false
  return sealed.every(([k, s]) => HEX64.test(k) && typeof s === 'string' && s.length <= MAX_SEALED_CHARS) &&
    seen.every(([k, n]) => HEX64.test(k) && Number.isSafeInteger(n) && n >= 0)
}

const MOVE_PREFIX = 'personalMove:'

// Two devices can start a move while they cannot reach each other. Every device
// ends up with the same one, in whatever order it hears of them.
function pickMove (moves) {
  return moves.reduce((best, m) => (!best || m.to < best.to) ? m : best, null)
}

function canMove (row) {
  return Array.isArray(row?.caps) && row.caps.includes(CAN_MOVE) && HEX64.test(row.sealKey ?? '')
}

// What a personal entry does to the shared view. Used by apply() and, without
// its local half, for the old store after a move: the devices still on it only
// agree when this is one and the same. False: the entry was not taken.
async function applyToPersonalView (val, view) {
  const get = async () => (await view.get(val.key).catch(() => null))?.value ?? null
  if (val.op === 'del') {
    if (!val.key || !['event', 'reminders', 'note', 'groupMembership'].includes(val.type)) return false
    await view.del(val.key)
    return true
  }
  if (val.op !== 'put' || !val.key) return false
  switch (val.type) {
    case 'reminders':
    case 'note':
      break
    case 'event':
    case 'groupMembership':
      if (!val.value) return false
      break
    case 'personalCalendar':
      if (!val.value?.id || val.key !== calendarsLib.calendarKey(val.value.id)) return false
      if (calendarsLib.newerCalendar(await get(), val.value) !== val.value) return false
      break
    case 'subscription':
      if (!val.value?.id || val.key !== webCalLib.subscriptionKey(val.value.id)) return false
      if (webCalLib.newerSubscription(await get(), val.value) !== val.value) return false
      break
    case 'identityProfile':
      if (!val.value || (val.value.updatedAt ?? 0) < ((await get())?.updatedAt ?? 0)) return false
      break
    case 'personalMove': {
      if (!isValidMove(val.value) || val.key !== MOVE_PREFIX + val.value.to) return false
      // A later entry for the same store only adds devices the first left out.
      const first = await get()
      await view.put(val.key, first ? { ...first, sealed: { ...val.value.sealed, ...first.sealed } } : val.value)
      return true
    }
    default:
      return false
  }
  await view.put(val.key, val.value)
  return true
}

// Whether to send an entry of the old store again: not when the new store has
// something newer, or nothing left to delete.
const stamp = (v) => v?.updatedAt ?? v?.leftAt ?? v?.joinedAt ?? 0
function shouldCarry (op, row) {
  return op.op === 'del' ? !!row : !row || stamp(op.value) >= stamp(row)
}

module.exports = {
  MOVE_LINKED_DEVICES, CAN_MOVE, MOVE_PREFIX,
  sealFor, openSealed, isValidMove, pickMove, canMove, applyToPersonalView, shouldCarry,
}
