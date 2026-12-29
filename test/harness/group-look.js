// TODO #227: a member whose local copy has the wrong colour and emoji gets the
// shared ones back, and does not send the wrong ones to everyone.
//
//   node test/harness/group-look.js

const { createEngines } = require('./engines.js')
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function main () {
  const { peers, launch, stop, check, until, finish } = await createEngines({ prefix: 'colour' })
  const call = (n, ...a) => peers[n].call(...a)
  const NAMES = { owner: 'Olga', ben: 'Ben' }
  async function join (n, full) {
    const p = await call(n, 'getProfile')
    const me = { id: p.id, name: p.name, avatar: p.avatar ?? '?', publicKey: p.publicKey, ...(p.identityPublicKey ? { identityPublicKey: p.identityPublicKey } : {}) }
    const group = { id: full.id, name: full.name, color: '#PLACE', emoji: '👥', icon: null, ownerId: full.ownerId, groupKey: full.groupKey, encryptionKey: full.encryptionKey, members: [me, { id: full.ownerId, name: 'Inviter', avatar: '?' }], joinedAt: Date.now() }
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
  const show = async (n, id) => { const g = await call(n, 'getGroup', id); return `${n} ${g?.color}${g?.emoji} icon=${g?.icon} ${g?.updatedAt} [${(g?.members ?? []).map(m => m.name)}]` }
  try {
    for (const n of Object.keys(NAMES)) await launch(n)
    for (const n of Object.keys(NAMES)) await call(n, 'updateProfile', { name: NAMES[n], onboardingComplete: true })
    const { id } = await call('owner', 'createGroup', 'G', { color: '#REAL', emoji: '🎻', icon: 'ICON' })
    await join('ben', await call('owner', 'getGroup', id))
    await until(async () => (await call('ben', 'getGroup', id))?.color === '#REAL' && (await call('owner', 'getGroup', id)).members.length === 2, 20000)
    await sleep(5000)
    const say = async (t) => console.log('STEP', t, '|', await show('owner', id), '|', await show('ben', id))
    await say('joined')
    const { syncHealth, indexers, rollout, recovery, calendarHealth, ...g } = await call('ben', 'getGroup', id)
    const bad = { color: '#PLACE', emoji: '👥' }
    const right = async (t) => { const r = []; for (const n of ['owner', 'ben']) { const x = await call(n, 'getGroup', id); r.push(x.color === want && x.emoji === '🎻' && x.icon === 'ICON') } await say(t); check(t, r.every(Boolean)) }
    let want = '#REAL'
    await call('ben', 'putGroup', { ...g, ...bad })
    await call('ben', 'foregroundSync', {}); await sleep(1500); await right('reopening corrects it')
    await call('ben', 'putGroup', { ...g, ...bad })
    await call('ben', 'setMemberNickname', id, 'Benny'); await sleep(4000); await right('a nickname does not spread it')
    const nick = (await call('owner', 'getGroup', id)).members.find(m => m.name === 'Ben')?.nickname
    check('the nickname arrived', nick === 'Benny', String(nick))
    const g2 = await call('ben', 'getGroup', id)
    await call('ben', 'putGroup:sync', { ...g2, ...bad, members: g2.members.map(m => m.name === 'Ben' ? { ...m, name: 'Benjamin' } : m), updatedAt: Date.now() }); await sleep(4000); await right('a new name does not spread it')
    check('the new name arrived', (await call('owner', 'getGroup', id)).members.some(m => m.name === 'Benjamin'))
    want = '#NEW'
    const o = await call('owner', 'getGroup', id); const edit = { ...o, color: want, updatedAt: Date.now() }
    await call('owner', 'putGroup', edit); await call('owner', 'putGroup:sync', edit); await call('owner', 'foregroundSync', {}); await sleep(4000); await right('the owner can still change it')
    await call('ben', 'putGroup', { ...g2, ...bad }); await sleep(500)
    await stop('ben'); await launch('ben'); await sleep(6000); await right('starting the app corrects it')
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
