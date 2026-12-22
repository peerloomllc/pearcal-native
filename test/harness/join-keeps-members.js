// TODO #221: someone joining by invite must not replace the calendar's member
// list with themselves and the "Inviter" placeholder. Joins the way src/invite.js
// does, so the joiner starts with that placeholder and may hear the owner's
// announcement before it has the owner's record.
//
//   node test/harness/join-keeps-members.js      ROUNDS=<n>, 2 by default
//
// Without the fix it fails in the first round, when the devices first meet.

const { createEngines } = require('./engines.js')
const ROUNDS = Number(process.env.ROUNDS || 2)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function main () {
  const { peers, launch, check, until, finish } = await createEngines({ prefix: 'members' })
  const call = (n, ...a) => peers[n].call(...a)
  const NAMES = { owner: 'Olga', ben: 'Ben', ana: 'Ana' }
  const event = (id, group) => ({ id, title: id, date: '2026-12-22', allDay: false, start: '10:00', end: '11:00', groups: [group], invitees: [], color: '#5DBF8A', creatorId: 'olga', recurrence: 'none', updatedAt: Date.now() })
  const names = async (n, id) => ((await call(n, 'getGroup', id))?.members ?? []).map(m => m.name).sort().join(',')
  // src/invite.js steps 3 to 5b.
  async function join (n, full) {
    const p = await call(n, 'getProfile')
    const me = { id: p.id, name: p.name, avatar: p.avatar ?? '?', publicKey: p.publicKey, ...(p.identityPublicKey ? { identityPublicKey: p.identityPublicKey } : {}) }
    const group = { id: full.id, name: full.name, color: '#5DBF8A', emoji: '👥', icon: null, ownerId: full.ownerId, groupKey: full.groupKey, encryptionKey: full.encryptionKey, members: [me, { id: full.ownerId, name: 'Inviter', avatar: '?' }], joinedAt: Date.now() }
    await call(n, 'putGroup', group)
    await call(n, 'joinGroup', group)
    ;(async () => {
      for (let i = 0; i < 16; i++) {
        await sleep(i ? 3000 : 2000)
        if ((await call(n, 'getGroup', full.id))?.ownerId === p.id) return
        try { await call(n, 'putGroup:sync', { id: full.id, groupKey: full.groupKey, ownerId: full.ownerId, members: [me], updatedAt: Date.now() }); return } catch {}
      }
    })().catch(() => {})
  }
  try {
    for (const n of Object.keys(NAMES)) await launch(n)
    for (const n of Object.keys(NAMES)) await call(n, 'updateProfile', { name: NAMES[n], onboardingComplete: true })
    const all = 'Ana,Ben,Olga'
    const ids = []
    for (let k = 0; k < ROUNDS; k++) {
      const { id } = await call('owner', 'createGroup', 'G' + k, { name: 'Olga', avatar: 'O' })
      ids.push(id)
      const full = await call('owner', 'getGroup', id)
      await join('ben', full)
      await until(async () => await names('owner', id) === 'Ben,Olga', 8000)
      for (let i = 0; i < 12; i++) await call('owner', 'putEvent:sync', id, event(`g${k}-${i}`, id))
      await join('ana', full)
    }
    const good = async () => { let c = 0; for (const id of ids) { if ((await Promise.all(Object.keys(NAMES).map(n => names(n, id)))).every(x => x === all)) c++ } return c }
    await until(async () => await good() === ROUNDS, 15000)
    await sleep(4000)
    for (const id of ids) console.log(id, 'owner:', await names('owner', id), '| ben:', await names('ben', id), '| ana:', await names('ana', id))
    check('everyone lists all three members in every calendar', await good() === ROUNDS, await good() + ' of ' + ROUNDS)
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
