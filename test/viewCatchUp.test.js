const test = require('node:test')
const assert = require('node:assert')
const { shouldCopyEvent, wasDeletedWhileAway } = require('../src/lib/viewCatchUp.js')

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
