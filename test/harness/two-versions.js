// An older release and this one in the same calendar: ordinary use reaches
// everyone, and every device keeps the same stored calendar (TODO #272, #273,
// #274). Which changes a device uses may differ by version, what it stores may not.
//
//   git worktree add ../pearcal-old v1.0.67 && ln -s $PWD/node_modules ../pearcal-old/node_modules
//   PEARCAL_OLD_BARE=$PWD/../pearcal-old/src/bare.js node test/harness/two-versions.js
//   OLD_PEERS=owner (or ana,ben) picks who runs the older one.

const { createEngines } = require('./engines.js')
const OLD_PEERS = (process.env.OLD_PEERS || 'ben').split(',')
const NAMES = ['owner', 'ana', 'ben']
const DAY = '2027-03-01'

async function main () {
  if (!process.env.PEARCAL_OLD_BARE) throw new Error('PEARCAL_OLD_BARE is needed')
  const { peers, launch, check, until, finish } = await createEngines({ prefix: 'two-versions' })
  const call = (n, ...a) => peers[n].call(...a)
  const all = async f => { for (const n of NAMES) if (!await f(n)) return false; return true }
  const everyone = async (label, f, ms = 30000) => check(label, !!await until(() => all(f), ms, 300))
  try {
    await Promise.all(NAMES.map(n => launch(n, OLD_PEERS.includes(n) ? { PEARCAL_E2E_BARE: process.env.PEARCAL_OLD_BARE } : {})))
    await Promise.all(NAMES.map(n => call(n, 'updateProfile', { name: n, onboardingComplete: true })))
    const id = {}
    for (const n of NAMES) id[n] = (await call(n, 'getProfile')).id
    const { id: gid } = await call('owner', 'createGroup', 'G', { color: '#111111' })
    const invite = await call('owner', 'getGroup', gid)
    for (const n of ['ana', 'ben']) { await call(n, 'putGroup', invite); await call(n, 'joinGroup', invite) }
    const group = n => call(n, 'getGroup', gid)
    await everyone('everyone is in the calendar', async n => (await group(n)).members.length === 3, 60000)

    const title = async (n, eventId) => (await call(n, 'listEvents')).find(e => e.id === eventId)?.title
    const save = async (n, event) => {
      const value = { date: DAY, allDay: true, groups: [gid], invitees: [], recurrence: 'none', ...event, updatedAt: Date.now() }
      await call(n, 'putEvent', value)
      await call(n, 'putEvent:sync', gid, value)
    }
    const own = n => ({ id: 'own-' + n, creatorId: id[n], editPermission: 'creator' })
    const open = { id: 'open', creatorId: id.owner, editPermission: 'everyone' }
    for (const n of NAMES) await save(n, { ...own(n), title: 'first' })
    await save('owner', { ...open, title: 'first' })
    await everyone('new events', async n => await title(n, 'own-ben') === 'first' && await title(n, 'open') === 'first' && await title(n, 'own-ana') === 'first')
    for (const n of NAMES) await save(n, { ...own(n), title: 'by ' + n })
    await save('ben', { ...open, title: 'by ben' })
    await everyone('everyone changes their own event', async n => {
      for (const o of NAMES) if (await title(n, 'own-' + o) !== 'by ' + o) return false
      return true
    })
    await everyone('someone else changes an open event', async n => await title(n, 'open') === 'by ben')

    const change = async (n, f) => {
      const next = { ...f(await group(n)), updatedAt: Date.now() }
      await call(n, 'putGroup', next)
      await call(n, 'putGroup:sync', next)
    }
    await change('owner', g => ({ ...g, admins: [id.ana] }))
    await everyone('the owner makes an admin', async n => (await group(n)).admins?.includes(id.ana))
    await change('ana', g => ({ ...g, name: 'Renamed' }))
    await everyone('the admin renames the calendar', async n => (await group(n)).name === 'Renamed')
    await call('ben', 'setMemberNickname', gid, 'Benny')
    await everyone('a member picks a nickname', async n => (await group(n)).members.some(m => m.nickname === 'Benny'))
    await call('owner', 'transferOwnership', gid, id.ana)
    await everyone('the owner hands the calendar over', async n => (await group(n)).ownerId === id.ana)
    await call('ben', 'deleteEvent', DAY, 'own-ben')
    await call('ben', 'deleteEvent:sync', gid, 'own-ben', DAY, 'ben', id.ben)
    await everyone('a deleted event is gone', async n => !await title(n, 'own-ben'))

    const same = await until(async () => {
      const seen = []
      for (const n of NAMES) { const { signed, total } = await call(n, 'debugGroup', gid); seen.push(total + ' ' + (signed === total)) }
      return new Set(seen).size === 1 && seen[0].endsWith('true')
    }, 40000, 500)
    check('the same stored calendar, all of it signed', !!same)
  } catch (e) {
    check('ran to the end', false, e.message)
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
