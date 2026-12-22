// TODO #211: a group event sent soon after an app reopens must not wait for the
// next reconnect. Two real engines at a time, because a third connected device
// passes data along and hides the problem: a phone with a desktop linked to it,
// then a phone with another member. Each round reopens the second device, sends
// an event each way (personal when linked, group otherwise) and then a group
// event each way.
//
//   node test/harness/late-group-events.js
//
// Without the fix about 1 round in 10 was late for the linked pair, so a single
// run of 28 rounds on old code can still pass now and then. PAIR=linked|member
// runs one pair. PEARCAL_OLD_BARE=<old src/bare.js> with LATE_OLD=phone,other
// runs those on an older version and only reports.

const { createEngines } = require('./engines.js')
const ROUNDS = Number(process.env.ROUNDS || 28)
const LATE_MS = 25000
const old = (process.env.LATE_OLD || '').split(',').filter(Boolean)
const envFor = n => old.includes(n) ? { PEARCAL_E2E_BARE: process.env.PEARCAL_OLD_BARE } : {}

async function run (pair) {
  const E = await createEngines({ prefix: 'late-' + pair })
  const { peers, launch, stop, check, until, finish } = E
  const event = (id, groups) => ({ id, title: id, date: '2026-12-22', allDay: false, start: '10:00', end: '11:00', groups, invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none', updatedAt: Date.now() })
  const has = (n, id, ms = LATE_MS) => until(async () => ((await peers[n].call('listEvents')) ?? []).some(e => e.id === id), ms)
  try {
    await launch('phone', envFor('phone')); await launch('other', envFor('other'))
    await peers.phone.call('updateProfile', { name: 'Tim', onboardingComplete: true })
    await peers.other.call('updateProfile', { name: pair === 'linked' ? 'Tim' : 'Ana', onboardingComplete: true })
    const { id } = await peers.phone.call('createGroup', 'Family', { name: 'Tim', avatar: 'T' })
    const group = await peers.phone.call('getGroup', id)
    if (pair === 'linked') {
      await peers.phone.call('enablePersonalSync')
      await peers.other.call('consumePairLink', (await peers.phone.call('startPairing')).url)
    } else {
      await peers.other.call('putGroup', group); await peers.other.call('joinGroup', group)
    }
    const sendGroup = (n, eid) => until(async () => peers[n].call('putEvent:sync', id, event(eid, [id])).then(() => true, () => false), 10000)
    const send = (n, eid) => pair === 'linked' ? peers[n].call('putEvent', event(eid, [])) : sendGroup(n, eid)
    const ready = await until(async () => {
      await sendGroup('phone', 'hello-phone'); await sendGroup('other', 'hello-other')
      return await has('other', 'hello-phone', 4000) && await has('phone', 'hello-other', 4000)
    }, 120000)
    check(pair + ': both can write to the group', !!ready)
    await new Promise(resolve => setTimeout(resolve, 8000))

    const late = []
    for (let k = 0; k < ROUNDS; k++) {
      await stop('other'); await launch('other', envFor('other'))
      await send('phone', `a${k}-phone`); await send('other', `a${k}-other`)
      await Promise.all([has('other', `a${k}-phone`), has('phone', `a${k}-other`)])
      await sendGroup('phone', `b${k}-phone`)
      if (!await has('other', `b${k}-phone`)) late.push('to the reopened device')
      await sendGroup('other', `b${k}-other`)
      if (!await has('phone', `b${k}-other`)) late.push('from the reopened device')
    }
    console.log(`${pair}: late ${late.length} of ${ROUNDS * 2} group events  ${late.join(', ')}`)
    if (!old.length) check(pair + ': no group event arrived late', late.length === 0)
  } finally { await finish() }
}

const pair = process.env.PAIR
if (pair) run(pair).catch(e => { console.error(e); process.exit(1) })
else {
  // finish() ends the process, so each pair gets its own.
  const { spawnSync } = require('child_process')
  const failed = ['linked', 'member'].filter(p => spawnSync(process.execPath, [__filename], { stdio: 'inherit', env: { ...process.env, PAIR: p } }).status !== 0)
  process.exit(failed.length ? 1 : 0)
}
