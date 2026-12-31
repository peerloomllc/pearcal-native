// scripts/heal-patches.js replaces a patched package with a fresh copy. The
// packages npm put inside it must stay: Autobase needs its own compact-encoding.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { tmpDir } = require('./helpers/tmpdir.js')

test('a repaired package keeps the packages inside it', () => {
  const dir = tmpDir('heal-patches-')
  const write = (file, text, mode) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    fs.writeFileSync(path.join(dir, file), text, { mode })
  }
  write('patches/thing+1.0.0.patch', '')
  write('node_modules/thing/index.js', 'old')
  write('node_modules/thing/gone.js', 'old')
  write('node_modules/thing/node_modules/inner/index.js', 'inner')
  // Stand-ins, so that the test needs no network: npm packs a fresh copy, npx patches it.
  write('fresh/package/index.js', 'fresh')
  write('bin/npm', '#!/bin/sh\ntar -czf "$4/thing.tgz" -C "' + path.join(dir, 'fresh') + '" package\necho thing.tgz\n', 0o755)
  write('bin/npx', '#!/bin/sh\nexit 0\n', 0o755)

  execFileSync(process.execPath, [path.join(__dirname, '../scripts/heal-patches.js'), path.join(dir, 'patches'), path.join(dir, 'node_modules')], {
    env: { ...process.env, PATH: path.join(dir, 'bin') + path.delimiter + process.env.PATH }, stdio: 'pipe'
  })

  const read = file => fs.readFileSync(path.join(dir, 'node_modules/thing', file), 'utf8')
  assert.equal(read('index.js'), 'fresh')
  assert.equal(fs.existsSync(path.join(dir, 'node_modules/thing/gone.js')), false)
  assert.equal(read('node_modules/inner/index.js'), 'inner')
})
