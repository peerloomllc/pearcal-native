// TODO #216: a device far behind on a calendar is fast-forwarded by Autobase,
// which skips apply(). Its events must still reach the local list.
//
//   node test/harness/fast-forward-events.js            join, away and kill
//   CASE=join  someone joins a calendar that already has events
//   CASE=away  a member was off while events were added, changed and deleted
//   CASE=kill  as away, and the app is killed the moment it is fast-forwarded
//   CASE=heal  as away, on the older version, which misses the events. After
//              updating they must appear. Needs PEARCAL_OLD_BARE=<src/bare.js
//              from before the fix>
//
// N=<events>, 24 by default. Under about 10 there is no fast-forward. The last
// line says whether one happened: a pass without one proves nothing.

const fs = require('fs')
const { createEngines } = require('./engines.js')
const N = Number(process.env.N || 24)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function run (kind) {
  const E = await createEngines({ prefix: 'ff-' + kind })
  const { peers, launch, stop, check, until, finish } = E
  const event = (id, group, title = id) => ({ id, title, date: '2026-12-22', allDay: false, start: '10:00', end: '11:00', groups: [group], invitees: [], color: '#5DBF8A', creatorId: 'tim', recurrence: 'none', updatedAt: Date.now() })
  const list = async (re) => ((await peers.member.call('listEvents')) ?? []).filter(e => re.test(e.id))
  const added = async () => (await list(/^e\d/)).length
  const add = async (group) => {
    for (let i = 0; i < N; i++) { await peers.owner.call('putEvent:sync', group, event('e' + i, group)); await sleep(50) }
    await sleep(4000)
  }
  const join = async (name, id) => {
    const group = await peers.owner.call('getGroup', id)
    await peers[name].call('putGroup', group); await peers[name].call('joinGroup', group)
  }
  try {
    const before = kind === 'heal' ? { PEARCAL_E2E_BARE: process.env.PEARCAL_OLD_BARE } : {}
    const start = async (name, person, env) => {
      await launch(name, env)
      await peers[name].call('updateProfile', { name: person, onboardingComplete: true })
    }
    await start('owner', 'Tim')
    const { id } = await peers.owner.call('createGroup', 'Family', { name: 'Tim', avatar: 'T' })

    if (kind === 'join') {
      // Someone else is in it already, as in a real calendar.
      await start('other', 'Bo')
      await join('other', id)
      await sleep(3000)
      await add(id)
      await start('member', 'Ana')
      await join('member', id)
      check('join: has every event', !!await until(async () => await added() === N, 25000), await added() + ' of ' + N)
      await stop('member'); await launch('member')
      check('join: still has them after a restart', !!await until(async () => await added() === N, 5000))
      return
    }

    await start('member', 'Ana', before)
    await join('member', id)
    for (let i = 0; i < 4; i++) await peers.owner.call('putEvent:sync', id, event('old' + i, id))
    check(kind + ': has the first events', !!await until(async () => (await list(/^old/)).length === 4, 30000))
    await sleep(3000)
    await stop('member')
    await peers.owner.call('putEvent:sync', id, event('old1', id, 'changed'))
    await peers.owner.call('deleteEvent:sync', id, 'old2', '2026-12-22', 'Tim', 'tim', null, 'old2')
    await add(id)
    if (kind === 'heal') {
      await launch('member', before)
      await sleep(12000)
      check('heal: the older version missed events', await added() < N, N - await added() + ' missed')
      await stop('member')
    }
    if (kind === 'kill') {
      launch('member').catch(() => {})
      const { proc, dir } = peers.member
      while (!fs.readFileSync(dir + '.log', 'utf8').includes('[catchup] fast-forwarded')) await sleep(5)
      const exited = new Promise(resolve => proc.once('exit', resolve))
      proc.kill('SIGKILL')
      await exited
    }
    await launch('member')
    check(kind + ': gets the events added meanwhile', !!await until(async () => await added() === N, 25000), await added() + ' of ' + N)
    check(kind + ': the changed event changes', !!await until(async () => (await list(/^old1$/))[0]?.title === 'changed', 5000))
    check(kind + ': the others stay', (await list(/^old[03]$/)).length === 2)
    // An update cannot tell a missed delete from an event still to be sent.
    if (kind !== 'heal') check(kind + ': the deleted event goes', !!await until(async () => !(await list(/^old2$/)).length, 10000))
  } finally {
    const log = fs.readFileSync(peers.member.dir + '.log', 'utf8')
    console.log(`${kind}: fast-forwarded ${log.split('[catchup] fast-forwarded').length - 1} time(s)`)
    await finish()
  }
}

if (process.env.CASE) run(process.env.CASE).catch(e => { console.error(e); process.exit(1) })
else {
  // finish() ends the process, so each case gets its own.
  const { spawnSync } = require('child_process')
  const failed = ['join', 'away', 'kill'].filter(c => spawnSync(process.execPath, [__filename], { stdio: 'inherit', env: { ...process.env, CASE: c } }).status !== 0)
  process.exit(failed.length ? 1 : 0)
}
