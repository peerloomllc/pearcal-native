// TODO #228: a member that an out-of-date device dropped from a calendar adds
// itself back when that list reaches it while the app is open, without a
// restart. A member the owner removes stays removed.
//
//   git show v1.0.63:src/bare.js > src/bare-old.js      (any version before #449)
//   PEARCAL_OLD_BARE=$PWD/src/bare-old.js node test/harness/readd-when-dropped.js

const { createEngines } = require('./engines.js')
const OLD = { PEARCAL_E2E_BARE: process.env.PEARCAL_OLD_BARE }
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function main () {
  if (!process.env.PEARCAL_OLD_BARE) throw new Error('PEARCAL_OLD_BARE is needed')
  const { peers, launch, stop, check, until, finish } = await createEngines({ prefix: 'readd' })
  const call = (n, ...a) => peers[n].call(...a)
  const names = async (n, id) => ((await call(n, 'getGroup', id))?.members ?? []).map(m => m.name).sort().join(',')
  const both = async (id, want) => await names('owner', id) === want && await names('ben', id) === want
  try {
    await launch('owner', OLD); await call('owner', 'updateProfile', { name: 'Olga', onboardingComplete: true })
    await launch('ben'); await call('ben', 'updateProfile', { name: 'Ben', onboardingComplete: true })
    const { id } = await call('owner', 'createGroup', 'G', { name: 'Olga', avatar: 'O' })
    const full = await call('owner', 'getGroup', id)
    await call('ben', 'putGroup', full); await call('ben', 'joinGroup', full)
    check('joined', !!await until(() => both(id, 'Ben,Olga'), 35000, 500))
    const drop = async (extra = {}) => {
      const g = await call('owner', 'getGroup', id)
      const next = { ...g, members: g.members.filter(m => m.name !== 'Ben'), ...extra, updatedAt: Date.now() }
      await call('owner', 'putGroup', next); await call('owner', 'putGroup:sync', next)
    }
    await sleep(2000); await stop('ben'); await drop()
    check('dropped while away', await names('owner', id) === 'Olga')
    // Ben's app opens before it reaches anyone, so it still has the old list.
    await stop('owner'); await launch('ben'); await sleep(3000)
    check('opened with the old list', await names('ben', id) === 'Ben,Olga')
    await launch('owner', OLD)
    check('back after the app opened once', !!await until(() => both(id, 'Ben,Olga'), 25000, 500), await names('ben', id))
    await drop()
    check('back when dropped with the app open', !!await until(() => both(id, 'Ben,Olga'), 20000, 500), await names('ben', id))
    const ben = (await call('owner', 'getGroup', id)).members.find(m => m.name === 'Ben')
    await drop({ removedMembers: ben ? [ben] : [] })
    await sleep(14000)
    check('removed by the owner: stays removed', !!ben && await names('owner', id) === 'Olga' && !(await call('ben', 'getGroup', id))?.members?.some(m => m.name === 'Ben'))
  } catch (e) {
    check('ran to the end', false, e.message)
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
