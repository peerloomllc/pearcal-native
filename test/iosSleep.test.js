const { test } = require('node:test')
const assert = require('node:assert')
const EventEmitter = require('node:events')
const { sleepWithApp } = require('../src/iosSleep')

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function setup ({ slowMs = 0 } = {}) {
  const log = []
  const bare = new EventEmitter()
  bare.idle = () => log.push('idle')
  const swarm = {
    async suspend () { await wait(slowMs); log.push('suspend') },
    async resume () { log.push('resume') },
  }
  const sleeper = sleepWithApp(bare, () => swarm, { closeAfterMs: 20 })
  return { bare, log, sleeper }
}

test('iosSleep: closes the connections, idles, and opens them again on return', async () => {
  const { bare, log } = setup()
  bare.emit('suspend')
  await wait(60)
  assert.deepEqual(log, ['suspend', 'idle'])
  bare.emit('resume')
  await wait(10)
  assert.deepEqual(log, ['suspend', 'idle', 'resume'])
})

test('iosSleep: a quick return leaves the connections alone', async () => {
  const { bare, log } = setup()
  bare.emit('suspend')
  await wait(5)
  bare.emit('resume')
  await wait(60)
  assert.deepEqual(log.filter((x) => x !== 'resume'), [])
})

test('iosSleep: returning while it is still closing opens again and never idles', async () => {
  const { bare, log } = setup({ slowMs: 40 })
  bare.emit('suspend')
  await wait(30)
  bare.emit('resume')
  await wait(80)
  assert.deepEqual(log, ['suspend', 'resume'])
})

test('iosSleep: idles even when there is no swarm yet or closing fails', async () => {
  for (const swarm of [null, { suspend: async () => { throw new Error('x') } }]) {
    const bare = new EventEmitter(); let idled = 0; bare.idle = () => idled++
    sleepWithApp(bare, () => swarm, { closeAfterMs: 1 })
    bare.emit('suspend')
    await wait(30)
    assert.equal(idled, 1)
  }
})

test('iosSleep: says when the connections are open again, and nothing if they never closed', async () => {
  const { bare, log, sleeper } = setup({ slowMs: 10 })
  assert.equal(sleeper.settled(), null)
  bare.emit('suspend')
  await wait(60)
  bare.emit('resume')
  await sleeper.settled()
  assert.deepEqual(log, ['suspend', 'idle', 'resume'])
})
