// A linked device keeps every shared calendar, also when its calendar list is read
// before a calendar's own record has arrived (TODO #297). Reads the list of the
// new device 20 times a second: while it links, for a calendar made later, and
// after a restart.
//
//   node test/harness/linked-calendar-stays.js
//   ROUNDS=2 node test/harness/linked-calendar-stays.js
const { createEngines } = require('./engines.js')
const ROUNDS = Number(process.env.ROUNDS || 4)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function round (E, n) {
  const { peers, launch, stop, until } = E
  const [A, B] = ['A' + n, 'B' + n]
  const check = (label, ok, detail) => E.check('round ' + n + ': ' + label, ok, detail)
  let reading = true
  const names = async () => ((await peers[B].call('listGroups').catch(() => null)) ?? []).map(g => g.name || '(no name)').sort()
  const nameless = []
  const loop = async () => { while (reading) { for (const g of await names()) if (g === '(no name)') nameless.push(g); await sleep(50) } }
  try {
    await launch(A); await launch(B)
    await peers[A].call('updateProfile', { name: 'Ana', onboardingComplete: true })
    const made = ['Family', 'Work', 'Club']
    for (const name of made) await peers[A].call('createGroup', name, { name: 'Ana', avatar: 'A' })
    await peers[A].call('enablePersonalSync')
    const reader = loop()
    const { url } = await peers[A].call('startPairing')
    await peers[B].call('consumePairLink', url)
    const all = want => until(async () => (await names()).join() === [...want].sort().join(), 30000, 100)
    const t = Date.now(); const ok = await all(made)
    check('every calendar is on the new device', !!ok, (await names()).join() + ' after ' + (Date.now() - t) + ' ms')
    made.push('Later'); await peers[A].call('createGroup', 'Later', { name: 'Ana', avatar: 'A' })
    const t2 = Date.now(); const ok2 = await all(made)
    check('a calendar made later too', !!ok2, (await names()).join() + ' after ' + (Date.now() - t2) + ' ms')
    reading = false; await reader; await sleep(2000)
    await stop(B); await launch(B); await sleep(3000)
    check('all of them after a restart', !!await all(made), (await names()).join())
    check('and still on the first device', (await peers[A].call('listGroups')).length === made.length)
    check('none was ever listed without a name', nameless.length === 0, String(nameless.length))
  } finally { reading = false }
}
async function main () {
  const E = await createEngines({ prefix: 'calstays' })
  try { await Promise.all(Array.from({ length: ROUNDS }, (_, i) => round(E, i + 1))) } finally { await E.finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
