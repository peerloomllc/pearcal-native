// The list behind About > Open source licenses. scripts/licenses.mjs writes it.
const test = require('node:test')
const assert = require('node:assert/strict')

test('every package in the app has a license text, build tools are left out', () => {
  const all = require('../licenses.json').flatMap((g) => g.texts.flatMap((t) => t.packages.map((name) => ({ license: g.license, text: t.text, name }))))
  for (const p of all) assert.ok(p.license !== 'Unknown' && p.text.length > 300, p.name)
  const find = (start) => all.find((p) => p.name.startsWith(start))
  for (const name of ['react 19', 'react-native 0', 'hyperswarm 4', '@phosphor-icons/react ', '@fontsource/manrope ']) assert.ok(find(name), name)
  assert.equal(find('metro '), undefined)
})
