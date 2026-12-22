// TODO #216 - which rows to fix locally after Autobase fast-forwards a calendar.
//
// A device 16 or more entries behind is moved straight to the finished view.
// apply() never runs for the entries in between, so nothing copies their events
// to the local database the UI reads. bare.js goes over the view afterwards and
// asks these two questions. Pure so they can be unit tested.

'use strict'

// Copy an event from the view, unless this device already has it as new or newer.
function shouldCopyEvent (local, incoming, groupId) {
  if (!local) return true
  if (!(local.groups ?? []).includes(groupId)) return true
  return (local.updatedAt ?? 0) < (incoming.updatedAt ?? 0)
}

// An event listed locally for this calendar but absent from its view was deleted
// while this device was away. Someone else's can only have come from the view.
// This device's own might still be waiting to be sent, so it stays.
function wasDeletedWhileAway (local, groupId, profileId) {
  if (!(local?.groups ?? []).includes(groupId)) return false
  if (!profileId || !local.creatorId) return false
  return local.creatorId !== profileId && local.updatedById !== profileId
}

module.exports = { shouldCopyEvent, wasDeletedWhileAway }
