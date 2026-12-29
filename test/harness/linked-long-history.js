// TODO #233: a linked device that is stuck one-way (#210) and has a long
// history. Retention clears old blocks, which the #210 repair needed.
//
//   PEARCAL_OLD_BARE=<1.0.63 checkout>/src/bare.js node test/harness/linked-long-history.js
//
//   CASE=repair  the other device kept the history: it heals by itself
//   CASE=lost    both cleared it: Start linking over, then link again
//   CASE=late    a device linked, and a person joining a shared calendar, after
//                cleanup ran (it must keep this device's own log, TODO #255)
//   CASE=healthy two normally linked devices still get their old blocks cleared
//
// PEARCAL_OTHER_BARE runs the other device on a released version until it has to
// start over (lost). PEARCAL_DESK_BARE is what the stuck device updates to: 1.0.66
// or later, which can copy a fast-forwarded personal base.

const fs = require('fs')
const path = require('path')
const { createEngines } = require('./engines.js')
const { PEARCAL_OLD_BARE: OLD, PEARCAL_OTHER_BARE: OTHER, PEARCAL_DESK_BARE: DESK } = process.env
const CASE = process.env.CASE || 'repair'
const N = Number(process.env.N || 400)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const on = bare => bare ? { PEARCAL_E2E_BARE: bare } : {}

