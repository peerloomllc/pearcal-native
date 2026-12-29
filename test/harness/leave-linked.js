// TODO #229: leaving a calendar on one device leaves it on every linked device.
//
//   node test/harness/leave-linked.js            all cases, side by side
//   CASE=on      the linked device is running
//   CASE=off     it was off, and starts before the device the person left on
//   CASE=rejoin  left, then joined again with a new invite
//   CASE=old     the linked device runs PEARCAL_OLD_BARE and is then updated
//   CASE=away    the linked device missed enough to be fast-forwarded

const { spawn } = require('child_process')
const { createEngines } = require('./engines.js')
const CASES = ['on', 'off', 'rejoin', 'away', ...(process.env.PEARCAL_OLD_BARE ? ['old'] : [])]
const OLD = { PEARCAL_E2E_BARE: process.env.PEARCAL_OLD_BARE }
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function run (kind) {
  const { peers, launch, stop, check: note, until, finish } = await createEngines({ prefix: 'leave-' + kind })
  const check = (label, ok, detail) => note(kind + ': ' + label, ok, detail)
  const call = (n, ...a) => peers[n].call(...a)
  const second = kind === 'old' ? OLD : {}
  const names = async (n, id) => ((await call(n, 'getGroup', id))?.members ?? []).map(m => m.name).sort().join(',')
  const has = async (n, id) => !!(await call(n, 'getGroup', id))
  try {
    await launch('owner'); await call('owner', 'updateProfile', { name: 'Olga', onboardingComplete: true })
    await launch('ben', second); await call('ben', 'updateProfile', { name: 'Ben', onboardingComplete: true })
    await call('ben', 'enablePersonalSync')
    // An old device can only link to a store from before encryption.
    if (kind === 'old') { await stop('ben'); await launch('ben') }
    await launch('desk', second)
    let linked = false
    for (let i = 0; i < 4 && !linked; i++) {
      const { url } = await call('ben', 'startPairing')
      linked = await Promise.race([call('desk', 'consumePairLink', url).then(() => true, () => false), sleep(12000)])
      if (!linked) { await stop('desk'); await launch('desk', second) }
    }
    const { id } = await call('owner', 'createGroup', 'G', { name: 'Olga', avatar: 'O' })
    const full = await call('owner', 'getGroup', id)
    const join = async () => { const g = { ...full, joinedAt: Date.now() }; await call('ben', 'putGroup', g); await call('ben', 'joinGroup', g) }
    await join()
    check('linked, both have it', !!linked && !!await until(async () => await names('owner', id) === 'Ben,Olga' && await names('desk', id) === 'Ben,Olga', 40000, 500), await names('desk', id))
    await sleep(2000)
    const me = await call('ben', 'getProfile')
    if (kind === 'off' || kind === 'away') await stop('desk')
    // The steps of the leave button (src/ui/App.jsx deleteGroup).
    const g = await call('ben', 'getGroup', id)
    await call('ben', 'putGroup', { ...g, members: g.members.filter(m => m.id !== me.id) })
    await call('ben', 'memberLeft:sync', id, me.id); await call('ben', 'deleteGroup', id); await call('ben', 'leaveGroup', id)
    if (kind === 'away') {
      for (let i = 0; i < 40; i++) await call('ben', 'putEvent', { id: 'p' + i, title: 'p' + i, date: '2026-12-23', allDay: true, groups: [], invitees: [], color: '#5DBF8A', creatorId: me.id, recurrence: 'none', updatedAt: Date.now() })
      await sleep(4000); await launch('desk')
    }
    if (kind === 'off') {
      // The linked device opens while the person's other device is off.
      await stop('ben'); await launch('desk'); await sleep(6000); await launch('ben')
    }
    if (kind === 'old') {
      // Some records have lost their joinedAt. 1.0.65 then writes the row again with the current time.
      if (process.env.NO_DATE !== '0') await call('desk', 'putGroup', { ...await call('desk', 'getGroup', id), joinedAt: undefined })
      await sleep(8000); await stop('desk'); await launch('desk', OLD); await sleep(8000)
      check('not back on the device they left on', !await has('ben', id))
      await stop('desk'); await launch('desk')
    }
    const gone = async () => !await has('ben', id) && !await has('desk', id) && await names('owner', id) === 'Olga'
    check('gone everywhere', !!await until(gone, 30000, 500), 'owner sees ' + await names('owner', id) + ', desk ' + await has('desk', id) + ', phone ' + await has('ben', id))
    await stop('desk'); await stop('ben'); await launch('desk'); await launch('ben'); await sleep(13000)
    check('still gone after restarts', await gone(), 'owner sees ' + await names('owner', id) + ', desk ' + await has('desk', id) + ', phone ' + await has('ben', id))
    if (kind === 'rejoin') {
      await join()
      const back = async () => await names('owner', id) === 'Ben,Olga' && await names('ben', id) === 'Ben,Olga' && await names('desk', id) === 'Ben,Olga'
      check('joined again: back on both', !!await until(back, 35000, 500), 'owner sees ' + await names('owner', id) + ', phone ' + await names('ben', id) + ', desk ' + await names('desk', id))
    }
  } catch (e) {
    check('ran to the end', false, e.message)
  } finally { await finish() }
}

if (process.env.CASE) run(process.env.CASE).catch(e => { console.error(e); process.exit(1) })
else {
  Promise.all(CASES.map(c => new Promise(resolve => {
    let out = ''
    const p = spawn(process.execPath, [__filename], { env: { ...process.env, CASE: c }, stdio: ['ignore', 'pipe', 'inherit'] })
    p.stdout.on('data', d => { out += d })
    p.on('exit', () => { process.stdout.write(out); resolve(/^PASS/m.test(out) && !/^FAIL/m.test(out)) })
  }))).then(r => process.exit(r.every(Boolean) ? 0 : 1))
}
