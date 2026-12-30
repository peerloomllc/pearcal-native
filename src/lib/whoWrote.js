'use strict'

// Which changes in a shared calendar this device uses (TODO #272, #273, #274).
//
// Every device stores the same entries, whatever version it runs. These rules
// only decide what a device copies into its own data. Never use them to decide
// what goes into the shared view: devices on different versions would then keep
// different calendars.
//
// What is known about a device that writes (an "author", kept per writer key):
//   ids    identities that signed this writer key
//   sure   it said so itself, in an entry of its own
//   old    a member id from before 1.0.22 that it proved
//   says   the member it introduced itself as in the member list
//   early  it was already writing before this device kept track
//   as     members it was accepted as before they proved who they are

const sodium = require('sodium-native')
const b4a = require('b4a')
const { canonicalize } = require('./sign.js')

const DERIVED_ID = /^[0-9a-f]{32}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const PREFIX = { event: 'events:', rsvp: 'rsvp:', avatar: 'avatars:', group: 'groups:', groupMembers: 'groupMembers:' }

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const idOf = (m) => m?.id ?? m
const isLocked = (event) => event?.editPermission === 'creator'

function hash16 (data) {
  const out = b4a.alloc(16)
  sodium.crypto_generichash(out, b4a.from(data))
  return b4a.toString(out, 'hex')
}

// The member id that belongs to an identity since 1.0.22.
const personId = (identityHex) => hash16(b4a.from(identityHex, 'hex'))

const rowType = (key) => Object.keys(PREFIX).find(type => key.startsWith(PREFIX[type])) ?? null

// Is this row about this calendar and filed under its own key? Rows this device
// does not copy are always fine.
function fitsCalendar (type, key, value, groupId) {
  if (!PREFIX[type] && !rowType(key)) return true
  if (type !== rowType(key)) return false
  if (type === 'groupMembers') return key === PREFIX.groupMembers + groupId
  if (!isObject(value)) return false
  if (type === 'event') {
    return key === 'events:' + value.date + ':' + value.id && (!value._prevDate || DATE.test(value._prevDate))
  }
  if (type === 'rsvp') return key === 'rsvp:' + value.eventId + ':' + value.memberId
  if (type === 'avatar') return typeof value.data === 'string' && key === 'avatars:' + hash16(value.data)
  return key === 'groups:' + groupId && (value.id ?? groupId) === groupId
}

// Does this device belong to this member? 'yes' is proven, 'no' means it is
// known to be someone else's.
function personOf (memberId, writerKey, { authors, group }) {
  const author = authors.get(writerKey) ?? {}
  const ids = author.ids ?? []
  if (author.old === memberId || ids.some(id => personId(id) === memberId)) return 'yes'
  if (author.says === memberId) return 'maybe'
  const people = [...(group?.members ?? []), ...(group?.removedMembers ?? [])].filter(isObject)
  const entry = people.find(m => m.id === memberId)
  if (entry?.writerKey === writerKey) return 'maybe'
  const saysIdentity = people.find(m => m.id === author.says)?.identityPublicKey
  const known = saysIdentity ? [...ids, saysIdentity] : ids
  if (entry?.identityPublicKey && known.includes(entry.identityPublicKey)) return 'maybe'
  // An id from before 1.0.22 says nothing about its owner's key.
  if (!DERIVED_ID.test(memberId)) return entry?.identityPublicKey && known.length ? 'no' : 'maybe'
  if (known.some(id => personId(id) === memberId)) return 'maybe'
  if (DERIVED_ID.test(author.says ?? '')) return 'no'
  // Known to be a member of its own. Without that it can be someone who got new
  // recovery words and kept their old id.
  return people.some(m => known.includes(m.identityPublicKey) || known.some(id => personId(id) === m.id)) ? 'no' : 'maybe'
}

// Did one of this member's devices prove who it is?
function hasProof (memberId, authors) {
  return [...authors.values()].some(a => a.sure && (a.old === memberId || (a.ids ?? []).some(id => personId(id) === memberId)))
}

// May this device change what belongs to this member? Refuses only a device of
// someone else, or one nobody knows once the member has proved who they are.
function mayActAs (memberId, writerKey, { authors, group }) {
  if (typeof memberId !== 'string' || !memberId) return true
  const is = personOf(memberId, writerKey, { authors, group })
  if (is !== 'maybe') return is === 'yes'
  const author = authors.get(writerKey)
  return !!author?.early || !!author?.as?.includes(memberId) || !hasProof(memberId, authors)
}

// Does a member id belong to the person who introduces themselves with it? Since
// 1.0.22 it follows from their identity. An older one needs their signature, or
// nobody else may be known under it.
function ownsMemberId (memberId, identity, { oldProven, listed, authors }) {
  if (!memberId) return false
  if (oldProven || personId(identity) === memberId) return true
  if (DERIVED_ID.test(memberId) || hasProof(memberId, authors)) return false
  return !listed?.identityPublicKey || listed.identityPublicKey === identity
}

// The take functions return what to use of a change, or null for nothing.
// `may(memberId)` is mayActAs for the device that wrote it.

// `before`: the event as it is here. `mayEdit()`: may this person change open
// events where this one is?
function takeEvent (incoming, before, { may, mayEdit }) {
  if (!before) return !isLocked(incoming) || may(incoming.creatorId) ? incoming : null
  if (may(before.creatorId)) return incoming
  if (isLocked(before) || !mayEdit()) return null
  if (incoming.creatorId === before.creatorId && !isLocked(incoming)) return incoming
  return { ...incoming, creatorId: before.creatorId, editPermission: before.editPermission }
}

