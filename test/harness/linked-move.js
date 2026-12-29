// Devices linked before encryption move to an encrypted store (TODO #268,
// DECISIONS.md 2026-12-29). Real engines: the store is made on a release from
// before encryption, then the devices update.
//
//   PEARCAL_OLD_BARE=<1.0.67 worktree, npm ci>/src/bare.js node test/harness/linked-move.js
//
//   CASE=single  one device, not linked to another
//   CASE=pair    two devices, both open
//   CASE=away    a third one is off meanwhile, with changes the others never saw
//   CASE=unsent  as away, and it could not even put them in the old store: it was
//                fast-forwarded, and lacks parts of the store when it is alone
//   CASE=both    two devices each move on their own, then meet
//   CASE=killfirst, killsecond   the app is killed at every step, on the device
//                that makes the new store, and on the one that follows
//   CASE=mixed   one device stays on the release: nothing moves until it is hidden
//   CASE=late    a device is linked to one that has not heard of the move yet
//   CASE=large   4000 more events, so that the second device lacks parts of the
//                store when it is alone. Takes a few minutes, not in a run of all.
//
// The move is switched off in the app (MOVE_LINKED_DEVICES). The devices here run
// a copy of bare.js with it on, src/.bare-move-*.tmp.js, deleted afterwards. In
// "rows" they do everything but start a move.
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')
const { createEngines } = require('./engines.js')
const OLD = process.env.PEARCAL_OLD_BARE && path.resolve(process.env.PEARCAL_OLD_BARE)
const SRC = path.resolve(__dirname, '../../src')
const CASES = ['single', 'pair', 'away', 'unsent', 'both', 'killfirst', 'killsecond', 'mixed', 'late']
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function variant (name, edits) {
  let src = fs.readFileSync(path.join(SRC, 'bare.js'), 'utf8')
  for (const [from, to] of edits) {
    if (src.split(from).length !== 2) throw new Error('not found once: ' + from)
    src = src.replace(from, () => to)
  }
  const file = path.join(SRC, '.bare-move-' + name + '-' + process.pid + '.tmp.js')
  fs.writeFileSync(file, src)
  return file
}

