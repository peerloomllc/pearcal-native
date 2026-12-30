// Both linked devices add the holidays of a new year at the same time (TODO
// #278). Each holiday must be there once on both, a deleted one stays deleted
// and a change the user made to one wins.
//
//   node test/harness/holiday-years.js
//   B_BARE=<path to an older src/bare.js> node test/harness/holiday-years.js
//
// An older version adds no holidays by itself and gets them from the other one.
// They are linked while both are old, then the first one is updated.
const { createEngines } = require('./engines.js')

async function main () {
  const H = await import('../../src/ui-shared/lib/holidays.js')
  const us = H.HOLIDAY_COUNTRIES.find(c => c.code === 'us')
  const year = y => us.fn(y).map(h => H.holidayEvent(us, h))
  const old = process.env.B_BARE
  const { peers, launch, stop, check, until, finish } = await createEngines({ prefix: 'holidays' })
  try {
    const env = old ? { PEARCAL_E2E_BARE: old } : {}
    await launch('A', env); await launch('B', env)
    let { A, B } = peers
    const list = async p => (await p.call('listEvents')).filter(e => e.id.startsWith('holiday-'))
    const next = async p => (await list(p)).filter(e => year(2028).some(h => h.id === e.id))
    const start = async p => p.call('addHolidays', H.planNewHolidayYears(await list(p), ['us'], [2027, 2028]))

    await A.call('updateProfile', { name: 'Ana', onboardingComplete: true })
    await A.call('enablePersonalSync')
    for (const ev of year(2027)) await A.call('putEvent', ev)
    await B.call('consumePairLink', (await A.call('startPairing')).url)
    check('linked', !!await until(async () => (await B.call('getPersonalSyncStatus'))?.writable, 60000))
    check('this year is on both', !!await until(async () => (await list(B)).length === 11, 60000))
    if (old) { await stop('A'); await launch('A'); A = peers.A }

    const added = await Promise.all(old ? [start(A)] : [start(A), start(B)])
    check('each device adds the new year', added.every(l => l.length === 11), added.map(l => l.length).join())
    const eleven = async p => (await next(p)).length === 11
    check('both have the new year once', !!await until(async () => await eleven(A) && await eleven(B), 90000), (await next(A)).length + ' and ' + (await next(B)).length)

    const [gone, changed] = await next(A)
    await A.call('deleteEvent', gone.date, gone.id)
    await A.call('putEvent', { ...changed, title: 'Family dinner' })
    const right = async p => { const l = await next(p); return l.length === 10 && l.some(e => e.title === 'Family dinner') }
    check('a deleted and a changed one arrive on the other device', !!await until(() => right(B), 60000))
    if (!old) check('starting again adds nothing', (await start(B)).length === 0 && (await B.call('addHolidays', [gone])).length === 0)
    await new Promise(resolve => setTimeout(resolve, 5000))
    check('and stay that way', await right(A) && await right(B), (await next(A)).length + ' and ' + (await next(B)).length)
  } catch (e) {
    check('ran to the end', false, e.message)
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
