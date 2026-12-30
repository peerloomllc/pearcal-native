// TODO #216 - which rows to fix locally after Autobase fast-forwards a calendar.
//
// A device 16 or more entries behind is moved straight to the finished view.
// apply() never runs for the entries in between, so nothing copies their events
// to the local database the UI reads. bare.js goes over the view afterwards and
// asks these two questions. Pure so they can be unit tested.

'use strict'

const { eventIdFromKey } = require('./eventTombstone.js')
const { CALENDAR_KEY_PREFIX } = require('./calendars.js')
const { SUBSCRIPTION_KEY_PREFIX } = require('./webCalendars.js')

// This device's copy is dated more than a day ahead, so its date does not say
// that it is the newer one.
const datedAhead = (local, incoming, now = Date.now()) =>
  (local?.updatedAt ?? 0) > now + 24 * 60 * 60 * 1000 && local.updatedAt !== incoming.updatedAt

// Copy an event from the view, unless this device already has it as new or newer.
function shouldCopyEvent (local, incoming, groupId) {
  if (!local) return true
  if (!(local.groups ?? []).includes(groupId)) return true
  return (local.updatedAt ?? 0) < (incoming.updatedAt ?? 0) || datedAhead(local, incoming)
}

// An event listed locally for this calendar but absent from its view was deleted
// while this device was away. Someone else's can only have come from the view.
// This device's own might still be waiting to be sent, so it stays.
function wasDeletedWhileAway (local, groupId, profileId) {
  if (!(local?.groups ?? []).includes(groupId)) return false
  if (!profileId || !local.creatorId) return false
  return local.creatorId !== profileId && local.updatedById !== profileId
}

// ── Linked devices, the personal base (TODO #220) ────────────────────────────

const PERSONAL_ROWS = [
  ['events:', 'event'],
  ['reminders:', 'reminders'],
  ['privateNotes:', 'note'],
  ['personalGroups:', 'groupMembership'],
  [CALENDAR_KEY_PREFIX, 'personalCalendar'],
  [SUBSCRIPTION_KEY_PREFIX, 'subscription'],
]

function personalRowType (key) {
  if (key === 'identityProfile') return 'identityProfile'
  return PERSONAL_ROWS.find(([prefix]) => key.startsWith(prefix))?.[1] ?? null
}

// Where consolidation records the version of a row the personal base already has.
function publishedKey (type, key) {
  if (type === 'event') return 'consolidated:' + eventIdFromKey(key)
  const id = key.slice(key.indexOf(':') + 1)
  return (type === 'reminders' ? 'cons:rem:' : 'cons:note:') + id
}

// Is this device's row the version the personal base had, with no newer edit?
function isPublished (type, local, marker) {
  if (!marker) return false
  if (type === 'reminders') return marker.token === JSON.stringify(local)
  return (marker.updatedAt ?? -1) >= (local.updatedAt ?? 0)
}

function shouldCopyPersonal (type, local, incoming, marker) {
  // A marker without its note: deleted here, and the base does not know yet.
  if (!local) return !(type === 'note' && marker)
  if (type === 'event' || type === 'note') return (local.updatedAt ?? 0) < (incoming.updatedAt ?? 0)
  // Reminders carry no time: keep only an edit still waiting to be sent.
  if (type === 'reminders') return !marker || isPublished(type, local, marker)
  return true // calendars and subscriptions: apply() keeps the newer one
}

// The base had this row and its view no longer does: another device deleted it.
function wasDeletedOnSibling (type, local, marker) {
  if (type === 'event' && (local?.isShadow || local?.groups?.length)) return false
  return isPublished(type, local, marker)
}

module.exports = { shouldCopyEvent, datedAhead, wasDeletedWhileAway, personalRowType, publishedKey, shouldCopyPersonal, wasDeletedOnSibling }
