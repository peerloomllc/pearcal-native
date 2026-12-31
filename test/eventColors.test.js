// Desktop events were saved without a color and drawn without a color line.
const test = require('node:test')
const assert = require('node:assert/strict')

test('an event without a color gets the default one', async () => {
  const { eventColors, DEFAULT_EVENT_COLOR } = await import('../src/ui-shared/lib/colors.js')
  assert.deepEqual(eventColors({ color: '' }), [DEFAULT_EVENT_COLOR])
  assert.deepEqual(eventColors({ color: '#111111' }), ['#111111'])
  assert.deepEqual(eventColors({ color: '', colors: ['#111111', '#222222'] }), ['#111111', '#222222'])
})

test('with one shared calendar, only its own events get member colors', async () => {
  const { derivedEventColors, memberColorIndexed } = await import('../src/ui-shared/lib/colors.js')
  const g = { id: 'g1', members: [{ id: 'a' }, { id: 'b' }] }
  assert.deepEqual(derivedEventColors({ creatorId: 'b', groups: ['g1'], color: '#111111' }, [g]), [memberColorIndexed(g, 'b')])
  assert.deepEqual(derivedEventColors({ creatorId: 'b', groups: [], color: '#111111' }, [g]), ['#111111'])
  assert.deepEqual(derivedEventColors({ creatorId: 'web-calendar', groups: [], color: '#222222' }, [g]), ['#222222'])
})

test('the name of an event can be read on every color', async () => {
  const { inkOn, nameBarStyle, contrast, MEMBER_PALETTE } = await import('../src/ui-shared/lib/colors.js')
  const { readFileSync, readdirSync } = require('node:fs')
  const src = require('node:path').join(__dirname, '../src')
  const files = readdirSync(src, { recursive: true }).filter(f => /\.(js|jsx)$/.test(f) && !/bundle/.test(f))
  const all = new Set(MEMBER_PALETTE)
  for (const f of files) for (const [hex] of readFileSync(src + '/' + f, 'utf8').matchAll(/#[0-9A-Fa-f]{6}\b/g)) all.add(hex)
  // Colors people pick themselves: a web of 16 steps through all of them.
  for (let r = 0; r < 256; r += 17) for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 17) all.add('#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join(''))
  assert.ok(all.size > 4096)
  for (const c of all) {
    assert.ok(contrast(inkOn(c), c) >= 4.5, c)
    assert.deepEqual(nameBarStyle([c], '#FFFFFF', '#1A1916'), { background: c, color: inkOn(c) })
  }
  assert.equal(inkOn('#fff'), '#000000')
  assert.equal(inkOn(undefined), inkOn('#6C9BF5'))
})

test('a flag without one color for the letters becomes a stripe', async () => {
  const { nameBarStyle } = await import('../src/ui-shared/lib/colors.js')
  assert.equal(nameBarStyle(['#BC002D', '#FFFFFF'], '#EEEEEE', '#111111').color, '#111111')
  assert.equal(nameBarStyle(['#BC002D', '#FFFFFF'], '#EEEEEE', '#111111').backgroundColor, '#EEEEEE')
  assert.match(nameBarStyle(['#5DBF8A', '#6C9BF5'], '#EEEEEE', '#111111').background, /^linear-gradient/)
})
