// The device link is built and read in src/bare.js and src/invite.js. Both say that
// the devices show a number first (TODO #304), and read a link without it.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const parts = { topic: 'a'.repeat(64), handshake: 'b'.repeat(64), identity: 'c'.repeat(64), expiresMs: 1900000000000 }
const source = fs.readFileSync(path.join(__dirname, '../src/bare.js'), 'utf8')
const fn = name => new RegExp('^function ' + name + ' [^]*?^}$', 'm').exec(source)[0]
const bare = new Function(fn('_buildPairLink') + fn('_parsePairLink') + 'return { build: _buildPairLink, parse: _parsePairLink }')()

test('both copies build the same link and read each other', async () => {
  const invite = await import('../src/invite.js')
  const url = bare.build(parts)
  assert.equal(url, invite.buildPairLink(parts))
  assert.match(url, /&v=2$/)
  for (const parse of [bare.parse, invite.parsePairLink]) assert.deepEqual(parse(url), { ok: true, ...parts, v: 2 })
})

test('a link from an older version is read, without the number', async () => {
  const invite = await import('../src/invite.js')
  const old = bare.build(parts).replace('&v=2', '')
  for (const parse of [bare.parse, invite.parsePairLink]) {
    const res = parse(old)
    assert.ok(res.ok)
    assert.notEqual(res.v, 2)
  }
})
