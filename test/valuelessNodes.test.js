const test = require('node:test')
const assert = require('node:assert')
const path = require('path')
const b4a = require('b4a')
const Corestore = require('corestore')
const Autobase = require('autobase')
const Hyperbee = require('hyperbee')
const { tmpDir } = require('./helpers/tmpdir.js')

// Autobase writes nodes that carry no value (acks), so every shared calendar
// holds some. autobase, hypercore and hyperschema have to move together: with
// autobase 7.25.1 next to hypercore 11.43.2 or hyperschema 1.26 a new encrypted
// calendar fails on its first writes.

function openBase (store) {
  return new Autobase(store, null, {
    valueEncoding: 'json',
    encryptionKey: b4a.alloc(32, 7),
    open: s => new Hyperbee(s.get('view'), { keyEncoding: 'utf-8', valueEncoding: 'json' }),
    apply: async (nodes, view) => {
      for (const { value } of nodes) if (value) await view.put(value.key, value.value)
    },
  })
}

test('an encrypted calendar holding nodes with no value reopens and stays writable', async () => {
  const dir = path.join(tmpDir('valueless-'), 's')
  let store = new Corestore(dir)
  let base = openBase(store)
  await base.append({ key: 'a', value: 1 })
  await base.append(null)
  await base.append({ key: 'b', value: 2 })
  await base.append(null)
  await base.close()
  await store.close()

  store = new Corestore(dir)
  base = openBase(store)
  await base.update()
  assert.equal(base.local.length, 4)
  assert.equal((await base.view.get('a'))?.value, 1)
  assert.equal((await base.view.get('b'))?.value, 2)
  const node = await base.local.get(1)
  assert.equal(node.node.value === null, true)
  await base.append({ key: 'c', value: 3 })
  assert.equal((await base.view.get('c'))?.value, 3)
  await base.close()
  await store.close()
})
