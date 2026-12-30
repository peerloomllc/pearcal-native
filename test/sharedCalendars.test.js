const test = require('node:test')
const assert = require('node:assert/strict')
const os = require('os')
const path = require('path')
const fs = require('fs')
const b4a = require('b4a')
const Corestore = require('corestore')
const hypercoreCrypto = require('hypercore-crypto')
const { createSharedCalendars } = require('../src/lib/sharedCalendars.js')

const wait = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise(r => setTimeout(r, 20)) }

async function device (t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shared-calendars-'))
  const store = new Corestore(dir)
  await store.ready()
  t.after(async () => { await store.close(); fs.rmSync(dir, { recursive: true, force: true }) })
  const seen = []
  const calendars = createSharedCalendars({ getStore: () => store, onShared: (mux, groupId) => seen.push([mux, groupId]) })
  return { store, calendars, seen, groups: () => seen.map(([, groupId]) => groupId) }
}

function connect (t, a, b) {
  const one = a.store.replicate(true)
  const two = b.store.replicate(false)
  one.on('error', () => {})
  two.on('error', () => {})
  one.pipe(two).pipe(one)
  t.after(() => { one.destroy(); two.destroy() })
  return [one.noiseStream.userData, two.noiseStream.userData]
}

const newKey = async (d, name) => {
  const core = d.store.get({ name, active: false })
  await core.append('first')
  return b4a.toString(core.key, 'hex')
}

test('only calendars both devices have are shared', async (t) => {
  const [a, b] = [await device(t), await device(t)]
  const [both, mine, theirs] = [await newKey(a, 'both'), await newKey(a, 'mine'), await newKey(b, 'theirs')]
  await a.calendars.watch('both', both)
  await a.calendars.watch('mine', mine)
  await b.calendars.watch('both', both)
  await b.calendars.watch('theirs', theirs)
  const [toB, toA] = connect(t, a, b)
  await wait(() => a.seen.length && b.seen.length)
  await new Promise(r => setTimeout(r, 200))
  assert.deepEqual(a.groups(), ['both'])
  assert.deepEqual(b.groups(), ['both'])
  assert.deepEqual(a.calendars.of(toB), ['both'])
  assert.equal(b.calendars.has(toA, 'both'), true)
  assert.equal(a.calendars.has(toB, 'mine'), false)
})

test('a device that only has the log, as older versions and seeders do, counts', async (t) => {
  const [a, b] = [await device(t), await device(t)]
  const key = await newKey(a, 'both')
  await a.calendars.watch('both', key)
  const passive = b.store.get({ key: b4a.from(key, 'hex'), active: false })
  await passive.ready()
  const [toB] = connect(t, a, b)
  await wait(() => a.seen.length)
  assert.equal(a.calendars.has(toB, 'both'), true)
})

test('a calendar joined while connected is noticed on both sides', async (t) => {
  const [a, b] = [await device(t), await device(t)]
  const key = await newKey(a, 'both')
  await a.calendars.watch('both', key)
  const [toB] = connect(t, a, b)
  await new Promise(r => setTimeout(r, 200))
  assert.deepEqual(a.groups(), [])
  await b.calendars.watch('both', key)
  await wait(() => a.seen.length && b.seen.length)
  assert.equal(a.calendars.has(toB, 'both'), true)
  assert.deepEqual(b.groups(), ['both'])
})

test('a calendar that is no longer watched is not shared, watched again it is', async (t) => {
  const [a, b] = [await device(t), await device(t)]
  const key = await newKey(a, 'both')
  await a.calendars.watch('both', key)
  await b.calendars.watch('both', key)
  const [toB] = connect(t, a, b)
  await wait(() => a.seen.length)
  await a.calendars.release(hypercoreCrypto.discoveryKey(b4a.from(key, 'hex')))
  assert.equal(a.calendars.has(toB, 'both'), false)
  assert.deepEqual(a.calendars.of(toB), [])
  await a.calendars.watch('both', key)
  assert.equal(a.calendars.has(toB, 'both'), true)
})
