// Event + member color helpers. Pure functions — derive a render-time
// color list from event/group state so neither renderer (mobile or
// desktop) bakes group color into the underlying record.

export const MAX_COLOR_SEGMENTS = 3

// For events saved without a color; the one phones give a new event.
export const DEFAULT_EVENT_COLOR = '#6C9BF5'

// What a screen reader calls the colors people can pick for groups and calendars.
export const COLOR_NAMES = {
  '#6C9BF5': 'Blue', '#5DBF8A': 'Green', '#E5864A': 'Orange', '#D45F7A': 'Pink',
  '#A97FD4': 'Purple', '#4BBDCC': 'Teal', '#F5C842': 'Yellow', '#E07B54': 'Rust',
}

export function eventColors (ev) {
  const cs = Array.isArray(ev?.colors) && ev.colors.length ? ev.colors : [ev?.color || DEFAULT_EVENT_COLOR]
  return cs.slice(0, MAX_COLOR_SEGMENTS)
}

const luminance = color => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color ?? '') ? color.slice(1) : DEFAULT_EVENT_COLOR.slice(1)
  const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex
  const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast (a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

// Black or white letters for a color that people pick themselves, whichever
// reads better. On one color that is always at least 4.5 to 1.
const weakest = (ink, colors) => Math.min(...colors.map(c => contrast(ink, c)))
export function inkOn (...colors) {
  return weakest('#000000', colors) >= weakest('#FFFFFF', colors) ? '#000000' : '#FFFFFF'
}

// A bar with a name on it. Some holidays have the colors of a flag, and no
// letters read well on all of them: those get the colors as a stripe.
export function nameBarStyle (colors, background, text) {
  const ink = inkOn(...colors)
  if (weakest(ink, colors) >= 4.5) return { background: dotBackground(colors), color: ink }
  return { backgroundColor: background, color: text, ...leftStripeStyle(colors, 4) }
}

// Per-member color palette. Two resolvers:
//   memberColorFor(id)          — hash fallback, stable across devices but may
//                                 collide (used for shadow events where we
//                                 don't have a canonical member list to index).
//   memberColorIndexed(g, id)   — sorted-index within a group's member list.
//                                 Guaranteed-distinct up to palette length, so
//                                 the common 2-member group never collides.
export const MEMBER_PALETTE = [
  '#6C9BF5', '#7FB77E', '#E8A87C', '#C38D9E',
  '#85CDCA', '#E27D60', '#B388EB', '#F0C987',
  '#8DD7BF', '#F2A365', '#F7B2AD', '#90AFC5',
]

export function memberColorFor (memberId) {
  if (!memberId) return MEMBER_PALETTE[0]
  let h = 0
  for (let i = 0; i < memberId.length; i++) h = ((h << 5) - h + memberId.charCodeAt(i)) | 0
  return MEMBER_PALETTE[Math.abs(h) % MEMBER_PALETTE.length]
}

export function memberColorIndexed (group, memberId) {
  if (!group || !Array.isArray(group.members) || !memberId) return memberColorFor(memberId)
  const ids = group.members.map(m => m?.id).filter(Boolean).sort()
  const idx = ids.indexOf(memberId)
  if (idx < 0) return memberColorFor(memberId)
  return MEMBER_PALETTE[idx % MEMBER_PALETTE.length]
}

export function derivedEventColors (ev, groups) {
  const cid = ev?.creatorId
  const authored = cid && cid !== 'system' && cid !== 'unknown'
  // Shadow events: author-color regardless of group count (collapses #56).
  if (ev?.isShadow && authored) return [memberColorFor(cid)]
  // Single-group case: distinct per-member color instead of the group color.
  // Phones pass every group, so check that the event is in it.
  if (Array.isArray(groups) && groups.length === 1 && authored && ev.groups?.includes(groups[0].id)) {
    return [memberColorIndexed(groups[0], cid)]
  }
  return eventColors(ev)
}

// Segmented vertical stripe as a CSS linear-gradient — used in place of a
// solid borderLeft so 2–3 group colors are visible side-by-side.
export function stripeBackground (colors) {
  if (!colors || colors.length === 0) return null
  if (colors.length === 1) return colors[0]
  const n = colors.length
  const stops = colors.flatMap((c, i) => [`${c} ${(i / n) * 100}%`, `${c} ${((i + 1) / n) * 100}%`]).join(', ')
  return `linear-gradient(to bottom, ${stops})`
}

// Style fragment that paints a left-edge stripe via backgroundImage, so we
// can layer it on top of an existing backgroundColor (e.g. translucent tint).
// Replaces `borderLeft: Npx solid X` while preserving card layout.
export function leftStripeStyle (colors, widthPx = 4) {
  const bg = stripeBackground(colors)
  if (!bg) return {}
  return {
    backgroundImage: bg.startsWith('linear-gradient') ? bg : `linear-gradient(${bg}, ${bg})`,
    backgroundSize: `${widthPx}px 100%`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'left top',
  }
}

// Dot background for day-grid indicators — single color when one group,
// diagonal split for 2–3 groups so the multi-group case is legible at 6–8px.
export function dotBackground (colors) {
  const cs = colors && colors.length ? colors.slice(0, MAX_COLOR_SEGMENTS) : null
  if (!cs) return null
  if (cs.length === 1) return cs[0]
  const n = cs.length
  const stops = cs.flatMap((c, i) => [`${c} ${(i / n) * 100}%`, `${c} ${((i + 1) / n) * 100}%`]).join(', ')
  return `linear-gradient(135deg, ${stops})`
}
