// TODO #214, #215: what a new member adds right after joining must reach the
// others, and every join must get write access without a reconnect.
//
//   node test/harness/join-then-add.js      ROUNDS=<n>, 5 by default
//
// Each round a new device joins, and at once adds two events, moves one to
// another day, deletes a third and answers an event of the owner's. In every
// second round the owner is offline until that is done and the new device has
// restarted, so access is sure to be missing. OFFLINE=0 turns that off.

const fs = require('fs')
const { createEngines } = require('./engines.js')
const ROUNDS = Number(process.env.ROUNDS || 5)

async function main () {
  const { peers, launch, stop, check, until, finish } = await createEngines({ prefix: 'joinadd' })
  const call = (n, ...a) => peers[n].call(...a)
  const event = (id, group, date = '2026-12-22') => ({ id, title: id, date, allDay: false, start: '10:00', end: '11:00', groups: [group], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none', updatedAt: Date.now() })
  try {
    await launch('owner')
    await call('owner', 'updateProfile', { name: 'Olga', onboardingComplete: true })
    let access = 0, all = 0, told = 0
    const ownerLog = () => fs.readFileSync(peers.owner.dir + '.log', 'utf8')
    for (let k = 0; k < ROUNDS; k++) {
      const n = 'new' + k
      const { id } = await call('owner', 'createGroup', 'G' + k, { name: 'Olga', avatar: 'O' })
      await call('owner', 'putEvent:sync', id, event('party' + k, id))
      await launch(n)
      await call(n, 'updateProfile', { name: 'N' + k, onboardingComplete: true })
      const me = (await call(n, 'getProfile')).id
      const full = await call('owner', 'getGroup', id)
      const logged = ownerLog().length
      const offline = process.env.OFFLINE !== '0' && k % 2 === 0
      if (offline) await stop('owner')
      await call(n, 'putGroup', full); 
      // Not awaited: a save can come before the calendar has opened.
      const joined = call(n, 'joinGroup', full)
      const add = async e => { await call(n, 'putEvent', e); await call(n, 'putEvent:sync', id, e).catch(() => {}) }
      await add(event(`a${k}`, id)); await add(event(`b${k}`, id)); await add(event(`c${k}`, id))
      await add({ ...event(`b${k}`, id, '2026-12-24'), _prevDate: '2026-12-22' })
      await call(n, 'deleteEvent:sync', id, `c${k}`, '2026-12-22', 'N', me).catch(() => {})
      await joined
      await call(n, 'putRsvp', 'party' + k, me, 'yes', [id])
      if (offline) { await stop(n); await launch(n); await launch('owner') }
      const t0 = Date.now()
      // A later event shows that access has arrived.
      const tryLate = () => until(async () => { await call(n, 'putEvent:sync', id, event(`late${k}`, id)); return (await call('owner', 'listEvents')).some(e => e.id === `late${k}`) }, 40000, 1000)
      let late = await tryLate()
      // Two engines sometimes never meet on the local DHT. Without the owner's
      // event that is what happened, so reconnect. With it, access is missing.
      for (let i = 0; !late && i < 2 && !(await call(n, 'listEvents')).some(e => e.id === 'party' + k); i++) {
        console.log(`round ${k}: never connected, restarting the new device`)
        await stop(n); await launch(n); late = await tryLate()
      }
      if (late) access++
      const got = async () => (await call('owner', 'listEvents')).filter(e => e.groups?.includes(id)).map(e => e.id + '@' + e.date.slice(8)).sort().join(' ')
      const want = `a${k}@22 b${k}@24 late${k}@22 party${k}@22`
      const rsvp = async () => JSON.stringify(await call('owner', 'listRsvps', 'party' + k).catch(() => null) ?? null).includes(me)
      const ok = late && await until(async () => await got() === want && await rsvp(), 6000, 500)
      if (ok) all++
      if (offline && new RegExp(`\\[notify\\].*removed `).test(ownerLog().slice(logged))) told++
      console.log(`round ${k}${offline ? ' (owner offline)' : ''}: access ${late ? ((Date.now() - t0) / 1000).toFixed(0) + ' s' : 'NEVER'} | ${await got()} | rsvp ${await rsvp()}`)
      await stop(n)
    }
    check('every join got write access', access === ROUNDS, access + ' of ' + ROUNDS)
    check('everything added right after joining arrived', all === ROUNDS, all + ' of ' + ROUNDS)
    check('nobody is told about an event that was never sent', told === 0, told + ' times')
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
