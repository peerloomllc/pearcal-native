// Only writers a calendar knows are opened when a peer announces them.

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const Autobase = require('autobase')
const Corestore = require('corestore')
const Hyperbee = require('hyperbee')
const SecretStream = require('@hyperswarm/secret-stream')
const Wakeup = require('protomux-wakeup')
const { wakeKnownWritersOnly } = require('../src/lib/knownWriters.js')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function until (fn, ms = 10000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(50) }
  return false
}

test('announcements count only for writers the calendar knows', async (t) => {
  const dirs = []
  const device = async (bootstrap) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pearcal-known-'))
    dirs.push(dir)
    const store = new Corestore(dir)
    const wakeup = new Wakeup()
    const base = wakeKnownWritersOnly(new Autobase(store.namespace('g'), bootstrap, {
      wakeup,
      valueEncoding: 'json',
      open: (s) => new Hyperbee(s.get('view'), { keyEncoding: 'utf-8', valueEncoding: 'json' }),
      apply: async (nodes, view, host) => {
        for (const { value } of nodes) {
          if (value.addWriter) await host.addWriter(Buffer.from(value.addWriter, 'hex'), { indexer: false })
          else await view.put(value.key, value)
        }
      },
    }))
    await base.ready()
    return { store, wakeup, base }
  }
  const A = await device(null)
  await A.base.append({ key: 'first' })
  const B = await device(A.base.key)
  const [s1, s2] = [new SecretStream(true), new SecretStream(false)]
  t.after(async () => {
    s1.destroy(); s2.destroy()
    for (const d of [A, B]) { await d.base.close(); d.wakeup.destroy(); await d.store.close() }
    for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true })
  })
  s1.rawStream.pipe(s2.rawStream).pipe(s1.rawStream)
  for (const [d, s] of [[A, s1], [B, s2]]) { s.on('error', () => {}); d.store.replicate(s); d.wakeup.addStream(s) }

  await A.base.append({ addWriter: B.base.local.key.toString('hex') })
  assert.ok(await until(() => B.base.writable), 'B may write')
  const session = B.base.wakeupSession
  assert.ok(await until(() => session.peers.length > 0), 'the channel is open')
  const before = A.base.activeWriters.size
  session.announce(session.peers[0], Array.from({ length: 200 }, () => ({ key: crypto.randomBytes(32), length: 5 })))
  await sleep(1000)
  assert.ok(A.base.activeWriters.size <= before, 'no unknown writer was opened')

  await B.base.append({ key: 'from B' })
  assert.ok(await until(async () => !!(await A.base.view.get('from B'))), 'a known writer still gets through')
})
