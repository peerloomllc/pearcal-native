// A device closed when one change of devices is confirmed and the next is not
// must still update after its next start (holepunchto/autobase#395,
// patches/autobase+7.28.1.patch).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const Corestore = require('corestore')
const Autobase = require('autobase')
const b4a = require('b4a')
const ApplyState = require('autobase/lib/apply-state.js')
const { tmpDir } = require('./helpers/tmpdir.js')

const open = (store, key) => new Autobase(store, key, {
  valueEncoding: 'json',
  ackInterval: 100,
  open: (s) => s.get('view', { valueEncoding: 'json' }),
  apply: async (nodes, view, host) => {
    for (const { value } of nodes) {
      if (!value) continue
      if (value.add) await host.addWriter(b4a.from(value.add, 'hex'), { indexer: true })
      else if (value.remove) await host.removeWriter(b4a.from(value.remove, 'hex'))
      else await view.append(value)
    }
  }
})

function connect (a, b) {
  const s = a.replicate(true)
  const t = b.replicate(false)
  s.on('error', () => {})
  t.on('error', () => {})
  s.pipe(t).pipe(s)
  return () => { s.destroy(); t.destroy() }
}

async function until (fn, ms = 10000) {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (await fn()) return true
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return false
}

// Closes `base` right after its views moved for the `count`th time.
function closeAfterMove (base, count) {
  return new Promise((resolve) => {
    const finalize = ApplyState.prototype.finalize
    ApplyState.prototype.finalize = async function (key) {
      await finalize.call(this, key)
      if (this.base !== base || --count > 0) return
      ApplyState.prototype.finalize = finalize
      resolve(base.close().catch(() => {}))
    }
  })
}

// A third device closes when one change of devices is confirmed and the next is not.
async function closedBetweenChanges ({ moves, remove }) {
  const dir = tmpDir('between-changes-')
  const storeA = new Corestore(path.join(dir, 'a'))
  const a = open(storeA)
  await a.ready()
  await a.append({ n: 1 })

  const storeB = new Corestore(path.join(dir, 'b'))
  const b = open(storeB, a.key)
  await b.ready()
  const disconnect = connect(a, b)
  await a.append({ add: b4a.toString(b.local.key, 'hex') })
  assert.equal(await until(() => b.writable), true, 'the second device may write')
  await b.append({ n: 2 })
  assert.equal(await until(() => a.view?.signedLength >= 2 && b.view?.signedLength >= 2), true, 'both confirm')
  disconnect()
  if (remove) await a.append({ remove: b4a.toString(b.local.key, 'hex') }) // needs b to be confirmed

  // The third device has all entries before it opens the group, so it gets them in one update.
  let storeC = new Corestore(path.join(dir, 'c'))
  let disconnectC = connect(a, storeC)
  for (const { key, length } of [a.local, b.local]) {
    const core = storeC.get({ key })
    await core.ready()
    await core.download({ start: 0, end: length }).done()
    await core.close()
  }
  let c = open(storeC, a.key)
  const closed = closeAfterMove(c, moves)
  c.ready().catch(() => {})
  assert.equal(await Promise.race([closed.then(() => true), until(() => false, 5000)]), true, 'closed after the move')
  disconnectC()
  await storeC.close()

  storeC = new Corestore(path.join(dir, 'c'))
  c = open(storeC, a.key)
  await c.ready()
  disconnectC = connect(a, storeC)
  await a.append({ n: 3 })
  const last = async () => c.view?.length > 0 && (await c.view.get(c.view.length - 1, { timeout: 500 })).n === 3
  assert.equal(await until(() => Promise.race([last().catch(() => false), new Promise((resolve) => setTimeout(resolve, 1000))]), 5000), true, 'the third device gets new entries')

  disconnectC()
  await a.close()
  await b.close()
  await c.close()
  await storeA.close()
  await storeB.close()
  await storeC.close()
}

test('a device closed while it first opens a group with more than one device still updates', () =>
  closedBetweenChanges({ moves: 1 }))

test('a device closed between adding and removing another device still updates', () =>
  closedBetweenChanges({ moves: 2, remove: true }))
