// TODO #210: a device that already created its own personal base joins another
// device. It used to end up able to send but never receive.
//
//   node test/harness/linked-own-log.js
//
// Set PEARCAL_OLD_BARE to src/bare.js of a 1.0.64 or older checkout to test the
// repair instead: the device gets stuck on that version, then updates.

const { createEngines } = require('./engines.js')
const OLD = process.env.PEARCAL_OLD_BARE

async function main () {
  const E = await createEngines({ prefix: OLD ? 'ownlog-repair' : 'ownlog-join' })
  const { peers, launch, stop, check, until, finish } = E
  let env = OLD ? { PEARCAL_E2E_BARE: OLD } : {}
  const ev = id => ({ id, title: id, date: '2026-12-22', allDay: false, start: '10:00', end: '11:00', groups: [], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none' })
  const lists = async (p, id) => ((await p.call('listEvents')) ?? []).some(e => e.id === id)
  const has = (p, id, ms = 30000) => until(() => lists(p, id), ms)
  const restart = async () => { await stop('desk'); await launch('desk', env) }
  async function link () {
    for (let i = 0; i < 4; i++) {
      const s = await peers.phone.call('startPairing')
      const ok = await Promise.race([
        peers.desk.call('consumePairLink', s.url).then(() => true, () => false),
        new Promise(resolve => setTimeout(() => resolve(false), 20000))
      ])
      if (ok) return true
      await restart()
    }
    return false
  }
  async function bothWays (tag) {
    await peers.phone.call('putEvent', ev(tag + '-phone'))
    await peers.desk.call('putEvent', ev(tag + '-desk'))
    const [down, up] = await Promise.all([has(peers.desk, tag + '-phone'), has(peers.phone, tag + '-desk')])
    check(tag + ': event reaches the joined device', !!down)
    check(tag + ': event leaves the joined device', !!up)
  }
  try {
    await launch('phone'); await launch('desk', env)
    await peers.phone.call('updateProfile', { name: 'Phone', onboardingComplete: true })
    await peers.phone.call('enablePersonalSync')
    // "Pair another device", then cancel: this creates the device's own base.
    await peers.desk.call('updateProfile', { name: 'Desk', onboardingComplete: true })
    await peers.desk.call('enablePersonalSync')
    await peers.desk.call('startPairing'); await peers.desk.call('cancelPairing')
    await peers.desk.call('putEvent', ev('before-desk'))
    check('linked', await link())

    if (OLD) {
      await restart()
      check('stuck: event leaves the device', !!await has(peers.phone, 'before-desk'))
      await until(async () => (await peers.desk.call('setDeviceNickname', 'Study PC').then(() => true, () => false)), 10000)
      await peers.desk.call('putEvent', ev('deleted-later'))
      check('stuck: second event leaves the device', !!await has(peers.phone, 'deleted-later'))
      await peers.phone.call('putEvent', ev('missed'))
      await peers.phone.call('deleteEvent', '2026-12-22', 'deleted-later')
      check('stuck: nothing reaches the device', !await has(peers.desk, 'missed', 8000))
      env = {}
      await restart()
      check('repaired: event missed while stuck arrives', !!await has(peers.desk, 'missed', 60000))
      check('repaired: deletion made while stuck arrives', !!await until(async () => !(await lists(peers.desk, 'deleted-later')), 30000))
    }
    await bothWays('linked')
    check('event from before linking is on both', !!await has(peers.phone, 'before-desk') && await lists(peers.desk, 'before-desk'))
    await restart(); await bothWays('reopened')
    check('linked again', await link()); await bothWays('linked-again')
    await restart(); await bothWays('reopened-again')
    if (OLD) check('deleted event stays deleted', !(await lists(peers.phone, 'deleted-later')) && !(await lists(peers.desk, 'deleted-later')))
    for (const n of ['phone', 'desk']) {
      const rows = await until(async () => { const l = await peers[n].call('listLinkedDevices'); return l.length === 2 && (!OLD || l.some(d => d.nickname)) ? l : null }, 30000)
      check(n + ' lists two devices', !!rows)
      if (OLD) check(n + ' keeps the device name', !!rows?.some(d => d.nickname === 'Study PC'))
    }
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
