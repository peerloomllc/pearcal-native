// Consolidation decisions for the personal Autobase (TODO #11, TODO #191).
//
// Primary devices consolidate sibling-authored records into their own writer
// core for backup durability even when the record already lives in the shared
// view. Secondary devices only publish local records that are missing from or
// newer than the shared view (for example writes saved right after pairing
// before personalBase.writable turned true), then mark mirrored records so
// subsequent sweeps skip them without duplicating the primary's history.

function sameEventExceptUpdatedAt (a, b) {
  if (a === b) return true
  if (!a || !b) return false
  const { updatedAt: _a, ...ac } = a
  const { updatedAt: _b, ...bc } = b
  return JSON.stringify(ac) === JSON.stringify(bc)
}

function decideEventConsolidation ({ isPrimary, marker, local, view }) {
  if (!local?.id || !local?.date) return 'skip'
  if (local.isShadow) return 'skip'
  if (local.groups && local.groups.length) return 'skip'
  if ((marker?.updatedAt ?? -1) >= (local.updatedAt ?? 0)) return 'skip'
  if (isPrimary) return 'publish'
  if (view && ((view.updatedAt ?? 0) >= (local.updatedAt ?? 0) || sameEventExceptUpdatedAt(view, local))) {
    return 'markOnly'
  }
  return 'publish'
}

function decideTombstoneConsolidation ({ isPrimary, marker, local, view }) {
  if (!local?.date) return 'skip'
  if (marker) return 'skip'
  if (isPrimary) return 'publish'
  return view ? 'publish' : 'markOnly'
}

function decideReminderConsolidation ({ isPrimary, marker, token, view }) {
  if (marker?.token === token) return 'skip'
  if (isPrimary) return 'publish'
  if (view !== undefined && view !== null && JSON.stringify(view) === token) return 'markOnly'
  return 'publish'
}

function decideNoteConsolidation ({ isPrimary, marker, local, view }) {
  if ((marker?.updatedAt ?? -1) >= (local?.updatedAt ?? 0)) return 'skip'
  if (isPrimary) return 'publish'
  if (view && ((view.updatedAt ?? 0) >= (local?.updatedAt ?? 0) || view.text === local?.text)) {
    return 'markOnly'
  }
  return 'publish'
}

function decideNoteDeletionConsolidation ({ isPrimary, view }) {
  if (isPrimary) return 'publish'
  return view ? 'publish' : 'clearMarker'
}

function decideLwwRowConsolidation ({ isPrimary, marker, local, view, pickNewer }) {
  if (!local?.id) return 'skip'
  if ((marker?.updatedAt ?? -1) >= (local.updatedAt ?? 0)) return 'skip'
  if (isPrimary) return 'publish'
  if (view && pickNewer(view, local) !== local) return 'markOnly'
  return 'publish'
}

module.exports = {
  decideEventConsolidation,
  decideTombstoneConsolidation,
  decideReminderConsolidation,
  decideNoteConsolidation,
  decideNoteDeletionConsolidation,
  decideLwwRowConsolidation,
}
