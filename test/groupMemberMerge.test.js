// #207: a device re-sending an old copy of a group removed a member for everyone.
const test = require('node:test')
const assert = require('node:assert/strict')
const { memberMergeRecord, withViewMembers, outgoingLook, needsSelfRepair } = require('../src/lib/groupMemberMerge.js')

const OWNER = { id: 'owner', name: 'Tim' }
const PHONE = { id: 'phone', name: 'Sam', writerKey: 'w-phone' }
const NEW = { id: 'new', name: 'Ada', writerKey: 'w-new' }

// apply()'s test, src/bare.js: a put listing the owner replaces the member list.
const replacesList = rec => !!rec.ownerId && rec.members.some(m => m.id === rec.ownerId)

test('a merge record never lists the owner, so apply() only adds', () => {
  const stale = { id: 'g', groupKey: 'k', ownerId: 'owner', name: 'Family', members: [OWNER, PHONE] }
  const rec = memberMergeRecord(stale, stale.members, 5)
  assert.deepEqual(rec, { id: 'g', groupKey: 'k', ownerId: 'owner', members: [PHONE], updatedAt: 5 })
  assert.equal(replacesList(rec), false)
})

test('a merge with only the owner in it is not sent', () => {
  assert.equal(memberMergeRecord({ id: 'g', ownerId: 'owner' }, [OWNER]), null)
  assert.equal(memberMergeRecord({ id: 'g', ownerId: 'owner' }, []), null)
  assert.equal(memberMergeRecord(null, [PHONE]), null)
})

test('a UI edit from a copy behind the view keeps the view members', () => {
  const outgoing = { id: 'g', ownerId: 'owner', name: 'Renamed', members: [OWNER], removedMembers: [] }
  const out = withViewMembers(outgoing, [OWNER, PHONE])
  assert.deepEqual(out.members.map(m => m.id), ['owner', 'phone'])
  assert.equal(out.name, 'Renamed')
})

test('a deliberate removal still removes', () => {
  const outgoing = { id: 'g', ownerId: 'owner', members: [OWNER], removedMembers: [PHONE] }
  assert.deepEqual(withViewMembers(outgoing, [OWNER, PHONE]).members.map(m => m.id), ['owner'])
  const legacy = { id: 'g', ownerId: 'owner', members: [OWNER], removedMembers: ['phone'] }
  assert.deepEqual(withViewMembers(legacy, [OWNER, PHONE]).members.map(m => m.id), ['owner'])
})

test('nothing missing leaves the record as it was', () => {
  const outgoing = { id: 'g', ownerId: 'owner', members: [OWNER, PHONE, NEW] }
  assert.equal(withViewMembers(outgoing, [OWNER, PHONE]), outgoing)
  assert.equal(withViewMembers(outgoing, undefined), outgoing)
})

test('self-repair: only a dropped member announces again', () => {
  const view = { ownerId: 'owner', members: [OWNER], removedMembers: [{ id: 'kicked' }] }
  assert.equal(needsSelfRepair(view, 'phone'), true)
  assert.equal(needsSelfRepair(view, 'owner'), false)
  assert.equal(needsSelfRepair(view, 'kicked'), false)
  assert.equal(needsSelfRepair({ ...view, members: [OWNER, PHONE] }, 'phone'), false)
  assert.equal(needsSelfRepair({ ...view, removedMembers: ['phone'] }, 'phone'), false)
  assert.equal(needsSelfRepair(null, 'phone'), false)
})

test('a member with the wrong look sends the shared one, an owner or admin sends their edit', () => {
  const view = { ownerId: 'owner', admins: ['admin'], name: 'Family', color: '#D45F7A', emoji: '🎻', icon: 'pic' }
  const mine = { id: 'g', name: 'Family', color: '#5DBF8A', emoji: '👥', icon: null, members: [OWNER, PHONE] }
  const out = outgoingLook(mine, view, 'phone')
  assert.deepEqual([out.color, out.emoji, out.icon, out.members], ['#D45F7A', '🎻', 'pic', mine.members])
  assert.equal(outgoingLook(mine, view, 'owner'), mine)
  assert.equal(outgoingLook(mine, view, 'admin'), mine)
  assert.equal(outgoingLook(mine, undefined, 'phone'), mine)
})

test('putRow: the newer row wins, a group keeps what the entry leaves out', () => {
  const { putRow } = require('../src/lib/groupMemberMerge.js')
  assert.deepEqual(putRow(null, { type: 'event', value: { title: 'a', updatedAt: 1 } }), { title: 'a', updatedAt: 1 })
  assert.equal(putRow({ title: 'b', updatedAt: 2 }, { type: 'event', value: { title: 'a', updatedAt: 1 } }), null)
  const g = { id: 'g', name: 'Family', ownerId: 'a', updatedAt: 1, members: [{ id: 'a' }, { id: 'b' }] }
  const next = putRow(g, { type: 'group', value: { id: 'g', updatedAt: 2, members: [{ id: 'c' }] } })
  assert.equal(next.ownerId, 'a')
  assert.deepEqual(next.members.map(m => m.id).sort(), ['a', 'b', 'c'])
})
