// The What's new pop-up's notes (whats-new.json, written by the release
// script) are what src/ui-shared/lib/whatsNew.js reads: newest first, ten at most, no
// Markdown left but bold. The rules are tested in peerloom-release/whats-new.

const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const entries = require('../whats-new.json')

test('whats-new.json is well formed, and the window opens for it', async () => {
  const { whatsNew, compareVersions } = await import(path.join(__dirname, '..', 'src', 'ui-shared', 'lib', 'whatsNew.js'))
  assert.equal(entries.length >= 3 && entries.length <= 10, true)
  entries.forEach((e, i) => {
    assert.match(e.version, /^\d+\.\d+\.\d+$/)
    if (i) assert.equal(compareVersions(entries[i - 1].version, e.version) > 0, true)
    assert.equal(e.sections.length > 0, true)
    for (const s of e.sections) for (const item of s.items) assert.equal(/^#|`|\]\(/.test(item) || item.split('**').length % 2 === 0, false, item)
  })
  const { version } = entries[0]
  assert.equal(whatsNew(entries, { version, seen: entries[entries.length - 1].version }).sections.length > 0, true)
  assert.equal(whatsNew(entries, { version, seen: null, used: false }).sections, null)
})
