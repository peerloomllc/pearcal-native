// iOS sync tasks that wake the sleeping app (src/lib/bgSyncWake.js).
const test = require('node:test')
const assert = require('node:assert/strict')
const { createBgSyncWake } = require('../src/lib/bgSyncWake')

function setup ({ ready = true, active = false } = {}) {
  const log = []
  const state = { ready, active }
  const wake = createBgSyncWake({ isReady: () => state.ready, isActive: () => state.active, resume: () => log.push('resume'), suspend: () => log.push('suspend'), sync: () => log.push('sync'), complete: (ok) => log.push('done ' + ok) })
  return { wake, log, state }
}

test('a sync task wakes the sleeping app, syncs and lets it sleep again', () => {
  const { wake, log } = setup()
  wake.onTask()
  assert.equal(log.join(), 'resume,sync')
  wake.finish(true)
  wake.finish(true)
  assert.equal(log.join(), 'resume,sync,suspend,done true')
})

test('goes back to sleep when nobody answers in time, once', () => {
  const { wake, log } = setup()
  wake.onTask()
  wake.onTask()
  wake.onLimit()
  wake.onLimit()
  assert.equal(log.join(), 'resume,sync,suspend,done false')
  assert.equal(wake.running(), false)
})

test('opened meanwhile: it stays awake', () => {
  const { wake, log, state } = setup()
  wake.onTask()
  state.active = true
  wake.finish(true)
  assert.equal(log.join(), 'resume,sync,done true')
})

test('a cold start is left to checkPendingBGSync', () => {
  const { wake, log } = setup({ ready: false })
  wake.onTask()
  assert.equal(log.join(), '')
  assert.equal(wake.running(), false)
})
