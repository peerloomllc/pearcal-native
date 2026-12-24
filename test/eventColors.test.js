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
