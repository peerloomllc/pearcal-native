// GitHub #412 - a default group for new events. Family members sometimes
// forgot to pick the group, so the event stayed personal and nobody else saw
// it. Settings stores profile.defaultGroupId on this device only (the profile
// syncs just name and avatar). A new event starts in that group, unless the
// group has since been left or deleted, in which case it starts personal.
export function defaultGroupsFor (profile, groups) {
  const id = profile?.defaultGroupId
  if (!id) return []
  return (groups ?? []).some(g => g.id === id) ? [id] : []
}
