const test = require('node:test')
const assert = require('node:assert/strict')
const {
  personId, rowType, fitsCalendar, personOf, mayActAs, ownsMemberId, takeEvent, takeGroup, mayManage,
  changeOwner, rowDigest, sameRow, groupLooksDifferent, fullGroup,
} = require('../src/lib/whoWrote.js')

const idA = 'a'.repeat(64); const idB = 'b'.repeat(64); const idC = 'c'.repeat(64)
const A = personId(idA); const B = personId(idB); const C = personId(idC)
const OLD = 'd'.repeat(64) // a member id from before 1.0.22
const authors = (o) => new Map(Object.entries(o))
const member = (id, more) => ({ id, name: id.slice(0, 3), ...more })
const only = (...ids) => (id) => ids.includes(id)
const G = 'g1'
const group = (more) => ({ id: G, name: 'Family', color: '#111111', ownerId: A, updatedAt: 10, members: [member(A), member(B), member(C)], ...more })

test('fitsCalendar: a row belongs to its type, its key and its calendar', () => {
  const ev = { id: 'e', date: '2027-01-02' }
  assert.equal(fitsCalendar('event', 'events:2027-01-02:e', ev, G), true)
  assert.equal(fitsCalendar('event', 'events:2027-01-03:e', ev, G), false)
  assert.equal(fitsCalendar('event', 'profile', ev, G), false)
  assert.equal(fitsCalendar('event', 'events:2027-01-02:e', { ...ev, _prevDate: 'x:y' }, G), false)
  assert.equal(fitsCalendar('event', 'events:2027-01-02:e', { ...ev, _prevDate: '2027-01-01' }, G), true)
  assert.equal(fitsCalendar('group', 'groups:g1', group(), G), true)
  assert.equal(fitsCalendar('group', 'groups:g2', group(), G), false)
  assert.equal(fitsCalendar('groupMembers', 'groupMembers:g1', [], G), true)
  assert.equal(fitsCalendar('rsvp', 'rsvp:e:' + A, { eventId: 'e', memberId: A }, G), true)
  assert.equal(fitsCalendar('rsvp', 'rsvp:e:' + A, { eventId: 'e', memberId: B }, G), false)
  assert.equal(fitsCalendar('later', 'later:1', {}, G), true)
})

test('rowType: by the key', () => {
  assert.equal(rowType('events:x'), 'event')
  assert.equal(rowType('groupMembers:x'), 'groupMembers')
  assert.equal(rowType('profile'), null)
})

test('personOf: proven, unknown and someone else', () => {
  const g = group()
  assert.equal(personOf(A, 'w', { authors: authors({ w: { ids: [idA] } }), group: g }), 'yes')
  assert.equal(personOf(A, 'w', { authors: authors({ w: { ids: [idB] } }), group: g }), 'no')
  assert.equal(personOf(A, 'w', { authors: authors({}), group: g }), 'maybe')
  assert.equal(personOf(OLD, 'w', { authors: authors({ w: { ids: [idA], old: OLD } }), group: g }), 'yes')
})

test('personOf: linked devices of one person', () => {
  const both = authors({ phone: { ids: [idA] }, desktop: { ids: [idA] } })
  for (const w of ['phone', 'desktop']) assert.equal(personOf(A, w, { authors: both, group: group() }), 'yes')
})

test('personOf: someone with new recovery words who kept an old id', () => {
  const g = group({ members: [member(OLD, { identityPublicKey: idC }), member(A)] })
  assert.equal(personOf(OLD, 'w', { authors: authors({ w: { ids: [idC] } }), group: g }), 'maybe')
  assert.equal(personOf(OLD, 'w', { authors: authors({ w: { ids: [idA] } }), group: g }), 'no')
})

test('mayActAs: nobody is refused before the member has proved who they are', () => {
  const g = group()
  assert.equal(mayActAs(A, 'w', { authors: authors({}), group: g }), true)
  const proven = { mine: { ids: [idA], sure: true } }
  assert.equal(mayActAs(A, 'w', { authors: authors(proven), group: g }), false)
  assert.equal(mayActAs(A, 'mine', { authors: authors(proven), group: g }), true)
  assert.equal(mayActAs(A, 'w', { authors: authors({ ...proven, w: { early: true } }), group: g }), true)
  assert.equal(mayActAs(A, 'w', { authors: authors({ ...proven, w: { as: [A] } }), group: g }), true)
  assert.equal(mayActAs(A, 'w', { authors: authors({ ...proven, w: { early: true, ids: [idB] } }), group: g }), false)
  assert.equal(mayActAs(undefined, 'w', { authors: authors(proven), group: g }), true)
})

test('ownsMemberId: follows from the identity, older ids need a signature or nobody else', () => {
  const none = { authors: new Map() }
  assert.equal(ownsMemberId(A, idA, none), true)
  assert.equal(ownsMemberId(A, idB, none), false)
  assert.equal(ownsMemberId(null, idA, none), false)
  assert.equal(ownsMemberId(OLD, idA, none), true)
  assert.equal(ownsMemberId(OLD, idA, { ...none, oldProven: true }), true)
  assert.equal(ownsMemberId(OLD, idA, { ...none, listed: member(OLD, { identityPublicKey: idB }) }), false)
  assert.equal(ownsMemberId(OLD, idA, { authors: authors({ w: { sure: true, old: OLD } }) }), false)
})

