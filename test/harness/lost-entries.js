// A device that loses its latest entries after other devices received them
// (power loss, system crash).
//
//   node test/harness/lost-entries.js crash    linked device, crash 1 s after a synced event
//   node test/harness/lost-entries.js relink   the device also lost the link, and links again
//
// A crash is simulated by cutting RocksDB's write-ahead logs back to their size
// before the last events: the system had not saved the rest to disk yet.

const fs = require('fs')
const path = require('path')
const { createEngines } = require('./engines.js')
const MODE = process.argv[2] || 'crash'

async function main () {
  const E = await createEngines({ prefix: 'lost-' + MODE })
  const { peers, launch, stop, check, until, finish } = E
  const ev = id => ({ id, title: id, date: '2026-12-22', allDay: false, start: '10:00', end: '11:00', groups: [], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none' })
  const has = (p, id, ms = 30000) => until(async () => ((await p.call('listEvents')) ?? []).some(e => e.id === id), ms)
  // A frozen engine never answers, so every step has a limit.
  const within = (promise, ms) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve(false), ms))])
  const kill = async (name) => { const p = peers[name].proc; await new Promise(resolve => { p.on('exit', resolve); p.kill('SIGKILL') }) }
  const files = (dir) => fs.readdirSync(dir, { recursive: true }).map(f => path.join(dir, f)).filter(f => fs.statSync(f).isFile())
  const put = (n, id) => within(peers[n].call('putEvent', ev(id)).then(() => true, () => false), 30000)
  async function link () {
    for (let i = 0; i < 4; i++) {
      const s = await peers.phone.call('startPairing')
      if (await within(peers.desk.call('consumePairLink', s.url).then(() => true, () => false), 20000)) return true
      await stop('desk'); await launch('desk')
    }
    return false
  }
  const groupEvent = async (n, id, name) => {
    const e = { ...ev(name), groups: [id], updatedAt: Date.now() }
    await within(peers[n].call('putEvent', e).catch(() => {}), 30000)
    await within(peers[n].call('putEvent:sync', id, e).catch(() => {}), 30000)
  }
  try {
    await launch('phone'); await launch('desk')
    const deskDir = path.join(E.root, 'desk')
    const snapshot = path.join(E.root, 'desk-before')
    await peers.phone.call('updateProfile', { name: 'Phone', onboardingComplete: true })
    await peers.phone.call('enablePersonalSync')
    const group = (await peers.phone.call('createGroup', 'Family', { name: 'Phone', avatar: 'P' })).id
    await peers.desk.call('updateProfile', { name: 'Desk', onboardingComplete: true })
    if (MODE === 'relink') { await stop('desk'); fs.cpSync(deskDir, snapshot, { recursive: true }); await launch('desk') }
    check('linked', await link())
    const hasGroup = () => until(async () => !!(await peers.desk.call('getGroup', group))?.groupKey, 60000)
    check('the linked device has the calendar', !!await hasGroup())
    await put('desk', 'first'); await groupEvent('desk', group, 'first-group')
    check('first events arrived', !!await has(peers.phone, 'first') && !!await has(peers.phone, 'first-group'))
    // Past any save on a timer, so only the next events can be lost.
    await new Promise(resolve => setTimeout(resolve, 8000))
    const isWal = f => /[/\\]\d+\.log$/.test(f)
    const saved = new Map(files(deskDir).filter(isWal).map(f => [f, fs.statSync(f).size]))
    await put('desk', 'last'); await groupEvent('desk', group, 'last-group')
    check('last events arrived', !!await has(peers.phone, 'last') && !!await has(peers.phone, 'last-group'))
    await new Promise(resolve => setTimeout(resolve, 1000))
    await kill('desk')
    if (MODE === 'crash') {
      for (const f of files(deskDir)) if (isWal(f)) fs.truncateSync(f, saved.get(f) ?? 0)
    } else {
      // The CORESTORE marker must stay: storage refuses a copied one.
      for (const f of files(deskDir)) if (path.basename(f) !== 'CORESTORE') fs.rmSync(f)
      for (const f of files(snapshot)) {
        if (path.basename(f) === 'CORESTORE') continue
        const to = path.join(deskDir, path.relative(snapshot, f))
        fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(f, to)
      }
    }
    await within(launch('desk'), 60000)
    if (MODE === 'relink') { check('linked again', await link()); check('the calendar is back', !!await within(hasGroup(), 60000)) }
    check('the lost events are back', !!await within(has(peers.desk, 'last'), 40000) && !!await within(has(peers.desk, 'last-group'), 40000))
    check('the device accepts a new event', await put('desk', 'after'))
    await groupEvent('desk', group, 'after-group')
    check('it reaches the other device', !!await has(peers.phone, 'after'))
    check('and in the shared calendar', !!await has(peers.phone, 'after-group'))
    await put('phone', 'back'); await groupEvent('phone', group, 'back-group')
    check('and the other way', !!await within(has(peers.desk, 'back'), 40000) && !!await within(has(peers.desk, 'back-group'), 40000))
    const conflicts = ['phone', 'desk'].filter(n => fs.readFileSync(path.join(E.root, n + '.log'), 'utf8').includes('conflict detected'))
    check('no conflict' + (conflicts.length ? ' (' + conflicts + ')' : ''), !conflicts.length)
  } catch (e) { check('error: ' + e.message, false) }
  await finish()
}
main()
