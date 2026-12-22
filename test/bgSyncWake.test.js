// iOS sync tasks that wake the sleeping app (src/lib/bgSyncWake.js).
const test = require('node:test')
const assert = require('node:assert/strict')
const { createBgSyncWake } = require('../src/lib/bgSyncWake')

function setup ({ ready = true, active = false } = {}) {
  const log = []
  const state = { ready, active }
  const wake = createBgSyncWake({ isReady: () => state.ready, isActive: () => state.active, resume: () => log.push('resume'), suspend: () => log.push('suspend'), sync: () => log.push('sync'), limitMs: 40 })
  return { wake, log, state }
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('a sync task wakes the sleeping app, syncs and lets it sleep again', async () => {
  const { wake, log } = setup()
  wake.onTask()
  assert.equal(log.join(), 'resume,sync')
  wake.finish()
  wake.finish()
  assert.equal(log.join(), 'resume,sync,suspend')
})

test('goes back to sleep when nobody answers in time, once', async () => {
  const { wake, log } = setup()
  wake.onTask()
  wake.onTask()
  await wait(80)
  assert.equal(log.join(), 'resume,sync,suspend')
  assert.equal(wake.running(), false)
})

test('opened meanwhile: it stays awake', async () => {
  const { wake, log, state } = setup()
  wake.onTask()
  state.active = true
  wake.finish()
  assert.equal(log.join(), 'resume,sync')
})

test('a cold start is left to checkPendingBGSync', async () => {
  const { wake, log } = setup({ ready: false })
  wake.onTask()
  assert.equal(log.join(), '')
  assert.equal(wake.running(), false)
})
