// TODO #255: cleanup deleted blocks of a device's own log that it needs to open
// the base again and that a new member needs to join.
//
//   PEARCAL_OLD_BARE=<1.0.66 checkout>/src/bare.js CASE=<case> node test/harness/calendar-reopens.js
//
//   damaged   1.0.66 broke the calendar; the creator updates, then someone joins
//   members   the same with a second member
//   signers   the same, and the second member signs too, since event 60
//   healthy   never damaged: the creator restarts alone, then someone joins
//   oldjoiner the same, and the one joining runs 1.0.66
//   personal  1.0.66 broke the personal calendar; update, then link a new device

const fs = require('fs')
const path = require('path')
const { createEngines } = require('./engines.js')
const OLD = path.resolve(process.env.PEARCAL_OLD_BARE)
const SIGNERS = path.join(path.dirname(OLD), 'bare-signers-' + process.pid + '.js')
const N = Number(process.env.N || 340)
const CASE = process.env.CASE || 'damaged'
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function main () {
  if (CASE === 'signers') {
    // Grants every member the old way, as a signer.
    const at = 'async function mayGrantPlainWriter (groupId, writerKey) {\n'
    const source = fs.readFileSync(OLD, 'utf8')
    if (!source.includes(at)) throw new Error('no place for the change in ' + OLD)
    fs.writeFileSync(SIGNERS, source.replace(at, at + '  return false\n'))
  }
  const { root, peers, launch, stop, check, until, finish } = await createEngines({ prefix: 'reopens-' + CASE })
  const broken = !['healthy', 'oldjoiner'].includes(CASE)
  const old = { PEARCAL_E2E_BARE: CASE === 'signers' ? SIGNERS : OLD }
  const first = broken ? old : {}
  const late = CASE === 'oldjoiner' ? old : {}
  const personal = CASE === 'personal'
  const start = async (n, env) => { await launch(n, env); await peers[n].call('updateProfile', { name: n, onboardingComplete: true }) }
  const restart = async (n, env) => { await stop(n); await launch(n, env) }
  const log = n => fs.readFileSync(path.join(root, n + '.log'), 'utf8')
  const isOpen = () => /Joined group swarm|\[personal\] opened base/.test(log('owner').split('Init DB').pop())
  const ids = async n => (await peers[n].call('listEvents')).map(e => e.id)
  const has = (n, id, ms = 15000) => until(async () => (await ids(n)).includes(id), ms)
  let group
  const event = id => ({ id, title: id, date: '2026-12-22', allDay: true, groups: group ? [group] : [], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none', updatedAt: Date.now() })
  const put = (n, id) => group ? peers[n].call('putEvent:sync', group, event(id)) : peers[n].call('putEvent', event(id))
  const join = async n => { const g = await peers.owner.call('getGroup', group); await peers[n].call('putGroup', g); await peers[n].call('joinGroup', g) }
  try {
    await start('owner', first)
    if (personal) await peers.owner.call('enablePersonalSync')
    else group = (await peers.owner.call('createGroup', 'Family', { name: 'o', avatar: 'O' })).id
    for (let i = 0; i < N; i++) {
      if (i === 60 && ['members', 'signers'].includes(CASE)) {
        await start('two', first); await join('two'); await has('two', 'h59'); await sleep(5000)
      }
      await put('owner', 'h' + i)
    }
    if (peers.two) await has('two', 'h' + (N - 1))
    await sleep(2000)
    await restart('owner', first); if (peers.two) await restart('two', first)
    await sleep(17000)   // cleanup runs 15 s after opening
    if (broken) check('old blocks cleared', /sweep done: [1-9]/.test(log('owner')))
    if (peers.two) await stop('two')
    await restart('owner', first); await sleep(3000)
    check(broken ? '1.0.66: the calendar does not open again' : 'the calendar opens again', isOpen() !== broken)
    if (broken) {
      await put('owner', 'held').catch(() => {})
      await restart('owner'); if (peers.two) await launch('two')
      check('it opens after the update', !!await until(async () => isOpen(), 8000))
    } else await put('owner', 'held')
    await start('late', late)
    if (personal) {
      const { url } = await peers.owner.call('startPairing')
      await Promise.race([peers.late.call('consumePairLink', url), sleep(20000)])
    } else await join('late')
    check('the newcomer has every event', !!await until(async () => (await ids('late')).filter(id => id[0] === 'h' && id !== 'held').length === N, 25000))
    check('and the one made while it was broken', !!await has('late', 'held'))
    await put('owner', 'new'); check('new event reaches the newcomer', !!await has('late', 'new'))
    check('and one goes back', !!await until(async () => { await put('late', 'mine').catch(() => {}); return (await ids('owner')).includes('mine') }, 20000, 2000))
    if (peers.two) check('the other member has both', !!await has('two', 'new') && !!await has('two', 'mine'))
    await restart('owner'); await stop('late'); if (peers.two) await stop('two')
    check('opens again on its own', !!await until(async () => isOpen(), 8000))
  } finally { fs.rmSync(SIGNERS, { force: true }); await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
