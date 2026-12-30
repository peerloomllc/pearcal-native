// Group writes that must not drop members (TODO #207, proposal
// 2026-12-21-group-member-loss).
//
// apply() replaces a group's member list with the incoming one whenever the
// incoming list contains the owner, and merges (add only) otherwise. A device
// re-sending its own possibly old copy of a group must therefore leave the
// owner out, or a member who joined after that copy was made is removed for
// everyone. These helpers build those writes. Kept pure so the rule is tested
// without a database.

// A group record that only adds or updates `members`. The owner is never in
// it, so every version's apply() merges it. Same shape as a joiner's
// broadcastSelf. null when there is nothing to send.
function memberMergeRecord (group, members, now = Date.now()) {
  if (!group?.id) return null
  const list = (members ?? []).filter(m => m && m.id && m.id !== group.ownerId)
  if (list.length === 0) return null
  return { id: group.id, groupKey: group.groupKey, ownerId: group.ownerId, members: list, updatedAt: now }
}

// Before a full-list write from the UI: add back any member the group's view
// has that the outgoing record lacks and does not list as removed. Covers a
// device whose local copy is behind its own view. Returns the outgoing record
// unchanged when nothing is missing.
function withViewMembers (outgoing, viewMembers) {
  if (!outgoing) return outgoing
  const have = new Set((outgoing.members ?? []).map(m => m.id))
  const removed = new Set((outgoing.removedMembers ?? []).map(m => m.id ?? m))
  const missing = (viewMembers ?? []).filter(m => m && m.id && !have.has(m.id) && !removed.has(m.id))
  if (missing.length === 0) return outgoing
  return { ...outgoing, members: [...(outgoing.members ?? []), ...missing] }
}

// The group with the name, colour, emoji and icon the view has (TODO #227).
function withViewLook (group, viewGroup) {
  if (!group || !viewGroup) return group
  return {
    ...group,
    name: viewGroup.name || group.name,
    color: viewGroup.color || group.color,
    emoji: viewGroup.emoji || group.emoji,
    icon: viewGroup.icon ?? group.icon,
  }
}

// Before a full-list write: a member who may not edit the group sends the
// view's look, so a wrong local copy does not reach everyone.
function outgoingLook (outgoing, viewGroup, selfId) {
  if (!viewGroup || viewGroup.ownerId === selfId || (viewGroup.admins ?? []).includes(selfId)) return outgoing
  return withViewLook(outgoing, viewGroup)
}

// A writable non-owner member who is neither in the view's members nor in its
// removedMembers was dropped by mistake and should announce itself again.
function needsSelfRepair (viewGroup, selfId) {
  if (!viewGroup || !selfId) return false
  if (viewGroup.ownerId === selfId) return false
  if ((viewGroup.members ?? []).some(m => m.id === selfId)) return false
  if ((viewGroup.removedMembers ?? []).some(m => (m.id ?? m) === selfId)) return false
  return true
}

// The stored row after a put, or null when a newer one stays. Every version
// computes this the same way, so it must not look at anything but these two.
function putRow (existing, { type, value }) {
  if (existing?.updatedAt && value.updatedAt && value.updatedAt < existing.updatedAt) return null
  return type === 'group' && existing ? mergeGroupPut(existing, value) : value
}

// Preserve metadata AND merge members from the existing record, so that
// broadcastSelf (which only carries the joiner's member data) can't wipe group
// metadata or other members via LWW.
function mergeGroupPut (existing, incoming) {
  const existMembers = existing.members ?? []
  const incMembers = incoming.members ?? []
  const existRemoved = existing.removedMembers ?? []
  const incRemoved = incoming.removedMembers ?? []
  // Determine if incoming record is authoritative (sent by owner with full member list)
  // vs a broadcastSelf (joiner sending only their own member record).
  // Owner records include the owner in members[]; broadcastSelf does not.
  const ownerId = incoming.ownerId || existing.ownerId
  const isAuthoritative = ownerId && incMembers.some(m => m.id === ownerId)
  let merged, mergedRemoved
  if (isAuthoritative) {
    // Owner speaks with full authority: trust incoming members AND
    // removedMembers lists. Approving a rejoin needs the previously-
    // removed entry actually gone, which a union against the old view
    // would silently undo.
    const incRemovedIds = new Set(incRemoved.map(m => m.id ?? m))
    merged = incMembers.filter(m => !incRemovedIds.has(m.id))
    const activeIds = new Set(merged.map(m => m.id))
    mergedRemoved = incRemoved.filter(m => !activeIds.has(m.id ?? m))
  } else {
    // broadcastSelf: union members so partial records don't wipe others,
    // and keep existing removedMembers entries so a stale broadcastSelf
    // from a kicked member can't resurrect themselves.
    const removedMap = new Map()
    for (const m of existRemoved) removedMap.set(m.id ?? m, m)
    for (const m of incRemoved) removedMap.set(m.id ?? m, m)
    const removedIds = new Set(removedMap.keys())
    const incIds = new Set(incMembers.map(m => m.id))
    merged = [...incMembers, ...existMembers.filter(m => !incIds.has(m.id))]
      .filter(m => !removedIds.has(m.id))
    const activeIds = new Set(merged.map(m => m.id))
    mergedRemoved = [...removedMap.values()].filter(m => !activeIds.has(m.id ?? m))
  }
  return {
    ...incoming,
    // Non-authoritative (broadcastSelf) writes carry the joiner's
    // local-cached ownerId, which may be the invite link's
    // `inviter` field - a publicKey, not a profile id. Preserve
    // the existing ownerId and governance fields so a joiner's
    // broadcast can't wipe admins, pendingInvites or promotion history.
    ownerId: isAuthoritative
      ? (incoming.ownerId || existing.ownerId)
      : (existing.ownerId || incoming.ownerId),
    admins: isAuthoritative
      ? (incoming.admins ?? existing.admins)
      : existing.admins,
    pendingInvites: isAuthoritative
      ? (incoming.pendingInvites ?? existing.pendingInvites)
      : existing.pendingInvites,
    lastOwnerActivityTs: isAuthoritative
      ? (incoming.lastOwnerActivityTs ?? existing.lastOwnerActivityTs)
      : existing.lastOwnerActivityTs,
    lastPromoteTs: isAuthoritative
      ? (incoming.lastPromoteTs ?? existing.lastPromoteTs)
      : existing.lastPromoteTs,
    promotionLog: isAuthoritative
      ? (incoming.promotionLog ?? existing.promotionLog)
      : existing.promotionLog,
    color: incoming.color || existing.color,
    name:  incoming.name  || existing.name,
    emoji: incoming.emoji || existing.emoji,
    icon:  incoming.icon  ?? existing.icon,
    members: merged,
    removedMembers: mergedRemoved,
  }
}

module.exports = { putRow, memberMergeRecord, withViewMembers, withViewLook, outgoingLook, needsSelfRepair }
