// An app killed between Autobase's two saves of one update must still agree with
// the other device afterwards (TODO #256, patches/autobase+7.28.1.patch).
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

// Stops `base` where the app was killed: after the first save of an update that
// it also confirms, before anything later reaches the disk.
function stopAfterFirstSave (base) {
  return new Promise((resolve) => {
    const flush = ApplyState.prototype._flush
    ApplyState.prototype._flush = function (...args) {
      if (this.base !== base || !this.localCheckpoint) return flush.apply(this, args)
      ApplyState.prototype._flush = flush
      const save = this.store.flush
      this.store.flush = async () => {
        await save.call(this.store)
        resolve()
        return new Promise(() => {})
      }
      return flush.apply(this, args)
    }
  })
}

test('a device killed between two saves still agrees with the other one', async () => {
  const dir = tmpDir('saved-together-')

  const storeA = new Corestore(path.join(dir, 'a'))
  const a = open(storeA)
  await a.ready()
  await a.append({ n: 1 })

  let storeB = new Corestore(path.join(dir, 'b'))
  let b = open(storeB, a.key)
  await b.ready()
  let disconnect = connect(a, b)
  await a.append({ add: b4a.toString(b.local.key, 'hex') })
  assert.equal(await until(() => b.writable), true, 'the second device may write')
  await b.append({ n: 2 })
  assert.equal(await until(() => a.view.signedLength >= 2 && b.view.signedLength >= 2), true, 'both confirm')

  const stopped = stopAfterFirstSave(b)
  for (let n = 3; n < 8; n++) b.append({ n }).catch(() => {})
  await stopped
  disconnect()
  await storeB.close()

  storeB = new Corestore(path.join(dir, 'b'))
  b = open(storeB, a.key)
  await b.ready()
  for (let n = 10; n < 15; n++) await a.append({ n })
  disconnect = connect(a, b)
  for (let n = 20; n < 25; n++) await b.append({ n })

  const all = () => a.view.length === b.view.length && a.view.length >= 11 &&
    a.view.signedLength === a.view.length && b.view.signedLength === b.view.length
  const agreed = await until(all)
  assert.equal(agreed, true, `confirmed ${a.view.signedLength} of ${a.view.length} and ${b.view.signedLength} of ${b.view.length}`)

  disconnect()
  await a.close()
  await b.close()
  await storeA.close()
  await storeB.close()
})
