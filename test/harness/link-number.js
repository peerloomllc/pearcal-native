// Linking a device: both show the same number, and nothing is handed over before
// the person taps Link on the first one (TODO #304). Real engines.
//
//   node test/harness/link-number.js
//
// The short limits and slow steps are in a copy of bare.js: src/.bare-short-<pid>.tmp.js.

const fs = require('fs')
const path = require('path')
const { createEngines } = require('./engines.js')
const SHORT = path.resolve(__dirname, '../../src/.bare-short-' + process.pid + '.tmp.js')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function main () {
  let source = fs.readFileSync(path.resolve(__dirname, '../../src/bare.js'), 'utf8')
  for (const [from, to] of [[/^const PAIR_EXPIRY_MS .*$/m, "const PAIR_EXPIRY_MS = Number(process.env.EXPIRY_MS || 15 * 60 * 1000)"], [/^const PAIR_FIND_MS .*$/m, 'const PAIR_FIND_MS = 6000'],
    [/^    await safeAppend\(personalBase, \{ addWriter: newDeviceKey \}\)$/m, "    await new Promise(resolve => setTimeout(resolve, Number(process.env.SLOW_WRITER_MS || 0)))\n$&"],
    [/^  console\.log\('\[pair\] received groupWriters for'.*$/m, "$&\n  await new Promise(resolve => setTimeout(resolve, Number(process.env.SLOW_GROUPS_MS || 0)))"]]) {
    if (!from.test(source)) throw new Error('no ' + from)
    source = source.replace(from, to)
  }
  fs.writeFileSync(SHORT, source)
  const { peers, launch, stop, check, until, finish, failures } = await createEngines({ prefix: 'linknumber' })
  const call = (n, ...a) => peers[n].call(...a)
  const env = { PEARCAL_E2E_BARE: SHORT, PAIR_ANSWER: 'ask' }
  const first = async (n, more) => {
    await launch(n, { ...env, ...more })
    await call(n, 'updateProfile', { name: n, onboardingComplete: true })
    await call(n, 'enablePersonalSync')
    await call(n, 'putEvent', { id: 'of-' + n, title: 'Event', date: '2027-01-05', allDay: true, start: '', end: '', groups: [], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none' })
  }
  const second = async (n, more) => { await launch(n, { ...env, ...more }); peers[n].id = (await call(n, 'getProfile')).id }
  const consume = (n, url) => call(n, 'consumePairLink', url).then(r => r.ok ? 'linked' : JSON.stringify(r), e => e.message)
  const status = n => call(n, 'getPairingStatus')
  const question = n => until(async () => (await status(n)).confirm, 20000, 100)
  const number = n => until(async () => (await status(n)).number, 20000, 100)
  const within = (p, ms) => Promise.race([p, sleep(ms).then(() => 'no answer')])
  const nothingShared = async n => !(await call(n, 'getPersonalSyncStatus')).enabled && (await call(n, 'getProfile')).id === peers[n].id && (await call(n, 'listEvents')).length === 0

  async function links () {
    await first('A'); await second('B', { DEVICE_NAME: ' Pixel\u202e 9 ' })
    const { url } = await call('A', 'startPairing')
    check('the link says it asks first', /&v=2$/.test(url))
    const done = consume('B', url)
    const q = await question('A'); const n = await number('B')
    check('both show the same number', /^\d{6}$/.test(n) && q?.number === n, q?.number + ' ' + n)
    check('the question names the new device', q?.name === 'Pixel 9' && q?.platform === 'desktop', JSON.stringify(q))
    await sleep(8000) // longer than a device looks for the other one
    check('it waits for the person', (await status('B')).number === n && await nothingShared('B'))
    check('an answer to another question does nothing', !(await call('A', 'answerPairing', 'other', true)).ok && await nothingShared('B'))
    check('Link is accepted', (await call('A', 'answerPairing', q.id, true)).ok)
    const res = await within(done, 30000); check('and it links', res === 'linked', res)
    check('events arrive', !!await until(async () => (await call('B', 'listEvents')).some(e => e.id === 'of-A'), 30000, 300))
    check('the question and the number are gone', !(await status('A')).confirm && !(await status('B')).number)
    check('no welcome screen on the new device', (await call('B', 'getProfile')).onboardingComplete === true)
    // Again, over the connection that is already open (TODO #113).
    const again = consume('B', (await call('A', 'startPairing')).url)
    const q2 = await question('A'); check('a linked device can link again', !!q2 && q2.number === await number('B'))
    await call('A', 'answerPairing', q2.id, true)
    const res2 = await within(again, 30000); check('and it finishes', res2 === 'linked', res2)
  }

  async function cancels () {
    await first('C'); await second('D'); await second('E')
    const { url } = await call('C', 'startPairing')
    // On the new device: the code stays usable.
    let done = consume('D', url)
    const q = await question('C')
    await call('D', 'cancelPairing')
    let res = await within(done, 5000); check('Cancel on the new device ends its wait', res === 'pair_stopped', res)
    check('the question goes away, the code stays', !!await until(async () => { const s = await status('C'); return s.active && !s.confirm && s.url === url }, 5000, 100))
    check('a late tap on Link does nothing', !(await call('C', 'answerPairing', q.id, true)).ok && await nothingShared('D'))
    // The same code again, and another device while the question is open.
    done = consume('D', url)
    const q2 = await question('C'); const n2 = await number('D')
    check('the same code asks again with another number', q2?.number === n2 && n2 !== q.number, n2 + ' ' + q.number)
    res = await within(consume('E', url), 20000); check('a second device is told the code is in use', res === 'pair_busy', res)
    check('the question stays for the first one', (await status('C')).confirm?.id === q2.id)
    // On the old device: the code is closed.
    await call('C', 'answerPairing', q2.id, false)
    res = await within(done, 5000); check('Cancel on the old device tells the new one', res === 'pair_cancelled', res)
    check('the old one closed the code', !(await status('C')).active && (await peers.C.ctl('lastData', { event: 'pairingFailed' }))?.reason === 'closed')
    res = await within(consume('D', url), 15000); check('a closed code is refused', res === 'pair_unreachable', res)
    check('nothing was shared', await nothingShared('D') && await nothingShared('E'))
    // Closing the code screen while the question is open closes the code too.
    done = consume('D', (await call('C', 'startPairing')).url); await question('C'); await call('C', 'cancelPairing')
    res = await within(done, 5000); check('closing the code screen tells the new one', res === 'pair_cancelled', res)
  }

  async function limits () {
    await first('F', { EXPIRY_MS: '12000' }); await second('G')
    const { url, expiresAt } = await call('F', 'startPairing')
    const done = consume('G', url)
    const q = await question('F')
    let res = await within(done, 20000); check('an unanswered code expires', res === 'pair_expired' && Date.now() >= expiresAt, res)
    check('and is gone on the old device', !!await until(async () => !(await status('F')).active, 3000, 100) && !(await call('F', 'answerPairing', q.id, true)).ok)
    res = await within(consume('G', url), 5000); check('an expired code is refused', /expired/.test(res), res)
    const { url: next } = await call('F', 'startPairing')
    await stop('F')
    const t = Date.now()
    res = await within(consume('G', next.replace(/expires=\d+/, 'expires=' + (Date.now() + 60000))), 15000)
    check('without a connection it gives up sooner', res === 'pair_unreachable' && Date.now() - t < 8000, res)
    // The new device closes while the question is open.
    await first('H'); await second('I')
    consume('I', (await call('H', 'startPairing')).url)
    check('question on the old device', !!await question('H'))
    await stop('I')
    check('it goes away when the new device closes', !!await until(async () => { const s = await status('H'); return s.active && !s.confirm }, 60000, 300))
    check('nothing was shared', await nothingShared('G'))
  }

  async function edges () {
    // A new code right after linking, while calendars are still being granted.
    await first('J', { SLOW_GROUPS_MS: '2000' }); await call('J', 'createGroup', 'Family', { name: 'J', avatar: 'J' }); await second('K')
    let done = consume('K', (await call('J', 'startPairing')).url)
    await call('J', 'answerPairing', (await question('J')).id, true)
    let res = await within(done, 30000); check('linked with a calendar', res === 'linked', res)
    await sleep(1000)
    const { url } = await call('J', 'startPairing'); await sleep(2500)
    const s = await status('J'); check('a new code right after linking stays usable', s.active && s.url === url)
    // Cancel once the new device has everything and only waits for the last word.
    await first('L', { SLOW_WRITER_MS: '4000' }); await second('M')
    done = consume('M', (await call('L', 'startPairing')).url)
    await call('L', 'answerPairing', (await question('L')).id, true)
    await until(async () => (await call('M', 'getPersonalSyncStatus')).enabled, 10000, 100); await sleep(500)
    await call('M', 'cancelPairing')
    res = await within(done, 3000); check('Cancel after the handover does not claim nothing happened', res === 'pair_lost', res)
    // The app closes while the number is on the screen.
    await second('N'); done = consume('N', url); await number('N')
    call('N', 'shutdown').catch(() => {})
    res = await within(done, 5000); check('closing the app ends the wait', res === 'pair_lost', res)
    check('and the question goes away', !!await until(async () => !(await status('J')).confirm, 30000, 200))
  }
  try { await Promise.all([links(), cancels(), limits(), edges()]) } catch (e) { check('no error', false, e.stack) } finally {
    fs.rmSync(SHORT, { force: true })
    await finish(failures() ? 1 : 0)
  }
}
main().catch(e => { console.error(e); process.exit(1) })
