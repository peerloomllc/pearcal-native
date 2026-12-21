// The user report behind linked-two-way.js, reproduced: pairing stops after
// the new device joined but before the first device gave it write access
// (the first device's app was closed or backgrounded at that moment). The new
// device must ask again and get write access once the first device is back
// (TODO #209). The first device starts on a copy of bare.js that drops the
// grant: the run writes it to src/.bare-nogrant.tmp.js and deletes it after.
//
//   node test/harness/linked-half-paired.js
const path = require('path')
const { createEngines } = require('./engines.js')

const fs = require('fs')
const NOGRANT = path.resolve(__dirname, '../../src/.bare-nogrant.tmp.js')

async function main () {
  const src = fs.readFileSync(path.resolve(__dirname, '../../src/bare.js'), 'utf8')
  const hook = 'async function _handlePairPersonalWriter (parsed, replySend) {\n'
  if (!src.includes(hook)) throw new Error('grant handler not found')
  // Also ignore the new request, as an older first device would.
  const hook2 = 'async function _handlePersonalWriterRequest (parsed) {\n'
  if (!src.includes(hook2)) throw new Error('request handler not found')
  fs.writeFileSync(NOGRANT, src.replace(hook, hook + "  if (process.env.PC_DROP_GRANT) return\n").replace(hook2, hook2 + "  if (process.env.PC_DROP_GRANT) return\n"))
  const E = await createEngines({ prefix: 'halfpair' })
  const { peers, launch, stop, check, until, finish } = E
  try {
    await launch('A', { PEARCAL_E2E_BARE: NOGRANT, PC_DROP_GRANT: '1' })
    await launch('B')
    await peers.A.call('updateProfile', { name: 'Phone', onboardingComplete: true })
    await peers.A.call('enablePersonalSync')
    const snap = await peers.A.call('startPairing')
    let pairDone = null
    peers.B.call('consumePairLink', snap.url).then(r => { pairDone = r }, e => console.log('pair error: ' + e.message))
    check('new device joined the shared log', !!await until(async () => (await peers.B.call('getPersonalSyncStatus'))?.enabled, 60000))
    const list = await peers.B.call('listLinkedDevices').catch(() => [])
    console.log('new device lists ' + (list?.length ?? 0) + ' linked devices')

    // First device comes back with the normal app.
    await stop('A')
    await launch('A')
    const ev = (id) => ({ id, title: id, date: '2026-12-22', allDay: false, start: '10:00', end: '11:00', groups: [], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none' })
    await peers.A.call('putEvent', ev('from-phone'))
    await peers.B.call('putEvent', ev('from-desktop'))
    const has = (p, id, ms) => until(async () => ((await p.call('listEvents')) ?? []).some(e => e.id === id), ms)
    check('phone event reaches the new device', !!await has(peers.B, 'from-phone', 60000))
    check('new device becomes writable without pairing again', !!await until(async () => (await peers.B.call('getPersonalSyncStatus'))?.writable, 60000))
    check('pairing finishes on the new device', !!await until(async () => pairDone?.ok, 30000))
    check('its earlier event reaches the phone', !!await has(peers.A, 'from-desktop', 60000))
    await peers.B.call('putEvent', ev('after-fix'))
    check('a new event from it reaches the phone', !!await has(peers.A, 'after-fix', 60000))
  } finally { await finish(); fs.rmSync(NOGRANT, { force: true }) }
}
main().catch(e => { console.error(e); process.exit(1) })
