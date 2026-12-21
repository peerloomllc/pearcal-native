// TODO #208: the desktop app keeps its output in a file, with times, capped.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { startLogFile } = require('../electron/src/main/log-file.js')

const T = new Date('2026-12-21T08:17:09.000Z')
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pclog-'))

test('each line gets a time and lands in pearcal.log', () => {
  const dir = tmp()
  const { file, append } = startLogFile(path.join(dir, 'logs'), { now: () => T, streams: [] })
  append('[ADDWRITER] granting\n[APPLY] put\n')
  append(Buffer.from('partial'))
  assert.equal(fs.readFileSync(file, 'utf8'),
    '2026-12-21T08:17:09.000Z [ADDWRITER] granting\n2026-12-21T08:17:09.000Z [APPLY] put\n2026-12-21T08:17:09.000Z partial')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('a full file moves to pearcal.log.1 and a new one starts', () => {
  const dir = tmp()
  const { file, append } = startLogFile(dir, { now: () => T, streams: [], maxBytes: 100 })
  append('a'.repeat(60) + '\n')
  append('b'.repeat(60) + '\n')
  assert.match(fs.readFileSync(file + '.1', 'utf8'), /a{60}/)
  assert.match(fs.readFileSync(file, 'utf8'), /^\S+ b{60}\n$/)
  append('c'.repeat(60) + '\n')
  assert.match(fs.readFileSync(file + '.1', 'utf8'), /b{60}/)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('output still reaches the original stream', () => {
  const dir = tmp()
  const seen = []
  const fake = { write: c => { seen.push(String(c)); return true } }
  startLogFile(dir, { now: () => T, streams: [fake] })
  assert.equal(fake.write('hello\n'), true)
  assert.deepEqual(seen, ['hello\n'])
  assert.match(fs.readFileSync(path.join(dir, 'pearcal.log'), 'utf8'), /hello/)
  fs.rmSync(dir, { recursive: true, force: true })
})