async function main () {
  const E = await createEngines({ prefix: 'longhist-' + CASE })
  const { peers, launch, stop, check, until, finish } = E
  const env = { phone: CASE === 'lost' ? on(OTHER || OLD) : {}, desk: CASE === 'healthy' || CASE === 'late' ? {} : on(OLD) }
  const date = '2026-12-22'
  const ev = id => ({ id, title: id, date, allDay: false, start: '10:00', end: '11:00', groups: [], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none', updatedAt: Date.now() })
  const ids = async n => new Set(((await peers[n].call('listEvents')) ?? []).map(e => e.id))
  const has = (n, id, ms = 30000) => until(async () => (await ids(n)).has(id), ms)
  const start = n => launch(n, env[n])
  const restart = async n => { await stop(n); await start(n) }
  const cleared = () => (fs.readFileSync(path.join(E.root, 'phone.log'), 'utf8').match(/sweep done: (\d+)/g) ?? []).map(m => +m.split(' ')[2])
  async function link () {
    for (let i = 0; i < 4; i++) {
      const { url } = await peers.phone.call('startPairing')
      if (await Promise.race([peers.desk.call('consumePairLink', url).then(() => true, () => false), sleep(20000).then(() => false)])) return true
      await restart('desk')
    }
    return false
  }
  async function bothWays (tag, ms) {
    await peers.phone.call('putEvent', ev(tag + '-phone')); await peers.desk.call('putEvent', ev(tag + '-desk'))
    const [down, up] = await Promise.all([has('desk', tag + '-phone', ms), has('phone', tag + '-desk', ms)])
    check(tag + ': event reaches the desk', !!down); check(tag + ': event reaches the phone', !!up)
  }
  async function late () {
    await start('phone')
    await peers.phone.call('updateProfile', { name: 'Phone', onboardingComplete: true })
    await peers.phone.call('enablePersonalSync')
    const { id } = await peers.phone.call('createGroup', 'Family', { name: 'Phone', avatar: 'P' })
    for (let i = 0; i < N; i++) {
      await peers.phone.call('putEvent', ev('h' + i))
      await peers.phone.call('putEvent:sync', id, { ...ev('g' + i), groups: [id] })
    }
    await restart('phone'); await sleep(22000)
    await start('desk'); await start('friend')
    for (const n of ['desk', 'friend']) await peers[n].call('updateProfile', { name: n, onboardingComplete: true })
    check('linked', await link())
    const group = await peers.phone.call('getGroup', id)
    await peers.friend.call('putGroup', group); await peers.friend.call('joinGroup', group)
    const count = async (n, letter) => [...await ids(n)].filter(x => x[0] === letter).length
    check('the linked device has every event', !!await until(async () => await count('desk', 'h') === N, 60000), await count('desk', 'h') + ' of ' + N)
    check('the new member has every event', !!await until(async () => await count('friend', 'g') === N, 60000), await count('friend', 'g') + ' of ' + N)
    await bothWays('late')
  }
  try {
    if (CASE === 'late') return await late()
    await launch('phone', CASE === 'repair' ? on(OLD) : env.phone); await start('desk')
    await peers.phone.call('updateProfile', { name: 'Phone', onboardingComplete: true })
    await peers.phone.call('enablePersonalSync')
    // An old device can only link to a store from before encryption.
    if (CASE === 'repair') await restart('phone')
    await peers.desk.call('updateProfile', { name: 'Desk', onboardingComplete: true })
    if (CASE !== 'healthy') {
      await peers.desk.call('enablePersonalSync')
      await peers.desk.call('startPairing'); await peers.desk.call('cancelPairing')
    }
    await until(async () => { await peers.phone.call('setDeviceNickname', 'My phone').catch(() => {}); return (await peers.phone.call('listLinkedDevices')).some(d => d.nickname === 'My phone') }, 20000)
    check('linked', await link())
    await restart('desk')
    if (CASE !== 'healthy') {
      await peers.phone.call('putEvent', ev('missed'))
      check('stuck: nothing reaches the desk', !await has('desk', 'missed', 8000))
    }
    for (let i = 0; i < N; i++) await peers.desk.call('putEvent', ev('h' + i))
    check('history reaches the phone', !!await until(async () => (await ids('phone')).size >= N, 90000))
    // Retention first runs 15 s after opening.
    await restart('phone'); await restart('desk'); await sleep(22000)
    if (CASE === 'healthy') { check('old blocks cleared', cleared().pop() > 0, cleared().join()); await bothWays('healthy'); return }

    if (CASE === 'lost') {
      check('old blocks cleared', cleared().pop() > 0, cleared().join())
      await peers.phone.call('deleteEvent', date, 'h3')
      env.phone = {}; await restart('phone')
    }
    env.desk = on(DESK); await restart('desk')
    if (CASE === 'lost') {
      check('lost: the desk cannot catch up', !await has('desk', 'missed', 45000))
      check('lost: the desk says so', (await peers.desk.call('getPersonalSyncStatus')).writable === false)
      await peers.desk.call('putEvent', ev('only-desk'))
      const res = await peers.phone.call('startLinkingOver')
      check('started over', !!res?.writable)
      const rows = await peers.phone.call('listLinkedDevices')
      check('only this device is listed, with its name', rows.length === 1 && rows[0].nickname === 'My phone', JSON.stringify(rows))
      check('the phone kept its events', (await ids('phone')).size >= N)
      await restart('phone')
      check('linked again', await link())
    }
    check('missed event arrives', !!await has('desk', 'missed', 90000))
    if (CASE === 'lost') {
      check('event only on the desk is kept', !!await has('phone', 'only-desk', 90000))
      // The phone sends the deletion again on its next consolidation, up to 75 s.
      check('deleted event stays deleted', !!await until(async () => !(await ids('desk')).has('h3'), 100000))
      const [p, d] = [await ids('phone'), await ids('desk')]
      check('both have every event', p.size === d.size && [...p].every(id => d.has(id)) && p.size === N + 1, p.size + ' and ' + d.size)
    }
    await bothWays('healed', 60000)
    await restart('phone'); await restart('desk'); await bothWays('reopened', 60000)
    for (const n of ['phone', 'desk']) {
      let l
      const ok = await until(async () => { l = await peers[n].call('listLinkedDevices'); return l.length === 2 }, 30000)
      check(n + ' lists two devices', !!ok, JSON.stringify(l.map(r => r.nickname + r.writerKey.slice(0, 6))))
    }
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
