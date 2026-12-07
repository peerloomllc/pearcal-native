// GitHub #412 - new events start in the default group from Settings.
// Pure lookup in src/ui-shared/lib/defaultGroup.js. (feature/default-group)
const test = require('node:test')
const assert = require('node:assert/strict')

const groups = [{ id: 'g1' }, { id: 'g2' }]

test('#412: no default set means a personal event', async () => {
  const { defaultGroupsFor } = await import('../src/ui-shared/lib/defaultGroup.js')
  assert.deepEqual(defaultGroupsFor({}, groups), [])
  assert.deepEqual(defaultGroupsFor(null, groups), [])
  assert.deepEqual(defaultGroupsFor({ defaultGroupId: '' }, groups), [])
})

test('#412: a set default puts the new event in that group', async () => {
  const { defaultGroupsFor } = await import('../src/ui-shared/lib/defaultGroup.js')
  assert.deepEqual(defaultGroupsFor({ defaultGroupId: 'g2' }, groups), ['g2'])
})

test('#412: a default group that was left or deleted is ignored', async () => {
  const { defaultGroupsFor } = await import('../src/ui-shared/lib/defaultGroup.js')
  assert.deepEqual(defaultGroupsFor({ defaultGroupId: 'gone' }, groups), [])
  assert.deepEqual(defaultGroupsFor({ defaultGroupId: 'g1' }, undefined), [])
})
