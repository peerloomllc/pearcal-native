// TODO #231: joining a calendar must give write access without a reconnect when
// the other side runs 1.0.65 and is the slower one, which refuses our channel.
//
//   PEARCAL_OLD_BARE=<1.0.65 worktree, npm ci>/src/bare.js node test/harness/join-old-version.js
//
// The slow device is a copy of the old bare.js that opens its channels 200 ms late.
// ROUNDS=<n>, 2 by default. All combinations run side by side.

const fs = require('fs')
const path = require('path')
const { createEngines } = require('./engines.js')
const OLD = path.resolve(process.env.PEARCAL_OLD_BARE)
const SLOW = path.join(path.dirname(OLD), 'bare-slow-' + process.pid + '.js')
const ROUNDS = Number(process.env.ROUNDS || 2)

async function main () {
  const opened = /await stream\.noiseStream\.opened\n[^]*?return\n {6}\}\n/
  const source = fs.readFileSync(OLD, 'utf8')
  if (!opened.test(source)) throw new Error('no place for the delay in ' + OLD)
  fs.writeFileSync(SLOW, source.replace(opened, m => m + '      await new Promise(r => setTimeout(r, 200))\n'))
  const { peers, launch, check, until, finish } = await createEngines({ prefix: 'joinold' })
  const env = v => v === 'new' ? {} : { PEARCAL_E2E_BARE: v === 'old' ? OLD : SLOW }
  const event = (id, group) => ({ id, title: id, date: '2026-12-23', allDay: true, groups: [group], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none', updatedAt: Date.now() })
  async function round (owner, joiner, k) {
    const label = `${owner} owner, ${joiner} joins, ${k}`
    const [o, j] = [label + ' (owner)', label + ' (joiner)']
    const call = (n, ...a) => peers[n].call(...a)
    const has = async (n, id) => (await call(n, 'listEvents')).some(e => e.id === id)
    await launch(o, env(owner)); await call(o, 'updateProfile', { name: 'Olga', onboardingComplete: true })
    const { id } = await call(o, 'createGroup', 'G', { name: 'Olga', avatar: 'O' })
    await call(o, 'putEvent:sync', id, event('party', id))
    await launch(j, env(joiner)); await call(j, 'updateProfile', { name: 'Ben', onboardingComplete: true })
    const group = await call(o, 'getGroup', id)
    await call(j, 'putGroup', group); await call(j, 'joinGroup', group)
    const start = Date.now()
    const access = await until(async () => { await call(j, 'putEvent:sync', id, event('late', id)); return has(o, 'late') }, 25000, 1000)
    const seen = await has(j, 'party')
    check(label, !!access, access ? Math.round((Date.now() - start) / 1000) + ' s' : seen ? 'NO ACCESS, but the calendar arrived' : 'never connected')
  }
  try {
    const pairs = [['slow', 'new'], ['new', 'slow'], ['old', 'new'], ['new', 'old']]
    for (let k = 0; k < ROUNDS; k++) await Promise.all(pairs.map(([o, j]) => round(o, j, k)))
  } finally { fs.rmSync(SLOW, { force: true }); await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
