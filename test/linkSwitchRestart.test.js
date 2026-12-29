// A device that is closed while Autobase switches to a new set of devices must
// make the next switch at the same entry as the others. Otherwise the two never
// confirm the same view again (TODO #260, patches/autobase+7.28.1.patch).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const Corestore = require('corestore')
const Autobase = require('autobase')
const b4a = require('b4a')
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

test('a device closed during the switch still agrees with the other one', async () => {
  const dir = tmpDir('link-switch-')

  const storeA = new Corestore(path.join(dir, 'a'))
  const a = open(storeA)
  await a.ready()
  await a.append({ n: 1 })
  await a.append({ n: 2 })

  let storeB = new Corestore(path.join(dir, 'b'))
  let b = open(storeB, a.key)
  await b.ready()
  // Stop where the app was closed: after the first save, before the second.
  let stopped = false
  b._reboot = () => { stopped = true; return new Promise(() => {}) }
  let disconnect = connect(a, b)
  assert.equal(await until(() => stopped), true, 'the switch started')
  disconnect()
  await storeB.close()

  storeB = new Corestore(path.join(dir, 'b'))
  b = open(storeB, a.key)
  await b.ready()
  disconnect = connect(a, b)
  await a.append({ add: b4a.toString(b.local.key, 'hex') })
  assert.equal(await until(() => b.writable), true, 'the second device may write')
  await b.append([{ n: 3 }, { n: 4 }])
  for (let n = 5; n < 10; n++) await b.append({ n })

  const agreed = await until(() => a.view.signedLength >= 9 && b.view.signedLength >= 9)
  assert.equal(agreed, true, `confirmed ${a.view.signedLength} and ${b.view.signedLength} of 9`)

  disconnect()
  await a.close()
  await b.close()
  await storeA.close()
  await storeB.close()
})
