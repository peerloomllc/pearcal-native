// TODO #220: a linked device far behind on the personal base is fast-forwarded by
// Autobase, which skips apply(). Personal data must still reach it.
//
//   node test/harness/linked-fast-forward.js   all cases below
//   CASE=link  a device is linked after the personal data was made
//   CASE=away  a linked device was off while data was added, changed and deleted.
//              A deleted event must not come back on either device
//   CASE=kill  as away, and the app is killed the moment it is fast-forwarded
//
// The last line says whether a fast-forward happened: a pass without one proves
// nothing.

const fs = require('fs')
const { createEngines } = require('./engines.js')
const N = Number(process.env.N || 24)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function run (kind) {
  const E = await createEngines({ prefix: 'linkff-' + kind })
  const { peers, launch, stop, check, until, finish } = E
  const event = (id, title = id) => ({ id, title, date: '2026-12-22', allDay: false, start: '10:00', end: '11:00', groups: [], invitees: [], color: '#5DBF8A', creatorId: 'tim', recurrence: 'none', updatedAt: Date.now() })
  const list = async (n, re) => ((await peers[n].call('listEvents')) ?? []).filter(e => re.test(e.id))
  const added = async () => (await list('second', /^e\d/)).length
  const note = async (n, id) => { const v = await peers[n].call('getPrivateNote', id).catch(() => null); return typeof v === 'string' ? v : v?.text ?? v?.note ?? null }
  const add = async () => {
    for (let i = 0; i < N; i++) { await peers.first.call('putEvent', event('e' + i)); await sleep(50) }
    await peers.first.call('putPrivateNote', 'e1', 'my note')
    await peers.first.call('putReminders', 'e1', [{ minutes: 10 }])
    await sleep(4000)
  }
  // On this local DHT two peers sometimes never meet. A restart gets them there.
  const link = async (n) => {
    for (let i = 0; i < 4; i++) {
      const url = (await peers.first.call('startPairing')).url
      const linked = peers[n].call('consumePairLink', url).then(() => true, () => false)
      if (await Promise.race([linked, sleep(12000)])) return
      await stop(n); await launch(n)
    }
    throw new Error(n + ' never linked')
  }
  const checkAdded = async () => {
    check(kind + ': has every event', !!await until(async () => await added() === N, 25000), await added() + ' of ' + N)
    check(kind + ': has the note', !!await until(async () => await note('second', 'e1') === 'my note', 5000))
    check(kind + ': has the reminder', !!await until(async () => JSON.stringify(await peers.second.call('getReminders', 'e1') ?? null).includes('10'), 5000))
  }
  try {
    await launch('first')
    await peers.first.call('updateProfile', { name: 'Tim', onboardingComplete: true })
    await peers.first.call('enablePersonalSync')
    if (kind === 'link') {
      await add()
      await launch('second')
      await peers.second.call('updateProfile', { name: 'Tim', onboardingComplete: true })
      await link('second')
      await checkAdded()
      return
    }
    await launch('second')
    await peers.second.call('updateProfile', { name: 'Tim', onboardingComplete: true })
    await link('second')
    // With two devices the view waits for both, so a third stays on.
    await launch('third')
    await peers.third.call('updateProfile', { name: 'Tim', onboardingComplete: true })
    await link('third')
    for (let i = 0; i < 4; i++) await peers.first.call('putEvent', event('old' + i))
    check(kind + ': has the first events', !!await until(async () => (await list('second', /^old/)).length === 4, 30000))
    await sleep(6000)
    await stop('second')
    await peers.first.call('putEvent', event('old1', 'changed'))
    await peers.first.call('deleteEvent', '2026-12-22', 'old2')
    await add()
    if (kind === 'kill') {
      launch('second').catch(() => {})
      const { proc, dir } = peers.second
      while (!fs.readFileSync(dir + '.log', 'utf8').includes('[catchup] fast-forwarded')) await sleep(5)
      const exited = new Promise(resolve => proc.once('exit', resolve))
      proc.kill('SIGKILL')
      await exited
    }
    await launch('second')
    await checkAdded()
    check(kind + ': the changed event changes', !!await until(async () => (await list('second', /^old1$/))[0]?.title === 'changed', 5000))
    check(kind + ': the deleted event goes', !!await until(async () => !(await list('second', /^old2$/)).length, 10000))
    await sleep(12000) // the second device publishes what it thinks is new
    check(kind + ': it stays deleted on the others', !(await list('first', /^old2$/)).length && !(await list('third', /^old2$/)).length)
    check(kind + ': the others stay', (await list('second', /^old[03]$/)).length === 2)
  } finally {
    const log = fs.readFileSync(peers.second.dir + '.log', 'utf8')
    console.log(`${kind}: fast-forwarded ${log.split('[catchup] fast-forwarded').length - 1} time(s)`)
    await finish()
  }
}

if (process.env.CASE) run(process.env.CASE).catch(e => { console.error(e); process.exit(1) })
else {
  // finish() ends the process, so each case gets its own.
  const { spawnSync } = require('child_process')
  const failed = ['link', 'away', 'kill'].filter(c => spawnSync(process.execPath, [__filename], { stdio: 'inherit', env: { ...process.env, CASE: c } }).status !== 0)
  process.exit(failed.length ? 1 : 0)
}
