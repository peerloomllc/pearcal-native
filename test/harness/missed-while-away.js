// TODO #306: a device that was off must get what others wrote meanwhile, also when
// that is only a little, and without anyone writing something new. Without the fix
// (src/lib/savedEntries.js) few, relay and skipped fail in about half of the runs.
//
//   node test/harness/missed-while-away.js     every case below, side by side
//   CASE=skipped  owner and member off, a third writes N events, the member comes
//                 back and skips ahead, the third writes 3 more, the owner comes back
//   CASE=few      owner off, the third writes 3 events, the owner comes back
//   CASE=member   as few, but the member is the one who was off
//   CASE=relay    as few, but the third is off again when the owner comes back
//   CASE=newcomer as few, and somebody new joined and wrote while the owner was off
// N=<events>, 30 by default. MS=<how long to wait>, 40000 by default.

const { createEngines } = require('./engines.js')
const N = Number(process.env.N || 30)
const MS = Number(process.env.MS || 40000)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function run (kind) {
  const E = await createEngines({ prefix: 'missed-' + kind })
  const { peers, launch, stop, check, until, finish } = E
  const event = (id, group) => ({ id, title: id, date: '2026-12-22', allDay: false, start: '10:00', end: '11:00', groups: [group], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none' })
  const count = async (n, re) => ((await peers[n].call('listEvents')) ?? []).filter(e => re.test(e.id)).length
  const look = async (n, id) => { const d = await peers[n].call('debugGroup', id).catch(e => ({ err: e.message })); const { l, v, liveness, writers, ...rest } = d; return n + ' ' + JSON.stringify(rest).slice(0, 600) }
  try {
    for (const [n, name] of [['owner', 'Tim'], ['member', 'Ana'], ['third', 'Bo']]) { await launch(n); await peers[n].call('updateProfile', { name, onboardingComplete: true }) }
    const { id } = await peers.owner.call('createGroup', 'Family', { name: 'Tim', avatar: 'T' })
    const send = (n, eid) => until(() => peers[n].call('putEvent:sync', id, event(eid, id)).then(() => true), 30000, 500)
    for (const n of ['member', 'third']) { const g = await peers.owner.call('getGroup', id); await peers[n].call('putGroup', g); await peers[n].call('joinGroup', g); await send(n, 'hello-' + n) }
    const all = await until(async () => { for (const n of ['owner', 'member', 'third']) if (await count(n, /^hello/) < 2) return false; return true }, 60000, 500)
    check(kind + ': everyone can write', !!all)
    await sleep(6000)

    const away = kind === 'member' ? 'member' : 'owner'
    const want = kind === 'newcomer' ? 4 : 3
    await stop(away)
    if (kind === 'skipped') {
      await stop('member')
      for (let i = 0; i < N; i++) await send('third', 'e' + i)
      await sleep(2000)
      await launch('member')
      check('skipped: the member gets all of them', !!await until(async () => await count('member', /^e\d/) === N, MS, 500), await count('member', /^e\d/) + ' of ' + N)
      await sleep(3000)
    }
    for (let i = 0; i < 3; i++) await send('third', 'x' + i)
    const other = kind === 'member' ? 'owner' : 'member'
    check(kind + ': the one who is there has the last 3', !!await until(async () => await count(other, /^x\d/) === 3, MS, 500))
    if (kind === 'newcomer') {
      await launch('fourth'); await peers.fourth.call('updateProfile', { name: 'Cleo', onboardingComplete: true })
      const g = await peers.member.call('getGroup', id); await peers.fourth.call('putGroup', g); await peers.fourth.call('joinGroup', g)
      check('newcomer: the new one can write', !!await send('fourth', 'x3'))
      check('newcomer: the others have it', !!await until(async () => await count(other, /^x\d/) === want, MS, 500))
    }
    await sleep(6000)
    if (kind === 'relay') await stop('third')
    await launch(away)
    const t = Date.now()
    const got = await until(async () => await count(away, /^x\d/) === want, MS, 250)
    check(kind + ': the one who was off gets the last ' + want, !!got, got ? (Date.now() - t) + ' ms' : await count(away, /^x\d/) + ' of ' + want + ' after ' + MS / 1000 + ' s')
    if (!got) {
      for (const n of Object.keys(peers).filter(n => peers[n].proc.exitCode === null && !peers[n].proc.killed)) console.log(await look(n, id))
      await send(other, 'new'); const after = await until(async () => await count(away, /^x\d/) === want, 15000, 250)
      console.log(kind + ': after something new is written: ' + (after ? 'there' : 'still missing'))
    }
  } finally { await finish() }
}

if (process.env.CASE) run(process.env.CASE).catch(e => { console.error(e); process.exit(1) })
else {
  const { spawn } = require('child_process')
  const cases = ['skipped', 'few', 'member', 'relay', 'newcomer']
  Promise.all(cases.map(c => new Promise(resolve => {
    let out = ''
    const p = spawn(process.execPath, [__filename], { env: { ...process.env, CASE: c } })
    for (const s of [p.stdout, p.stderr]) s.on('data', d => { out += d })
    p.on('exit', code => { console.log(out); resolve(code) })
  }))).then(codes => process.exit(codes.some(Boolean) ? 1 : 0))
}
