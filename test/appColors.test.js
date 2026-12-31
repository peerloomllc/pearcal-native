// proposals/2026-12-24-app-colors.md
const test = require('node:test')
const assert = require('node:assert/strict')
const lib = import('../src/ui-shared/lib/appColors.js')

test('no choice, or a name this version does not know, is the normal look', async () => {
  const { phoneColorVars, desktopColorTokens } = await lib
  for (const p of [null, {}, { accent: 'gold', background: 'warm' }, { accent: 'neon', background: 'wood' }]) {
    for (const dark of [true, false]) {
      assert.ok(Object.values(phoneColorVars(p, dark)).every(v => v === ''))
      assert.deepEqual(desktopColorTokens(p, dark), { accent: dark ? '#C8922A' : '#8A6219' })
    }
  }
})

test('a choice sets the colors for the mode', async () => {
  const { phoneColorVars, desktopColorTokens } = await lib
  const p = { accent: 'blue', background: 'plain' }
  assert.equal(phoneColorVars(p, true)['--color-primary'], '#5C9DF0')
  assert.equal(phoneColorVars(p, true)['--color-surface-base'], '#000000')
  assert.equal(phoneColorVars(p, false)['--color-accent-faint'], '#2E69B31A')
  assert.deepEqual(desktopColorTokens(p, false), { accent: '#2E69B3', bg: '#FFFFFF', surface: '#F5F5F5', border: '#DDDDDD' })
  assert.deepEqual(desktopColorTokens({ background: 'cool' }, false), { accent: '#8A6219', bg: '#FFFFFF', surface: '#F2F5F8', border: '#DAE0E7' })
})

test('every main color can be read on its buttons and as text on every background', async () => {
  const { ACCENTS, BACKGROUNDS } = await lib
  const { contrast } = await import('../src/ui-shared/lib/colors.js')
  const ink = { dark: ['#1A1916', '#0E0D0C'], light: ['#FFFFFF'] }
  const pages = { dark: ['#0E0D0C', '#1A1916', '#252220'], light: ['#F7F5F0', '#FFFFFF', '#EFECE4', '#F6F4EE'] }
  for (const m of ['dark', 'light']) {
    for (const b of BACKGROUNDS) if (b[m]) pages[m].push(b[m].base, b[m].card, b[m].elevated)
    for (const a of ACCENTS) for (const c of [...ink[m], ...pages[m]]) assert.ok(contrast(a[m], c) >= 4.5, `${a.value} ${m} ${c}`)
  }
})

// The text colors, the red of errors and the edges of fields live in the CSS of
// the phone and in the token lists of the desktop.
test('texts, errors and field edges stand out on every background', async () => {
  const { BACKGROUNDS } = await lib
  const { contrast } = await import('../src/ui-shared/lib/colors.js')
  const read = f => require('node:fs').readFileSync(require('node:path').join(__dirname, '../src', f), 'utf8')
  const [dark, light] = read('ui/theme.js').split('data-theme="light"]')
  const css = (part, n) => part.match(new RegExp(`--color-${n}:(#[0-9A-F]{6})`))[1]
  const app = read('ui-desktop/App.jsx')
  const token = (list, n) => app.split(`const ${list} = {`)[1].match(new RegExp(`${n}: +'(#[0-9A-F]{6})'`))[1]
  for (const [m, part, list] of [['dark', dark, 'DARK_TOKENS'], ['light', light, 'LIGHT_TOKENS']]) {
    const pages = ['base', 'card', 'elevated'].map(n => css(part, 'surface-' + n)).concat(token(list, 'bg'), token(list, 'surface'),
      BACKGROUNDS.flatMap(b => b[m] ? [b[m].base, b[m].card, b[m].elevated] : []))
    for (const p of pages) {
      for (const n of ['text-primary', 'text-secondary', 'text-muted', 'error', 'warn', 'success']) assert.ok(contrast(css(part, n), p) >= 4.5, `${m} ${n} ${p}`)
      for (const n of ['text', 'muted', 'error', 'warn', 'success']) assert.ok(contrast(token(list, n), p) >= 4.5, `${list} ${n} ${p}`)
      assert.ok(contrast(css(part, 'edge'), p) >= 3 && contrast(token(list, 'edge'), p) >= 3, `${m} edge ${p}`)
    }
    for (const n of ['error', 'warn', 'success']) assert.ok(contrast(css(part, n), css(part, 'text-on-primary')) >= 4.5, `letters on ${n}, ${m}`)
  }
})