function takeMember (prev, incoming, may) {
  if (!incoming) return prev
  if (prev.name === 'Inviter' || may(prev.id)) return incoming
  const identity = incoming.identityPublicKey
  if (identity && !prev.identityPublicKey && personId(identity) === prev.id) return { ...prev, identityPublicKey: identity }
  return prev
}

// The owner decides everything. Admins decide who is a member and how the
// calendar looks. Everyone else adds members and changes their own entry: their
// device sends the whole record, which can be older than the one here.
function takeGroup (incoming, before, may) {
  if (!before || may(before.ownerId)) return incoming
  const list = (incoming.members ?? []).filter(m => m?.id)
  const sent = new Map(list.map(m => [m.id, m]))
  const full = sent.has(before.ownerId)
  const admin = full && (before.admins ?? []).some(may)
  const removed = admin
    ? (incoming.removedMembers ?? []).filter(m => idOf(m) !== before.ownerId)
    : before.removedMembers ?? []
  const removedIds = new Set(removed.map(idOf))
  // One person listed twice, joined under the id that belongs to their identity.
  const joined = (m) => full && !sent.has(m.id) && !!m.identityPublicKey &&
    list.some(n => n.identityPublicKey === m.identityPublicKey && personId(n.identityPublicKey) === n.id)
  const members = before.members ?? []
  const have = new Set(members.map(m => m.id))
  return {
    ...before,
    ...(admin && {
      name: incoming.name || before.name,
      color: incoming.color || before.color,
      emoji: incoming.emoji || before.emoji,
      icon: incoming.icon ?? before.icon,
      pendingInvites: incoming.pendingInvites ?? before.pendingInvites,
      admins: before.admins.filter(id => !removedIds.has(id)),
    }),
    removedMembers: removed,
    members: [
      ...members.filter(m => !removedIds.has(m.id) && !joined(m)).map(m => takeMember(m, sent.get(m.id), may)),
      ...list.filter(m => !have.has(m.id) && !removedIds.has(m.id)),
    ],
    updatedAt: incoming.updatedAt,
  }
}

const mayManage = (group, may) => !group || may(group.ownerId) || (group.admins ?? []).some(may)

// The calendar after a change of owner, or why it does not count. `at` is when
// the change was made, for how long the owner has been away.
function changeOwner (group, { to, by, ts, at, inactivityMs, logMax }) {
  const isMember = (id) => (group.members ?? []).some(m => m.id === id)
  if (!isMember(by) || !isMember(to)) return { error: 'promoter or target not a member' }
  if (ts <= (group.lastPromoteTs ?? 0)) return { error: 'LWW loses vs lastPromoteTs' }
  const byOwner = by === group.ownerId
  // Fallback to group.updatedAt for legacy groups that predate this field.
  const lastActivity = group.lastOwnerActivityTs ?? group.updatedAt ?? 0
  if (!byOwner && !((at - lastActivity) > inactivityMs)) return { error: 'non-owner claim without sufficient inactivity' }
  return {
    byOwner,
    group: {
      ...group,
      ownerId: to,
      lastOwnerActivityTs: ts,
      lastPromoteTs: ts,
      promotionLog: [...(group.promotionLog ?? []), { from: group.ownerId, to, by, ts }].slice(-logMax),
      updatedAt: ts,
    },
  }
}

// ── Rows this device uses instead of the stored ones ─────────────────────────

const rowDigest = (value) => value ? hash16(JSON.stringify(value)) : ''

const LOOK = ['name', 'color', 'emoji', 'icon']
const filled = (list) => (list?.length ? list : null)
const sorted = (list, pick = m => m) => filled((list ?? []).filter(Boolean).map(m => canonicalize(pick(m))).sort())
const plain = (group, fields) => fields.map(f => group[f] || null)

function groupFacts (group) {
  const g = JSON.parse(JSON.stringify(group))
  return canonicalize([
    plain(g, ['id', 'groupKey', 'ownerId', 'deleted', 'lastPromoteTs', 'lastOwnerActivityTs', ...LOOK]),
    filled(g.admins), filled(g.pendingInvites), filled(g.promotionLog),
    sorted(g.removedMembers, idOf), sorted(g.members),
  ])
}

function sameRow (key, a, b) {
  if (a === b) return true
  if (!a || !b) return !a && !b
  return rowType(key) === 'group' ? groupFacts(a) === groupFacts(b) : rowDigest(a) === rowDigest(b)
}

// Does what everyone sees differ from what this device uses? Bookkeeping alone is
// not worth a new entry, and an empty name or color cannot replace a set one.
function groupLooksDifferent (use, stored) {
  const look = LOOK.filter(f => use[f] || f === 'icon')
  const seen = (g) => canonicalize([
    plain(g, ['ownerId', 'deleted', ...look]), sorted(g.admins), sorted(g.removedMembers, idOf),
    sorted(g.members, m => [m.id, m.name ?? null, m.avatarHash ?? m.avatar ?? null]),
  ])
  return seen(use) !== seen(stored)
}

// The owner's version of the calendar as an entry that replaces every field.
function fullGroup (group) {
  return {
    ...group,
    icon: group.icon ?? '',
    admins: group.admins ?? [],
    pendingInvites: group.pendingInvites ?? [],
    promotionLog: group.promotionLog ?? [],
    lastPromoteTs: group.lastPromoteTs ?? 0,
  }
}

module.exports = {
  personId, rowType, isLocked, fitsCalendar, personOf, hasProof, mayActAs, ownsMemberId,
  takeEvent, takeGroup, mayManage, changeOwner,
  rowDigest, sameRow, groupLooksDifferent, fullGroup,
}
