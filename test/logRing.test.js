// TODO #152: the phone worklet keeps its recent output in app storage.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { startLogRing, readLogTail } = require('../src/lib/logRing.js')

const T = new Date('2026-12-21T08:17:09.000Z')
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pcring-'))
const fakeConsole = () => { const seen = []; return { seen, log: (...a) => seen.push(['log', ...a]), warn: (...a) => seen.push(['warn', ...a]), error: (...a) => seen.push(['error', ...a]) } }

test('console lines land in worklet.log with a time and still reach the console', () => {
  const dir = path.join(tmp(), 'logs')
  const c = fakeConsole()
  const { file } = startLogRing(fs, dir, { now: () => T, target: c })
  c.log('Init DB at', '/data/pearcal')
  c.warn('[SYNC-ERR]', { code: 5 })
  c.error(new Error('boom'))
  const text = fs.readFileSync(file, 'utf8').split('\n')
  assert.equal(text[0], '2026-12-21T08:17:09.000Z Init DB at /data/pearcal')
  assert.equal(text[1], '2026-12-21T08:17:09.000Z WARN [SYNC-ERR] {"code":5}')
  assert.match(text[2], /^2026-12-21T08:17:09.000Z ERROR Error: boom/)
  assert.equal(c.seen.length, 3)
})

test('a full file rolls to worklet.log.1 and the tail reads both in order', () => {
  const dir = tmp()
  const c = fakeConsole()
  startLogRing(fs, dir, { now: () => T, target: c, maxBytes: 120 })
  c.log('a'.repeat(60))
  c.log('b'.repeat(60))
  c.log('c'.repeat(60))
  assert.match(fs.readFileSync(dir + '/worklet.log.1', 'utf8'), /b{60}/)
  const tail = readLogTail(fs, dir)
  assert.ok(tail.indexOf('b'.repeat(60)) < tail.indexOf('c'.repeat(60)))
  assert.ok(!tail.includes('a'.repeat(60)))
})

test('the tail is capped and starts at a whole line', () => {
  const dir = tmp()
  fs.writeFileSync(dir + '/worklet.log', 'first line\nsecond line\nthird line\n')
  assert.equal(readLogTail(fs, dir, 20), 'third line\n')
  assert.equal(readLogTail(fs, dir), 'first line\nsecond line\nthird line\n')
  assert.equal(readLogTail(fs, path.join(dir, 'none')), '')
})
