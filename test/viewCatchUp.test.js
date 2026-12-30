const test = require('node:test')
const assert = require('node:assert')
const { shouldCopyEvent, datedAhead, wasDeletedWhileAway, personalRowType, publishedKey, shouldCopyPersonal, wasDeletedOnSibling } = require('../src/lib/viewCatchUp.js')

test('an event this device lacks, or has in an older version, is copied', () => {
  assert.equal(shouldCopyEvent(null, { updatedAt: 5 }, 'g'), true)
  assert.equal(shouldCopyEvent({ groups: ['g'], updatedAt: 4 }, { updatedAt: 5 }, 'g'), true)
  assert.equal(shouldCopyEvent({ groups: ['other'], updatedAt: 5 }, { updatedAt: 5 }, 'g'), true)
})

test('an event this device already has as new or newer is left alone', () => {
  assert.equal(shouldCopyEvent({ groups: ['g'], updatedAt: 5 }, { updatedAt: 5 }, 'g'), false)
  assert.equal(shouldCopyEvent({ groups: ['g'], updatedAt: 6 }, { updatedAt: 5 }, 'g'), false)
})

test('only another member\'s event from this calendar counts as deleted', () => {
  assert.equal(wasDeletedWhileAway({ groups: ['g'], creatorId: 'ana' }, 'g', 'me'), true)
  assert.equal(wasDeletedWhileAway({ groups: ['g'], creatorId: 'me' }, 'g', 'me'), false)
  assert.equal(wasDeletedWhileAway({ groups: ['g'], creatorId: 'ana', updatedById: 'me' }, 'g', 'me'), false)
  assert.equal(wasDeletedWhileAway({ groups: ['other'], creatorId: 'ana' }, 'g', 'me'), false)
  assert.equal(wasDeletedWhileAway({ groups: ['g'] }, 'g', 'me'), false)
  assert.equal(wasDeletedWhileAway({ groups: ['g'], creatorId: 'ana' }, 'g', null), false)
})

test('personal rows are recognised by key', () => {
  assert.equal(personalRowType('events:2026-12-22:a'), 'event')
  assert.equal(personalRowType('identityProfile'), 'identityProfile')
  assert.equal(personalRowType('personalCalendar:c'), 'personalCalendar')
  assert.equal(personalRowType('subscription:s'), 'subscription')
  assert.equal(personalRowType('somethingElse:x'), null)
  assert.equal(publishedKey('event', 'events:2026-12-22:a'), 'consolidated:a')
  assert.equal(publishedKey('reminders', 'reminders:a'), 'cons:rem:a')
  assert.equal(publishedKey('note', 'privateNotes:a'), 'cons:note:a')
})

test('an edit made here and not sent yet is not overwritten', () => {
  assert.equal(shouldCopyPersonal('event', { updatedAt: 6 }, { updatedAt: 5 }, null), false)
  assert.equal(shouldCopyPersonal('note', { updatedAt: 6 }, { updatedAt: 5 }, { updatedAt: 4 }), false)
  assert.equal(shouldCopyPersonal('note', undefined, { updatedAt: 5 }, { updatedAt: 5 }), false)
  assert.equal(shouldCopyPersonal('reminders', [1], [2], { token: '[3]' }), false)
})

test('missing and older personal rows are copied', () => {
  assert.equal(shouldCopyPersonal('event', undefined, { updatedAt: 5 }, { updatedAt: 5 }), true)
  assert.equal(shouldCopyPersonal('note', undefined, { updatedAt: 5 }, undefined), true)
  assert.equal(shouldCopyPersonal('event', { updatedAt: 4 }, { updatedAt: 5 }, null), true)
  assert.equal(shouldCopyPersonal('reminders', [1], [2], { token: '[1]' }), true)
})

test('only a row the personal base had counts as deleted on another device', () => {
  assert.equal(wasDeletedOnSibling('event', { updatedAt: 5 }, { updatedAt: 5 }), true)
  assert.equal(wasDeletedOnSibling('event', { updatedAt: 6 }, { updatedAt: 5 }), false)
  assert.equal(wasDeletedOnSibling('event', { updatedAt: 5 }, undefined), false)
  assert.equal(wasDeletedOnSibling('event', { updatedAt: 5, groups: ['g'] }, { updatedAt: 5 }), false)
  assert.equal(wasDeletedOnSibling('event', { updatedAt: 5, isShadow: true }, { updatedAt: 5 }), false)
  assert.equal(wasDeletedOnSibling('reminders', [1], { token: '[1]' }), true)
})

test('a copy dated far ahead does not hide the one in the calendar', () => {
  const now = Date.now()
  const ahead = now + 100 * 24 * 60 * 60 * 1000
  assert.equal(shouldCopyEvent({ groups: ['g'], updatedAt: ahead }, { updatedAt: now }, 'g'), true)
  assert.equal(shouldCopyEvent({ groups: ['g'], updatedAt: ahead }, { updatedAt: ahead }, 'g'), false)
  assert.equal(shouldCopyEvent({ groups: ['g'], updatedAt: now + 60000 }, { updatedAt: now }, 'g'), false)
  assert.equal(datedAhead(undefined, { updatedAt: now }), false)
})