async function run (kind) {
  const on = [
    ['  MOVE_LINKED_DEVICES, CAN_MOVE, MOVE_PREFIX,\n', '  CAN_MOVE, MOVE_PREFIX,\n'],
    ["} = require('./lib/personalMove.js')\n", "} = require('./lib/personalMove.js')\nconst MOVE_LINKED_DEVICES = true\n"],
    ['const MOVE_TURN_MS = 60 * 1000\n', 'const MOVE_TURN_MS = 4000\n'],
  ]
  const files = [variant('on', on), variant('rows', [...on, ['personalBase.writable) await startMove()', 'personalBase.writable && false) await startMove()']])]
  process.on('exit', () => { for (const f of files) fs.rmSync(f, { force: true }) })
  const env = { old: { PEARCAL_E2E_BARE: OLD }, on: { PEARCAL_E2E_BARE: files[0] }, rows: { PEARCAL_E2E_BARE: files[1] } }

  const { root, peers, launch, stop, check: note, until, finish, failures } = await createEngines({ prefix: 'move-' + kind })
  const check = (label, ok, detail) => note(kind + ': ' + label, !!ok, detail)
  const call = (n, ...a) => peers[n].call(...a)
  const all = (names, fn) => Promise.all(names.map(fn))
  const ev = (id, title = id) => ({ id, title, date: '2027-01-05', allDay: false, start: '10:00', end: '11:00', groups: [], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none', updatedAt: Date.now() })
  const put = (n, id, title) => call(n, 'putEvent', ev(id, title))
  const del = (n, id) => call(n, 'deleteEvent', '2027-01-05', id)
  const log = n => { try { return fs.readFileSync(path.join(root, n + '.log'), 'utf8') } catch { return '' } }
  const count = (n, text) => log(n).split(text).length - 1

  // Everything linked devices share, in one line to compare.
  async function content (n) {
    const events = (await call(n, 'listEvents')).filter(e => !e.groups?.length)
    const of = async (method, id) => JSON.stringify(await call(n, method, id) ?? null)
    return JSON.stringify({
      name: (await call(n, 'getProfile')).name,
      events: events.map(e => e.id + '=' + e.title).sort(),
      notes: (await all(['e1', 'e2', 'e3'], async id => { const v = await call(n, 'getPrivateNote', id); return id + '=' + (typeof v === 'string' ? v : v?.text ?? '') })),
      reminders: await all(['e1', 'e2', 'e3'], async id => id + '=' + await of('getReminders', id)),
      calendars: (await call(n, 'listPersonalCalendars')).map(c => c.name).sort(),
      web: (await call(n, 'listSubscriptions')).map(c => c.name).sort(),
      groups: (await call(n, 'listGroups')).map(g => g.name).sort(),
    })
  }
  async function same (names, label, expect = () => true, ms = 40000) {
    let last = []
    const ok = await until(async () => {
      last = await all(names, content)
      return last.every(c => c === last[0]) && expect(JSON.parse(last[0]))
    }, ms, 500)
    check(label, ok, ok ? '' : '\n' + last.join('\n'))
  }
  // The stored link and the number of stored cores of a stopped device.
  async function meta (n) {
    const Hypercore = require('hypercore'); const Hyperbee = require('hyperbee')
    const core = new Hypercore(peers[n].dir + '/core', { valueEncoding: 'json' })
    const db = new Hyperbee(core, { keyEncoding: 'utf-8', valueEncoding: 'json' })
    await db.ready()
    const value = (await db.get('personalMeta:bootstrap'))?.value
    await db.close(); await core.close()
    return value
  }
  async function holdsCore (n, keyHex) {
    const Corestore = require('corestore')
    const store = new Corestore(peers[n].dir + '/store')
    await store.ready()
    const want = require('hypercore-crypto').discoveryKey(Buffer.from(keyHex, 'hex')).toString('hex')
    let found = false
    for await (const { discoveryKey } of store.storage.createCoreStream()) if (discoveryKey.toString('hex') === want) found = true
    await store.close()
    return found
  }
  async function link (from, to) {
    for (let i = 0; i < 3; i++) {
      const { url } = await call(from, 'startPairing')
      const ok = await Promise.race([call(to, 'consumePairLink', url).then(() => true, () => false), sleep(20000)])
      if (ok) return until(async () => !(await call(from, 'getPairingStatus')).active, 30000, 300)
    }
    return false
  }
  async function setUp (names, { linkFirst = false, extra = 0 } = {}) {
    before = 24 + extra
    await all(names, n => launch(n, env.old))
    await call('phone', 'updateProfile', { name: 'Tim', onboardingComplete: true })
    await call('phone', 'enablePersonalSync')
    const linkAll = async () => { for (const n of names.slice(1)) check(n + ' is linked', await link('phone', n)) }
    if (linkFirst) await linkAll()
    await call('phone', 'createGroup', 'Family', { name: 'Tim', avatar: 'T' })
    for (let i = 0; i < 25; i++) await put('phone', 'e' + i)
    for (let i = 0; i < extra; i++) { await put('phone', 'x' + i); await call('phone', 'putReminders', 'x' + i, []) }
    await call('phone', 'putPrivateNote', 'e1', 'note one'); await call('phone', 'putReminders', 'e1', [10]); await call('phone', 'putReminders', 'e2', [20])
    await call('phone', 'putPersonalCalendar', { id: 'work', name: 'Work', color: '#5DBF8A' })
    await call('phone', 'putSubscription', { id: 'web1', name: 'Matches', url: 'https://example.com/a.ics', color: '#5DBF8A' })
    if (!linkFirst) await linkAll()
    await del('phone', 'e24')
    await same(names, 'everything is on every device before', c => c.events.length === before && c.groups.length === 1, 180000)
    await sleep(2000)
    const key = (await call('phone', 'getPersonalSyncStatus')).bootstrap
    await all(names, stop)
    return key
  }
  // All have said that they can move, and know it of each other.
  async function rows (names) {
    await all(names, n => launch(n, env.rows))
    await sleep(7000) // the row is written 6 s after the start
    const ready = await until(async () => (await all(names, n => call(n, 'listLinkedDevices'))).every(l => l.length === names.length && !l.some(d => d.waitsFor)), 60000, 500)
    check('every device knows that all can move', ready)
    await sleep(1500)
    await all(names, stop)
  }
  const moved = (names, oldKey) => until(async () => (await all(names, n => call(n, 'getPersonalSyncStatus'))).every((s, _, l) => s.bootstrap !== oldKey && s.bootstrap === l[0].bootstrap && s.writable), 90000, 500)
  async function ends (names, oldKey) {
    check('all are on the same new store', await moved(names, oldKey), JSON.stringify(await all(names, n => call(n, 'getPersonalSyncStatus'))))
    const done = await until(async () => names.every(n => /\[move\] done/.test(log(n))), 60000, 500)
    check('every device deleted the old store', done)
    const list = await all(names, n => call(n, 'listLinkedDevices'))
    check('the list has each device once', list.every(l => l.length === names.length && l.filter(d => d.isThisDevice).length === 1 && !l.some(d => d.waitsFor)), JSON.stringify(list))
    await sleep(500)
    await all(names, stop)
    const metas = await all(names, meta)
    check('all hold the key, nothing of the old store is left', metas.every(m => m.enc === metas[0].enc && /^[0-9a-f]{64}$/.test(m.enc) && !m.old) && !(await all(names, n => holdsCore(n, oldKey))).some(Boolean), JSON.stringify(metas))
    check('the phone is still the first device, the others are not', metas.every((m, i) => !!m.adoptedFromPair === (names[i] !== 'phone')))
    await all(names, n => launch(n, env.on))
    for (const n of names) { await put(n, 'after-' + n); await call(n, 'putPrivateNote', 'e3', 'from ' + n); await sleep(200) }
    await del(names.at(-1), 'e5')
    await same(names, 'after a restart all keep sharing', c => names.every(n => c.events.includes('after-' + n + '=after-' + n)) && !c.events.includes('e5=e5') && c.events.length === before + names.length - 1)
    const group = (await call('phone', 'listGroups')).find(g => g.name === 'Family').id
    for (const n of names) await call(n, 'putEvent:sync', group, { ...ev('shared-' + n), creatorId: (await call(n, 'getProfile')).id, groups: [group] })
    check('events in a shared calendar reach every device', await until(async () => (await all(names, n => call(n, 'listEvents'))).every(l => names.every(n => l.some(e => e.id === 'shared-' + n))), 30000, 500))
  }
  let before = 24

  // Asks a device for its profile until the returned function is called, which
  // gives the longest it took to answer.
  function watchAnswers (n) {
    let on = true
    let worst = 0
    const done = (async () => {
      while (on) {
        const start = Date.now()
        await call(n, 'getProfile').catch(() => {})
        worst = Math.max(worst, Date.now() - start)
        await sleep(100)
      }
    })()
    return async () => { on = false; await done; return worst }
  }

  const tests = {
    async large () {
      const two = ['phone', 'desk']; const old = await setUp(two, { extra: 4000 })
      const updated = Date.now()
      await launch('desk', env.old); await launch('phone', env.on)
      check('the desk hears that the phone can move', await until(async () => (await call('desk', 'listLinkedDevices')).some(d => !d.isThisDevice && d.updatedAt > updated), 60000, 500))
      await all(two, stop)
      await launch('desk', env.on)
      await sleep(40000)
      check('the desk waits for nobody, and lacks parts of the store', !(await call('desk', 'listLinkedDevices')).some(d => d.waitsFor) && /\[move\].*timed out/.test(log('desk')))
      const answers = p => Promise.race([p.then(() => true), sleep(5000)])
      check('starting a link answers meanwhile', await answers(call('desk', 'startPairing')))
      await call('desk', 'cancelPairing')
      await sleep(15000)
      check('closing the app is quick meanwhile', await answers(call('desk', 'shutdown')))
      await stop('desk')
      await launch('desk', env.on); await launch('phone', env.on)
      const watched = two.map(watchAnswers)
      await until(async () => two.every(n => /\[move\] done/.test(log(n))), 120000, 500)
      console.log('longest wait for an answer:', (await Promise.all(watched.map(w => w()))).map((ms, i) => two[i] + ' ' + ms + ' ms').join(', '))
      await ends(two, old)
    },
    async single () {
      const old = await setUp(['phone'])
      await launch('phone', env.on)
      await ends(['phone'], old)
    },
    async pair () {
      const two = ['phone', 'desk']; const old = await setUp(two)
      await all(two, n => launch(n, env.on))
      for (let i = 0; i < 12; i++) { await put('phone', 'p' + i); await put('desk', 'd' + i); await sleep(900) }
      await put('desk', 'e3', 'changed while moving')
      before += 24
      await same(two, 'changes made meanwhile are kept', c => c.events.length === before && c.events.includes('e3=changed while moving'))
      await ends(two, old)
    },
    async away (sent = true) {
      const three = ['phone', 'desk', 'tablet']; const old = await setUp(three, { linkFirst: sent })
      await rows(three)
      await launch('tablet', env.rows)
      await put('tablet', 'e1', 'changed on the tablet'); await put('tablet', 't1'); await del('tablet', 'e2')
      await call('tablet', 'putPrivateNote', 'e1', 'tablet note'); await call('tablet', 'putReminders', 'e1', [45])
      await call('tablet', 'putPersonalCalendar', { id: 'club', name: 'Club', color: '#5DBF8A' })
      if (sent) {
        await call('tablet', 'createGroup', 'Tablet group', { name: 'Tim', avatar: 'T' })
        await call('tablet', 'updateProfile', { name: 'Timothy' })
      }
      await sleep(1500); await stop('tablet')
      if (sent) check('its changes are in the old store', !/append timed out/.test(log('tablet')))
      await all(['phone', 'desk'], n => launch(n, env.on))
      check('two move without the third', await moved(['phone', 'desk'], old))
      const list = async () => (await call('phone', 'listLinkedDevices')).filter(d => d.waitsFor)
      check('the list says that one still has to be opened', await until(async () => { const l = await list(); return l.length === 1 && l[0].waitsFor === 'open' }, 20000, 500), JSON.stringify(await list()))
      await put('desk', 'e3', 'changed on the desk'); await del('phone', 'e4'); await put('phone', 'p1')
      await same(['phone', 'desk'], 'the two keep sharing', c => c.events.includes('p1=p1') && !c.events.includes('e4=e4') && c.events.includes('e3=changed on the desk'))
      check('the old store is still there for the third', !/\[move\] done/.test(log('phone') + log('desk')))
      await launch('tablet', env.on)
      before = 24 - 2 + 2
      await same(three, 'the third brings its changes, nothing deleted returns', c => c.events.length === before && c.events.includes('e1=changed on the tablet') && c.events.includes('t1=t1') && c.events.includes('e3=changed on the desk') && c.notes[0] === 'e1=tablet note' && c.reminders[0].includes('45') && c.calendars.includes('Club') && (!sent || (c.groups.length === 2 && c.name === 'Timothy')))
      await ends(three, old)
    },
    unsent: () => tests.away(false),
    async both () {
      const two = ['phone', 'desk']; const old = await setUp(two)
      await rows(two)
      for (const n of two) {
        await launch(n, env.on)
        check(n + ' moves on its own', await until(async () => { const s = await call(n, 'getPersonalSyncStatus'); return s.bootstrap !== old && s.writable }, 60000, 300))
        await put(n, 'alone-' + n); await put(n, n === 'phone' ? 'e6' : 'e7', 'changed alone'); await sleep(1500)
        await stop(n)
      }
      await all(two, n => launch(n, env.on))
      before += 2
      await same(two, 'they agree on one store with everything on it', c => c.events.length === before && c.events.includes('e6=changed alone') && c.events.includes('e7=changed alone'))
      await ends(two, old)
    },
    async kill (first) {
      const two = ['phone', 'desk']; const old = await setUp(two)
      await rows(two)
      // Kill at a step, or at a later one when the kill before came too late.
      const steps = ['copying', 'copy ready', 'announced', 'switching', 'switched to', 'sent']
      const killAt = async (name, at) => {
        const later = steps.slice(steps.indexOf(at)).map(step => '[move] ' + step)
        const passed = () => later.reduce((sum, text) => sum + count(name, text), 0)
        const had = passed()
        launch(name, env.on).catch(() => {})
        const end = Date.now() + (had ? 5000 : 30000) // already past this step: kill it anyway
        while (passed() === had && Date.now() < end) await sleep(2)
        const line = log(name).split('\n').findLast(l => l.startsWith('[move]')) ?? ''
        const gone = new Promise(resolve => peers[name].proc.once('exit', resolve))
        peers[name].proc.kill('SIGKILL'); await gone
        check(name + ' killed at "' + at + '"', passed() > 0 || at === 'sent', line)
      }
      if (first) for (const at of steps) await killAt('phone', at)
      await launch('phone', env.on); await put('phone', 'k1')
      if (!first) for (const at of ['switching', 'switched to', 'sent']) await killAt('desk', at)
      await launch('desk', env.on); await put('desk', 'k2')
      before += 2
      await same(two, 'nothing is lost', c => c.events.length === before && c.events.includes('k1=k1') && c.events.includes('k2=k2'))
      await ends(two, old)
    },
    killfirst: () => tests.kill(true),
    killsecond: () => tests.kill(false),
    async mixed () {
      const two = ['phone', 'desk']; const old = await setUp(two)
      await launch('phone', env.on); await launch('desk', env.old)
      await put('phone', 'm1'); await put('desk', 'm2')
      before += 2
      await same(two, 'the two versions keep sharing', c => c.events.length === before)
      await sleep(12000)
      const list = await call('phone', 'listLinkedDevices')
      check('nothing moved', (await call('phone', 'getPersonalSyncStatus')).bootstrap === old && !/\[move\]/.test(log('phone')))
      check('the list says which device needs the update', list.length === 2 && list.find(d => !d.isThisDevice).waitsFor === 'update', JSON.stringify(list))
      await call('desk', 'setDeviceNickname', 'Study PC').catch(() => {})
      await stop('desk'); await launch('desk', env.on)
      await ends(two, old)
    },
    async late () {
      const two = ['phone', 'desk']; const three = [...two, 'tablet']; const old = await setUp(two)
      await rows(two)
      await launch('phone', env.on)
      check('the phone moves', await until(async () => (await call('phone', 'getPersonalSyncStatus')).bootstrap !== old, 60000, 300))
      await stop('phone')
      await launch('desk', env.rows); await launch('tablet', env.on)
      check('a third device links to the old store', await link('desk', 'tablet'))
      await until(async () => (await call('tablet', 'getPersonalSyncStatus')).writable, 30000, 300)
      await put('tablet', 'l1'); before++
      await sleep(1500); await stop('desk')
      await launch('phone', env.on); await launch('desk', env.on)
      await same(three, 'the third device comes along', c => c.events.length === before)
      await ends(three, old)
    },
  }
  try { await tests[kind]() } catch (e) { check('no error', false, e.stack) } finally { await finish(failures() ? 1 : 0) }
}

if (!OLD) { console.error('set PEARCAL_OLD_BARE to src/bare.js of a release from before encryption'); process.exit(2) }
if (process.env.CASE) run(process.env.CASE).catch(e => { console.error(e); process.exit(1) })
else {
  const runs = CASES.map(CASE => spawn(process.execPath, [__filename], { stdio: 'inherit', env: { ...process.env, CASE } }))
  Promise.all(runs.map(r => new Promise(resolve => r.once('exit', code => resolve(code !== 0))))).then(bad => process.exit(bad.some(Boolean) ? 1 : 0))
}
