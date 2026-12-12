// TODO #196 - Auto (follow system), Dark or Light theme preference.
const test = require('node:test')
const assert = require('node:assert/strict')

test('#196: themeModeFromProfile preserves legacy boolean dark preference', async () => {
  const { themeModeFromProfile } = await import('../src/ui-shared/lib/themeMode.js')
  assert.equal(themeModeFromProfile(null), 'dark')
  assert.equal(themeModeFromProfile({}), 'dark')
  assert.equal(themeModeFromProfile({ dark: true }), 'dark')
  assert.equal(themeModeFromProfile({ dark: false }), 'light')
})

test('#196: themeModeFromProfile prefers explicit themeMode over legacy dark', async () => {
  const { themeModeFromProfile } = await import('../src/ui-shared/lib/themeMode.js')
  assert.equal(themeModeFromProfile({ themeMode: 'auto', dark: false }), 'auto')
  assert.equal(themeModeFromProfile({ themeMode: 'light', dark: true }), 'light')
  assert.equal(themeModeFromProfile({ themeMode: 'dark', dark: false }), 'dark')
  assert.equal(themeModeFromProfile({ themeMode: 'bogus', dark: false }), 'light')
  assert.equal(themeModeFromProfile({ themeMode: 'bogus', dark: true }), 'dark')
})

test('#196: resolveIsDark follows system in auto mode and stays pinned otherwise', async () => {
  const { resolveIsDark } = await import('../src/ui-shared/lib/themeMode.js')
  assert.equal(resolveIsDark('auto', true), true)
  assert.equal(resolveIsDark('auto', false), false)
  assert.equal(resolveIsDark('dark', false), true)
  assert.equal(resolveIsDark('dark', true), true)
  assert.equal(resolveIsDark('light', true), false)
  assert.equal(resolveIsDark('light', false), false)
})