test('takeEvent: events only their creator can change', () => {
  const locked = { id: 'e', title: 'a', creatorId: A, editPermission: 'creator' }
  const edit = { ...locked, title: 'b' }
  const by = (id, mayEdit = true) => ({ may: only(id), mayEdit: () => mayEdit })
  assert.equal(takeEvent(edit, locked, by(A)), edit)
  assert.equal(takeEvent(edit, locked, by(B)), null)
  assert.equal(takeEvent(edit, null, by(B)), null)
  assert.equal(takeEvent(edit, null, by(A)), edit)
})

test('takeEvent: open events can be changed by everyone, but keep their creator', () => {
  const open = { id: 'e', title: 'a', creatorId: A, editPermission: 'everyone' }
  const edit = { ...open, title: 'b' }
  const by = (id, mayEdit = true) => ({ may: only(id), mayEdit: () => mayEdit })
  assert.equal(takeEvent(edit, open, by(B)), edit)
  assert.equal(takeEvent(edit, open, by(B, false)), null)
  assert.deepEqual(takeEvent({ ...edit, creatorId: B, editPermission: 'creator' }, open, by(B)), edit)
})

test('takeGroup: the owner decides everything', () => {
  const next = group({ name: 'New', ownerId: B, members: [member(B)] })
  assert.equal(takeGroup(next, group(), only(A)), next)
  assert.equal(takeGroup(next, null, only(C)), next)
})

test('takeGroup: a member changes their own entry and brings new members', () => {
  const D = 'e'.repeat(32)
  const sent = group({ name: 'Old name', updatedAt: 20, members: [member(A, { name: 'x' }), member(B, { name: 'Bea' }), member(D)] })
  const out = takeGroup(sent, group(), only(B))
  assert.equal(out.name, 'Family')
  assert.equal(out.updatedAt, 20)
  assert.deepEqual(out.members.map(m => m.id), [A, B, C, D])
  assert.equal(out.members[0].name, A.slice(0, 3))
  assert.equal(out.members[1].name, 'Bea')
})

test('takeGroup: an admin removes members and changes the look, not the owner', () => {
  const before = group({ admins: [B] })
  const out = takeGroup({ ...before, name: 'New', ownerId: B, members: [member(A), member(B)], removedMembers: [member(C), member(A)] }, before, only(B))
  assert.equal(out.ownerId, A)
  assert.equal(out.name, 'New')
  assert.deepEqual(out.members.map(m => m.id), [A, B])
  assert.deepEqual(out.removedMembers.map(m => m.id), [C])
})

test('takeGroup: a member left out of a shorter record stays', () => {
  const out = takeGroup({ id: G, updatedAt: 20, members: [member(B, { name: 'Bea' })] }, group(), only(B))
  assert.deepEqual(out.members.map(m => m.id), [A, B, C])
})

test('takeGroup: one person listed twice becomes one', () => {
  const before = group({ members: [member(A), member(OLD, { identityPublicKey: idC }), member(C, { identityPublicKey: idC })] })
  const out = takeGroup({ ...before, members: [member(A), member(C, { identityPublicKey: idC })] }, before, only(B))
  assert.deepEqual(out.members.map(m => m.id), [A, C])
})

test('mayManage: owner and admins', () => {
  const g = group({ admins: [B] })
  assert.deepEqual([A, B, C].map(id => mayManage(g, only(id))), [true, true, false])
})

test('changeOwner: by the owner at once, by a member after a long absence', () => {
  const o = { ts: 1000, at: 1000, inactivityMs: 500, logMax: 2 }
  assert.equal(changeOwner(group(), { ...o, to: B, by: A }).group.ownerId, B)
  assert.equal(changeOwner(group(), { ...o, to: B, by: A }).byOwner, true)
  assert.equal(changeOwner(group(), { ...o, to: B, by: B }).group.ownerId, B)
  assert.match(changeOwner(group({ lastOwnerActivityTs: 900 }), { ...o, to: B, by: B }).error, /inactivity/)
  assert.match(changeOwner(group({ lastPromoteTs: 1000 }), { ...o, to: B, by: A }).error, /LWW/)
  assert.match(changeOwner(group(), { ...o, to: 'x', by: A }).error, /not a member/)
})

test('sameRow: the order of members and empty lists do not count', () => {
  const a = group({ removedMembers: [] }); const b = group({ members: [member(C), member(A), member(B)] })
  assert.equal(sameRow('groups:g1', a, b), true)
  assert.equal(sameRow('groups:g1', a, group({ ownerId: B })), false)
  assert.equal(sameRow('events:d:e', { a: 1 }, { a: 1 }), true)
  assert.equal(sameRow('events:d:e', null, { a: 1 }), false)
  assert.equal(rowDigest(null), '')
})

test('groupLooksDifferent: only for what everyone sees', () => {
  assert.equal(groupLooksDifferent(group(), group({ updatedAt: 99, lastOwnerActivityTs: 5 })), false)
  assert.equal(groupLooksDifferent(group(), group({ ownerId: B })), true)
  assert.equal(groupLooksDifferent(group({ color: undefined }), group()), false)
  assert.equal(groupLooksDifferent(group(), group({ color: '#222222' })), true)
})

test('fullGroup: every field is there', () => {
  assert.deepEqual(fullGroup(group()).admins, [])
  assert.equal(fullGroup(group({ admins: [B] })).admins[0], B)
})
