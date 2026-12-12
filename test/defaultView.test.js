// TODO #194 - default startup view setting (Month, Week or Day).
// Pure lookup in src/ui-shared/lib/defaultView.js.
const test = require('node:test')
const assert = require('node:assert/strict')

test('#194: unset defaultView falls back to platform default', async () => {
  const { defaultStartupView } = await import('../src/ui-shared/lib/defaultView.js')
  assert.equal(defaultStartupView(null), 'month')
  assert.equal(defaultStartupView({}), 'month')
  assert.equal(defaultStartupView({}, 'day'), 'day')
  assert.equal(defaultStartupView({ defaultView: '' }, 'day'), 'day')
})

test('#194: valid saved defaultView is returned on both platforms', async () => {
  const { defaultStartupView } = await import('../src/ui-shared/lib/defaultView.js')
  assert.equal(defaultStartupView({ defaultView: 'month' }, 'day'), 'month')
  assert.equal(defaultStartupView({ defaultView: 'week' }, 'month'), 'week')
  assert.equal(defaultStartupView({ defaultView: 'day' }, 'month'), 'day')
})

test('#194: unknown defaultView or fallback safely falls back', async () => {
  const { defaultStartupView } = await import('../src/ui-shared/lib/defaultView.js')
  assert.equal(defaultStartupView({ defaultView: 'year' }, 'month'), 'month')
  assert.equal(defaultStartupView({ defaultView: 'agenda' }, 'day'), 'day')
  assert.equal(defaultStartupView({ defaultView: 'bogus' }, 'bogus'), 'month')
})
