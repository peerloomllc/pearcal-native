// proposals/2026-12-24-app-colors.md
const test = require('node:test')
const assert = require('node:assert/strict')
const lib = import('../src/ui-shared/lib/appColors.js')

const lum = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('no choice, or a name this version does not know, is the normal look', async () => {
  const { phoneColorVars, desktopColorTokens } = await lib
  for (const p of [null, {}, { accent: 'gold', background: 'warm' }, { accent: 'neon', background: 'wood' }]) {
    for (const dark of [true, false]) {
      assert.ok(Object.values(phoneColorVars(p, dark)).every(v => v === ''))
      assert.deepEqual(desktopColorTokens(p, dark), { accent: '#C8922A' })
    }
  }
})

test('a choice sets the colors for the mode', async () => {
  const { phoneColorVars, desktopColorTokens } = await lib
  const p = { accent: 'blue', background: 'plain' }
  assert.equal(phoneColorVars(p, true)['--color-primary'], '#5C9DF0')
  assert.equal(phoneColorVars(p, true)['--color-surface-base'], '#000000')
  assert.equal(phoneColorVars(p, false)['--color-accent-faint'], '#4789D91A')
  assert.deepEqual(desktopColorTokens(p, false), { accent: '#3273C3', bg: '#FFFFFF', surface: '#F5F5F5', border: '#DDDDDD' })
  assert.deepEqual(desktopColorTokens({ background: 'cool' }, false), { accent: '#C8922A', bg: '#FFFFFF', surface: '#F2F5F8', border: '#DAE0E7' })
})

test('every new color can be read on its buttons and on every background', async () => {
  const { ACCENTS, BACKGROUNDS } = await lib
  const ink = '#1A1916'
  const pages = { dark: ['#0E0D0C', '#1A1916'], light: ['#F7F5F0', '#FFFFFF', '#F6F4EE'] }
  for (const b of BACKGROUNDS) for (const m of ['dark', 'light']) if (b[m]) pages[m].push(b[m].base, b[m].card)
  for (const a of ACCENTS.slice(1)) {
    assert.ok(contrast(a.dark, ink) >= 4.5 && contrast(a.light, ink) >= 4.5 && contrast(a.desktopLight, '#FFFFFF') >= 4.5, a.value)
    assert.ok(pages.dark.every(p => contrast(a.dark, p) >= 3), a.value)
    assert.ok(pages.light.every(p => contrast(a.light, p) >= 3 && contrast(a.desktopLight, p) >= 3), a.value)
  }
})
