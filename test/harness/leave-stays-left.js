// TODO #217: a calendar you left must not come back. The owner answers a leave by
// writing the member list, and that update can reach the leaving device while it
// is still deleting the calendar.
//
//   node test/harness/leave-stays-left.js      ROUNDS=<n>, 6 by default
//
// Without the fix some rounds bring it back, without its key.

const { createEngines } = require('./engines.js')
const ROUNDS = Number(process.env.ROUNDS || 6)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function main () {
  const E = await createEngines({ prefix: 'leave' })
  const { peers, launch, stop, check, until, finish } = E
  const call = (n, ...a) => peers[n].call(...a)
  const event = (id, group) => ({ id, title: id, date: '2026-12-22', allDay: false, start: '10:00', end: '11:00', groups: [group], invitees: [], color: '#5DBF8A', creatorId: 'tim', recurrence: 'none', updatedAt: Date.now() })
  const groups = async () => ((await call('member', 'listGroups')) ?? []).map(g => g.id)
  const events = async () => (await call('member', 'listEvents')) ?? []
  try {
    await launch('owner'); await launch('member')
    await call('owner', 'updateProfile', { name: 'Tim', onboardingComplete: true })
    await call('member', 'updateProfile', { name: 'Ana', onboardingComplete: true })
    const me = (await call('member', 'getProfile')).id
    const left = []
    let joined = 0
    for (let k = 0; k < ROUNDS; k++) {
      const { id } = await call('owner', 'createGroup', 'G' + k, { name: 'Tim', avatar: 'T' })
      const invite = await call('owner', 'getGroup', id)
      await call('member', 'putGroup', invite); await call('member', 'joinGroup', invite)
      for (let i = 0; i < 4; i++) await call('owner', 'putEvent:sync', id, event(`g${k}-${i}`, id))
      if (await until(async () => (await events()).filter(e => e.groups?.includes(id)).length === 4, 12000)) joined++
      // The calls App.jsx deleteGroup makes for a leave, with updates arriving.
      const g = await call('member', 'getGroup', id)
      const busy = (async () => { for (let i = 0; i < 6; i++) { await call('owner', 'putEvent:sync', id, event(`late${k}-${i}`, id)); await call('owner', 'putGroup:sync', await call('owner', 'getGroup', id)).catch(() => {}); await sleep(20) } })()
      await call('member', 'putGroup', { ...g, members: (g.members ?? []).filter(m => m.id !== me), updatedAt: Date.now() })
      await call('member', 'memberLeft:sync', id, me)
      await call('member', 'deleteGroup', id)
      await call('member', 'leaveGroup', id)
      await busy
      left.push(id)
    }
    check('joined every calendar first', joined === ROUNDS, joined + ' of ' + ROUNDS)
    await sleep(4000)
    const back = async () => { const now = await groups(); return left.filter(id => now.includes(id)).length }
    const stray = async () => (await events()).filter(e => e.groups?.some(id => left.includes(id))).length
    check('no calendar came back', await back() === 0, await back() + ' of ' + ROUNDS)
    check('none of their events either', await stray() === 0, await stray() + ' events')
    await stop('member'); await launch('member'); await sleep(4000)
    check('still so after a restart', await back() === 0 && await stray() === 0)
    // Joining again must work.
    const again = await call('owner', 'getGroup', left[0])
    await call('member', 'putGroup', again); await call('member', 'joinGroup', again)
    check('joining one again works', !!await until(async () => (await groups()).includes(left[0]), 5000))
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
