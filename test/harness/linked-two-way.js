// A user report: after linking desktop and iPhone, changes went from iPhone to
// desktop but not back. Pairs two real engines, then adds an event on each
// side and checks it reaches the other.
//
//   node test/harness/linked-two-way.js
const { createEngines } = require('./engines.js')

async function main () {
  const E = await createEngines({ prefix: 'link2way' })
  const { peers, launch, check, until, finish } = E
  try {
    await launch('A'); await launch('B')
    const A = peers.A, B = peers.B
    await A.call('updateProfile', { name: 'Primary', onboardingComplete: true })
    await A.call('enablePersonalSync')
    const snap = await A.call('startPairing')
    await B.call('consumePairLink', snap.url)
    check('B paired', !!await until(async () => { const l = await B.call('listLinkedDevices').catch(() => null); return Array.isArray(l) && l.length >= 2 }, 120000))
    check('B can write', !!await until(async () => (await B.call('getPersonalSyncStatus'))?.writable, 120000))
    const ev = (id, title) => ({ id, title, date: '2026-12-22', allDay: false, start: '10:00', end: '11:00', groups: [], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none' })
    await A.call('putEvent', ev('ev-from-a', 'From A'))
    await B.call('putEvent', ev('ev-from-b', 'From B'))
    const has = (p, id) => until(async () => ((await p.call('listEvents')) ?? []).some(e => e.id === id), 60000)
    check('event made on the primary reaches the secondary', !!await has(B, 'ev-from-a'))
    check('event made on the secondary reaches the primary', !!await has(A, 'ev-from-b'))
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
