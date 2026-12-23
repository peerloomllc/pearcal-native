// TODO #221: a calendar whose member list was replaced by a joiner's
// placeholder gets the owner's name back when the owner's app reopens, and the
// missing member when theirs does.
//
//   git show b60944f:src/bare.js > src/bare-old.js
//   PEARCAL_OLD_BARE=$PWD/src/bare-old.js node test/harness/repair-inviter-name.js

const fs = require('fs')
const { createEngines } = require('./engines.js')
const OLD = { PEARCAL_E2E_BARE: process.env.PEARCAL_OLD_BARE }
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function main () {
  if (!process.env.PEARCAL_OLD_BARE) throw new Error('PEARCAL_OLD_BARE is needed')
  const { peers, launch, stop, check, until, finish } = await createEngines({ prefix: 'repair' })
  const call = (n, ...a) => peers[n].call(...a)
  const names = async (n, id) => ((await call(n, 'getGroup', id))?.members ?? []).map(m => m.name).sort().join(',')
  const all = async (id, want) => (await Promise.all(['owner', 'ben', 'ana'].map(n => names(n, id)))).every(x => x === want)
  try {
    for (const [n, name] of [['owner', 'Olga'], ['ben', 'Ben'], ['ana', 'Ana']]) {
      await launch(n, OLD)
      await call(n, 'updateProfile', { name, onboardingComplete: true })
    }
    let id = null
    for (let k = 0; k < 8 && !id; k++) {
      const g = await call('owner', 'createGroup', 'G' + k, { name: 'Olga', avatar: 'O' })
      const full = await call('owner', 'getGroup', g.id)
      await call('ben', 'putGroup', full); await call('ben', 'joinGroup', full)
      await until(async () => await names('owner', g.id) === 'Ben,Olga', 8000, 500)
      const me = await call('ana', 'getProfile')
      const self = { id: me.id, name: me.name, avatar: 'A', publicKey: me.publicKey }
      const group = { ...full, members: [self, { id: full.ownerId, name: 'Inviter', avatar: '?' }] }
      if (k > 0) { await stop('ana'); await launch('ana', OLD) }
      await call('ana', 'putGroup', group); await call('ana', 'joinGroup', group)
      await sleep(4000)
      await call('ana', 'putGroup:sync', { id: g.id, groupKey: full.groupKey, ownerId: full.ownerId, members: [self], updatedAt: Date.now() }).catch(() => {})
      if (await until(() => all(g.id, 'Ana,Inviter'), 5000, 500)) id = g.id
    }
    check('old code broke a member list', !!id)
    if (!id) return
    await stop('owner'); await launch('owner')
    check('the owner has their name back for everyone', !!await until(() => all(id, 'Ana,Olga'), 15000, 500), await names('ana', id))
    await stop('ben'); await launch('ben'); await stop('ana'); await launch('ana')
    check('the missing member is back too', !!await until(() => all(id, 'Ana,Ben,Olga'), 20000, 500), await names('owner', id))
    await stop('owner'); await launch('owner'); await sleep(5000)
    const writes = fs.readFileSync(peers.owner.dir + '.log', 'utf8').split('WRITERKEY_STAMP] stamped').length - 1
    check('it is written once', writes === 1 && await all(id, 'Ana,Ben,Olga'), writes + ' times')
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
