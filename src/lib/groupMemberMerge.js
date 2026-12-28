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

module.exports = { memberMergeRecord, withViewMembers, withViewLook, outgoingLook, needsSelfRepair }
