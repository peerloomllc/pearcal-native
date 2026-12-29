// Entries that apply() cannot read are skipped, everything else goes through.
const test = require('node:test')
const assert = require('node:assert/strict')
const { badEntry, isWriterKey } = require('../src/lib/badEntry.js')

const KEY = 'a1'.repeat(32)
const event = { id: 'e1', date: '2027-01-05', invitees: [], groups: ['g1'], updatedAt: 1 }

test('entries the app writes are kept', () => {
  for (const op of [
    { addWriter: KEY },
    { addWriter: KEY.toUpperCase(), indexer: false },
    { addWriter: KEY, indexer: false, demote: true },
    { op: 'put', type: 'event', key: 'events:2027-01-05:e1', value: event },
    // JSON turns an undefined in a list into null
    { op: 'put', type: 'event', key: 'events:2027-01-05:e1', value: { ...event, invitees: [null] } },
    { op: 'put', type: 'event', key: 'events:2027-01-05:e1', value: { id: 'e1' } },
    { op: 'put', type: 'group', key: 'groups:g1', value: { id: 'g1', members: [{ id: 'm' }], removedMembers: ['old-id', { id: 'x' }] } },
    { op: 'put', type: 'group', key: 'groups:g1', value: { id: 'g1', members: null } },
    { op: 'put', type: 'avatar', key: 'avatars:ab', value: 'data:image/png;base64,AA' },
    { op: 'del', type: 'event', key: 'events:2027-01-05:e1', scope: 'group' },
    { op: 'deleteGroup', groupId: 'g1', ts: 1 },
    { op: 'purgeMember', groupId: 'g1', memberId: 'm' },
    { promoteOwner: 'm', promotedBy: 'o', ts: 1 },
    { nudge: 1 },
    'text',
  ]) assert.equal(badEntry(op), null, JSON.stringify(op))
})

test('a writer key that is not a key is skipped', () => {
  for (const addWriter of ['zz', KEY.slice(2), KEY + 'aa', 5, true, {}, [KEY]]) {
    assert.equal(badEntry({ addWriter }), 'writer key')
    assert.equal(badEntry({ addWriter, indexer: false, demote: true }), 'writer key')
    assert.equal(isWriterKey(addWriter), false)
  }
})

test('a put or del without a usable key or value is skipped', () => {
  assert.equal(badEntry({ op: 'put', type: 'event', key: 'events:2027-01-07:x' }), 'value')
  assert.equal(badEntry({ op: 'put', type: 'rsvp', key: 'rsvp:x:y', value: null }), 'value')
  assert.equal(badEntry({ op: 'put', type: 'event', value: event }), 'key')
  assert.equal(badEntry({ op: 'put', type: 'event', key: 7, value: event }), 'key')
  assert.equal(badEntry({ op: 'del', type: 'event' }), 'key')
  assert.equal(badEntry({ op: 'del', type: 'event', key: {} }), 'key')
})

test('cleared reminders are null and stay allowed', () => {
  const op = { op: 'put', type: 'reminders', key: 'reminders:e1', value: null }
  assert.equal(badEntry(op, { nullValue: true }), null)
  assert.equal(badEntry({ ...op, value: undefined }, { nullValue: true }), 'value')
})

test('lists have to be lists', () => {
  const group = value => badEntry({ op: 'put', type: 'group', key: 'groups:g1', value })
  assert.equal(group('x'), 'value')
  assert.equal(group({ members: 'x' }), 'members')
  assert.equal(group({ members: [null] }), 'members')
  assert.equal(group({ members: [], removedMembers: { length: 1 } }), 'removedMembers')
  assert.equal(group({ pendingInvites: 5 }), 'pendingInvites')
  assert.equal(badEntry({ op: 'put', type: 'event', key: 'events:x', value: { ...event, invitees: 5 } }), 'invitees')
  assert.equal(badEntry({ op: 'put', type: 'event', key: 'events:x', value: { ...event, groups: 'g1' } }), 'groups')
})
