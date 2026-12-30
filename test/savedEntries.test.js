// A connection made for one calendar also brings news about writers of a calendar that is
// still being opened. Autobase does not look at what was saved before it was watching.

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const Autobase = require('autobase')
const Corestore = require('corestore')
const Hyperbee = require('hyperbee')
const { readSavedEntries } = require('../src/lib/savedEntries.js')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const opts = {
  valueEncoding: 'json',
  open: (store) => new Hyperbee(store.get('view'), { keyEncoding: 'utf-8', valueEncoding: 'json' }),
  apply: async (nodes, view, host) => {
    for (const { value } of nodes) {
      if (value.add) await host.addWriter(Buffer.from(value.add, 'hex'), { indexer: false })
      else await view.put(value.key, true)
    }
  }
}

async function until (label, fn, timeout = 15000) {
  const end = Date.now() + timeout
  while (Date.now() < end) { if (await fn()) return; await sleep(25) }
  throw new Error('timed out waiting for: ' + label)
}

function connect (a, b) {
  const s1 = a.replicate(true)
  const s2 = b.replicate(false)
  s1.on('error', () => {})
  s2.on('error', () => {})
  s1.pipe(s2).pipe(s1)
  return () => { s1.destroy(); s2.destroy() }
}

// A has read all of B's entries and closed. B writes one more.
async function returning (t) {
  const dirs = ['a', 'b'].map((name) => fs.mkdtempSync(path.join(os.tmpdir(), 'pearcal-saved-' + name + '-')))
  const open = []
  t.after(async () => {
    for (const thing of open.reverse()) { try { await thing.close() } catch {} }
    for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true })
  })
  const storeOf = (i) => { const store = new Corestore(dirs[i]); open.push(store); return store }
  const baseOf = async (store, key) => { const base = new Autobase(store.namespace('group'), key, opts); open.push(base); await base.ready(); return base }
  const has = async (base, key) => !!(await base.view.get(key))

  const storeA = storeOf(0)
  const storeB = storeOf(1)
  const a = await baseOf(storeA, null)
  const b = await baseOf(storeB, a.key)
  const disconnect = connect(storeA, storeB)
  await a.append({ add: b.local.key.toString('hex') })
  await until('b may write', async () => { await b.update(); return b.writable })
  await b.append({ key: 'before' })
  await until('a has the first entry', async () => { await a.update(); return has(a, 'before') })
  await a.append({ key: 'last' }) // now a has read everything b wrote
  await until('b has it', async () => { await b.update(); return has(b, 'last') })

  disconnect()
  await a.close()
  await storeA.close()
  await b.append({ key: 'meanwhile' })
  return { back: storeOf(0), storeB, b, key: a.key, baseOf, has }
}

test('entries saved before the calendar was open are read', async (t) => {
  const { back, storeB, b, key, baseOf, has } = await returning(t)

  // a gets b's log before the calendar is open.
  const log = back.get({ key: b.local.key })
  await log.ready()
  const disconnect = connect(back, storeB)
  await until('the entry is saved', () => log.length === b.local.length)
  await log.download({ start: 0, end: log.length }).done()
  disconnect()
  await log.close()

  const again = await baseOf(back, key)
  await again.update()
  await sleep(500)
  assert.equal(await has(again, 'meanwhile'), false, 'Autobase does not see it by itself')
  await readSavedEntries(again)
  await until('the entry is read', async () => { await again.update(); return has(again, 'meanwhile') }, 5000)
})

test('an entry saved just before Autobase watches that log is read', async (t) => {
  const { back, storeB, b, key, baseOf, has } = await returning(t)
  const again = await baseOf(back, key)

  // The log opens late, and Autobase needs a moment to start watching it.
  const add = again._wakeup._add.bind(again._wakeup)
  let saved
  const isSaved = new Promise((resolve) => { saved = resolve })
  again._wakeup._add = async (core) => { await isSaved; return add(core) }
  await readSavedEntries(again)
  await again.update()

  const log = back.get({ key: b.local.key })
  await log.ready()
  t.after(connect(back, storeB))
  await until('the entry is saved', () => log.length === b.local.length)
  assert.equal(await has(again, 'meanwhile'), false)
  saved()
  await until('the entry is read', async () => { await again.update(); return has(again, 'meanwhile') }, 5000)
})
