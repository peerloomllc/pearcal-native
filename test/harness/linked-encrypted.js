// The store that linked devices share is encrypted (DECISIONS.md, 2026-12-29).
// Real engines: linking hands the key over, everything arrives both ways and
// after a restart, a third device links from the second one.
//
//   node test/harness/linked-encrypted.js
//
// With an older release's bare.js it also checks that both mixed pairs are
// refused, and devices that made their store on the old version and then update:
//   PEARCAL_OLD_BARE=<release worktree, npm ci>/src/bare.js node test/harness/linked-encrypted.js
const path = require('path')
const { createEngines } = require('./engines.js')
const OLD = process.env.PEARCAL_OLD_BARE && path.resolve(process.env.PEARCAL_OLD_BARE)

const day = '2027-01-05'
const ev = (id, title) => ({ id, title, date: day, allDay: false, start: '10:00', end: '11:00', groups: [], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none', updatedAt: Date.now() })

async function main () {
  const { root, peers, launch, stop, check, until, finish, failures } = await createEngines({ prefix: 'linkenc' })
  const call = (n, ...a) => peers[n].call(...a)
  const has = (n, id) => until(async () => (await call(n, 'listEvents')).some(e => e.id === id), 60000, 300)
  // The stored link of a stopped device.
  async function meta (name) {
    const Hypercore = require('hypercore'), Hyperbee = require('hyperbee')
    const core = new Hypercore(peers[name].dir + '/core', { valueEncoding: 'json' })
    const db = new Hyperbee(core, { keyEncoding: 'utf-8', valueEncoding: 'json' })
    await db.ready()
    const value = (await db.get('personalMeta:bootstrap'))?.value
    await db.close(); await core.close()
    return value
  }
  async function first (name, env) {
    await launch(name, env)
    await call(name, 'updateProfile', { name, onboardingComplete: true })
    await call(name, 'enablePersonalSync')
  }
  async function link (from, to) {
    const { url } = await call(from, 'startPairing')
    const failed = call(to, 'consumePairLink', url).then(() => null, e => e.message)
    const res = await Promise.race([failed, new Promise(resolve => setTimeout(resolve, 45000, 'no answer'))])
    if (res === null) await until(async () => !(await call(from, 'getPairingStatus')).active, 30000, 300)
    return res
  }
  async function bothWays (a, b, tag) {
    await until(async () => (await call(b, 'getPersonalSyncStatus')).writable, 60000, 300)
    await call(a, 'putEvent', ev(tag + '-1', 'From ' + a)); await call(b, 'putEvent', ev(tag + '-2', 'From ' + b))
    check(tag + ': events arrive both ways', !!await has(b, tag + '-1') && !!await has(a, tag + '-2'))
  }

  async function sameVersion () {
    await first('A')
    await call('A', 'createGroup', 'Family', { name: 'A', avatar: 'A' })
    await call('A', 'putEvent', ev('before', 'Before linking')); await call('A', 'putPrivateNote', 'before', 'a note'); await call('A', 'putReminders', 'before', [10])
    await launch('B')
    const res = await link('A', 'B'); check('new: B links', res === null, res)
    await bothWays('A', 'B', 'new')
    check('new: event, note, reminder and calendar from before arrive', !!await until(async () => await has('B', 'before') && JSON.stringify(await call('B', 'getPrivateNote', 'before')).includes('a note') && JSON.stringify(await call('B', 'getReminders', 'before')).includes('10') && (await call('B', 'listGroups')).some(g => g.name === 'Family'), 60000, 500))
    await launch('C')
    const third = await link('B', 'C'); check('new: C links from B', third === null, third)
    await bothWays('A', 'C', 'third')
    await stop('A'); await stop('B'); await stop('C')
    const [a, b, c] = [await meta('A'), await meta('B'), await meta('C')]
    check('new: all three hold the same key', /^[0-9a-f]{64}$/.test(a.enc) && a.enc === b.enc && a.enc === c.enc && a.key === b.key)
    const { readFileSync } = require('fs')
    check('new: only the hidden address is used', ['A', 'B', 'C'].every(n => { const t = readFileSync(root + '/' + n + '.log', 'utf8').match(/joined swarm topic (\w+)/g) ?? []; return t.length && !t.some(l => l.includes(a.key.slice(0, 16))) }))
    await launch('A'); await launch('B')
    await bothWays('A', 'B', 'restarted')
    await call('B', 'startLinkingOver'); await stop('B')
    const over = await meta('B'); check('new: starting over makes a new key', /^[0-9a-f]{64}$/.test(over.enc) && over.enc !== a.enc && over.key !== a.key)
  }
  async function mixed () {
    const old = { PEARCAL_E2E_BARE: OLD }
    await first('newHost'); await launch('oldGuest', old)
    const before = (await call('oldGuest', 'getProfile'))?.id
    const res = await link('newHost', 'oldGuest')
    check('old guest: refused at once, and says to update', /Update PearCal on this device/.test(res), res)
    check('old guest: unchanged', before === (await call('oldGuest', 'getProfile'))?.id && !(await call('oldGuest', 'getPersonalSyncStatus')).enabled)
    await stop('oldGuest'); await launch('oldGuest')
    const again = await link('newHost', 'oldGuest'); check('old guest: links after its update', again === null, again)
    await bothWays('newHost', 'oldGuest', 'updated guest')
    await first('oldHost', old); await launch('newGuest')
    const res2 = await link('oldHost', 'newGuest'); check('old host: refused, and says to update it', res2 === 'pair_update_other', res2)
    await call('oldHost', 'cancelPairing')
    await stop('newGuest'); await launch('newGuest', old)
    const res4 = await link('oldHost', 'newGuest'); check('old host: links a device on its own version', res4 === null, res4)
    await stop('newGuest'); await launch('newGuest')
    await bothWays('oldHost', 'newGuest', 'old host')
    await stop('oldHost'); await stop('newGuest')
    check('old host: the store has no key', !(await meta('oldHost')).enc && !(await meta('newGuest')).enc)
    await launch('oldHost'); await launch('newGuest')
    await bothWays('oldHost', 'newGuest', 'updated host')
    await launch('late', old)
    const res3 = await link('oldHost', 'late'); check('updated host, old store: an old guest is refused', /Update PearCal on this device/.test(res3), res3)
  }
  try { await Promise.all([sameVersion(), OLD && mixed()]) } catch (e) { check('no error', false, e.stack) } finally { await finish(failures() ? 1 : 0) }
}
main().catch(e => { console.error(e); process.exit(1) })
