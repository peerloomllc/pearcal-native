// TODO #286: a renewed invite for a calendar that is still on the device keeps it.
// Ben is offline while Olga removes and invites him again. He opens the link while
// nobody else is there, then Olga comes back.
//
//   node test/harness/reinvite-keeps-calendar.js
//   OWNER_BARE=<1.0.67>/src/bare.js or BEN_BARE=... runs that side on an older version

const path = require('path')
const { createEngines } = require('./engines.js')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const at = p => p ? { PEARCAL_E2E_BARE: path.resolve(p) } : {}

async function main () {
  const { handleInviteLink } = await import('../../src/invite.js')
  const { peers, launch, stop, check, until, finish } = await createEngines({ prefix: 'reinvite' })
  const call = (n, ...a) => peers[n].call(...a)
  const start = { owner: () => launch('owner', at(process.env.OWNER_BARE)), ben: () => launch('ben', at(process.env.BEN_BARE)) }
  const db = Object.fromEntries(['getProfile', 'getGroup', 'putGroup', 'deleteGroup', 'putMember', 'isBlockedFromGroup', 'clearBlockedFromGroup', 'repairKeylessGroup'].map(m => [m, (...a) => call('ben', m, ...a)]))
  const sync = { joinGroup: g => call('ben', 'joinGroup', g), leaveGroup: id => call('ben', 'leaveGroup', id), putGroup: g => call('ben', 'putGroup:sync', g) }
  const open = url => handleInviteLink(url, db, sync, () => {})

  const event = (id, group, who) => ({ id, title: id, date: '2027-01-15', allDay: false, start: '10:00', end: '11:00', groups: [group], invitees: [], color: '#5DBF8A', creatorId: who, recurrence: 'none', updatedAt: Date.now() })
  const add = async (n, id, title) => { const e = event(title, id, n); await call(n, 'putEvent', e); await call(n, 'putEvent:sync', id, e) }
  const titles = async (n, id) => (await call(n, 'listEvents')).filter(e => e.groups?.includes(id)).map(e => e.title).sort().join(',')
  const names = async (n, id) => ((await call(n, 'getGroup', id))?.members ?? []).map(m => m.name).sort().join(',')
  const remove = async (id, ben) => { // as App.jsx removeMember
    const g = await call('owner', 'getGroup', id)
    const updated = { ...g, members: g.members.filter(m => m.id !== ben), removedMembers: [...(g.removedMembers ?? []), g.members.find(m => m.id === ben)], updatedAt: Date.now() }
    await call('owner', 'putGroup', updated); await call('owner', 'putGroup:sync', updated); await call('owner', 'memberLeft:sync', id, ben)
  }

  const CASES = ['member', 'invitedAgain', 'removed', 'noLink']
  try {
    await start.owner(); await start.ben()
    await call('owner', 'updateProfile', { name: 'Olga', onboardingComplete: true })
    await call('ben', 'updateProfile', { name: 'Ben', onboardingComplete: true })
    const ben = (await call('ben', 'getProfile')).id
    const ids = {}; const links = {}
    for (const c of CASES) {
      const { id } = await call('owner', 'createGroup', c, { name: 'Olga', avatar: 'O', emoji: '🎾' })
      ids[c] = id
      for (let i = 0; i < 3; i++) await add('owner', id, c + i)
      links[c] = await call('owner', 'buildReinvite', id)
      await open((await call('owner', 'buildInvite', id)))
    }
    const all = async () => { for (const c of CASES) if ((await titles('ben', ids[c])).split(',').length !== 3 || await names('owner', ids[c]) !== 'Ben,Olga' || await names('ben', ids[c]) !== 'Ben,Olga') return false; return true }
    check('Ben has all four calendars', await until(all, 60000))
    for (const c of CASES) { await call('ben', 'putPrivateNote', c + '0', 'note ' + c); await call('ben', 'putReminders', c + '0', [15]) }
    await sleep(3000); await stop('ben')

    for (const c of ['invitedAgain', 'removed', 'noLink']) await remove(ids[c], ben)
    for (const c of ['invitedAgain', 'noLink']) await call('owner', 'reinviteMember', ids[c], ben)
    await sleep(1500); await stop('owner')

    await start.ben()
    for (const c of ['member', 'invitedAgain', 'removed']) {
      const r = await open(links[c])
      const g = await call('ben', 'getGroup', ids[c])
      check(c + ': nobody online, the calendar is still there', await titles('ben', ids[c]) === [0, 1, 2].map(i => c + i).join(',') && g?.emoji === '🎾', JSON.stringify({ ok: r.ok, error: r.error }) + ' ' + await titles('ben', ids[c]))
      const kept = [await call('ben', 'getPrivateNote', c + '0'), await call('ben', 'getReminders', c + '0')]
      check(c + ': his private note and reminder are still there', JSON.stringify(kept).includes('note ' + c) && JSON.stringify(kept[1] ?? '').includes('15'), JSON.stringify(kept))
    }
    await start.owner(); await sleep(4000) // sooner than that is TODO #317
    const back = async c => await names('owner', ids[c]) === 'Ben,Olga' && await names('ben', ids[c]) === 'Ben,Olga'
    for (const c of ['member', 'invitedAgain', 'noLink']) {
      check(c + ': both list both members', await until(() => back(c), 60000), 'owner: ' + await names('owner', ids[c]) + ' | ben: ' + await names('ben', ids[c]))
      await add('ben', ids[c], c + '-ben').catch(e => console.log(c, e.message)); await add('owner', ids[c], c + '-olga')
      const want = [0, 1, 2].map(i => c + i).concat(c + '-ben', c + '-olga').sort().join(',')
      check(c + ': new events reach both', await until(async () => await titles('owner', ids[c]) === want && await titles('ben', ids[c]) === want, 60000), 'owner: ' + await titles('owner', ids[c]) + ' | ben: ' + await titles('ben', ids[c]))
    }
    await sleep(5000)
    console.log('removed, not invited again: owner lists', await names('owner', ids.removed), '| ben has', await titles('ben', ids.removed) || 'nothing', '| ben lists', await names('ben', ids.removed) || 'nothing')
    await add('owner', ids.removed, 'removed-olga'); await sleep(6000)
    console.log('   after a new event by Olga: ben has', await titles('ben', ids.removed) || 'nothing')
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
