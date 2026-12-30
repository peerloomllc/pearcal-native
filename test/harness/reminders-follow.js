// TODO #276, #277: a phone works out its reminders again after every change that
// arrives, without a screen asking for it. Ana shares a calendar with Ben, who
// has a phone and a linked tablet. Read from the list the engine sends to be set.
//
//   node test/harness/reminders-follow.js
//   ANA_BARE=<path to an older bare.js> runs Ana on that version.
const { createEngines } = require('./engines.js')

const pad = n => String(n).padStart(2, '0')
const day = plus => { const d = new Date(); d.setDate(d.getDate() + plus); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) }

async function main () {
  const { peers, launch, check, until, finish, failures } = await createEngines({ prefix: 'remfollow' })
  const call = (n, ...a) => peers[n].call(...a)
  // What a device was last told to set for one event: 'MM-DD HH:MM', soonest first.
  const set = async (n, id) => ((await peers[n].ctl('lastData', { event: 'reminders' })) ?? [])
    .filter(a => a.eventId === id)
    .map(a => { const d = new Date(a.fireAt); return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) })
  const becomes = async (label, n, id, want, ms = 40000) => {
    const start = Date.now()
    const ok = await until(async () => JSON.stringify(await set(n, id)) === JSON.stringify(want), ms, 250)
    check(label, !!ok, ok ? ((Date.now() - start) / 1000).toFixed(1) + ' s' : 'has ' + JSON.stringify(await set(n, id)) + ', wanted ' + JSON.stringify(want))
  }
  const at = (d, ...times) => times.map(t => d.slice(5) + ' ' + t)
  const event = (id, g, me, d, start, end) => ({ id, title: id, date: d, allDay: false, start, end, groups: [g], invitees: [], color: '#5DBF8A', creatorId: me, recurrence: 'none', updatedAt: Date.now() })
  const add = async (n, g, e) => { await call(n, 'putEvent', e); await call(n, 'putEvent:sync', g, e) }
  const phone = { PLATFORM: 'android' }
  try {
    await launch('ana', { ...phone, ...(process.env.ANA_BARE ? { PEARCAL_E2E_BARE: process.env.ANA_BARE } : {}) })
    await launch('ben', phone)
    await launch('tablet', { PLATFORM: 'ios' })
    await call('ana', 'updateProfile', { name: 'Ana', onboardingComplete: true })
    await call('ben', 'updateProfile', { name: 'Ben', onboardingComplete: true })
    await call('ben', 'enablePersonalSync')
    await call('tablet', 'consumePairLink', (await call('ben', 'startPairing')).url)
    check('tablet linked', !!await until(async () => (await call('tablet', 'getPersonalSyncStatus'))?.writable, 120000))
    const ana = (await call('ana', 'getProfile')).id
    const ben = (await call('ben', 'getProfile')).id
    const { id: g } = await call('ana', 'createGroup', 'Family', { name: 'Ana', avatar: 'A' })
    const full = await call('ana', 'getGroup', g)
    await call('ben', 'putGroup', full)
    await call('ben', 'joinGroup', full)
    check('tablet has the calendar', !!await until(async () => (await call('tablet', 'getGroup', g))?.id, 60000))

    const [d2, d3] = [day(2), day(3)]
    await add('ana', g, event('dentist', g, ana, d2, '15:00', '16:00'))
    await becomes('new event: default reminder and start on the phone', 'ben', 'dentist', at(d2, '14:45', '15:00'))
    await becomes('the same on the tablet', 'tablet', 'dentist', at(d2, '14:45', '15:00'))

    await add('ana', g, event('dentist', g, ana, d2, '10:00', '11:00'))
    await becomes('moved to 10:00: only the new times', 'ben', 'dentist', at(d2, '09:45', '10:00'))
    await becomes('the same on the tablet', 'tablet', 'dentist', at(d2, '09:45', '10:00'))

    await add('ana', g, { ...event('dentist', g, ana, d3, '10:00', '11:00'), _prevDate: d2 })
    await becomes('moved to another day', 'ben', 'dentist', at(d3, '09:45', '10:00'))

    await call('ben', 'putReminders', 'dentist', [60])
    await becomes('reminder changed on the phone', 'ben', 'dentist', at(d3, '09:00', '10:00'))
    await becomes('arrives on the tablet', 'tablet', 'dentist', at(d3, '09:00', '10:00'))
    await call('tablet', 'putReminders', 'dentist', [])
    await becomes('reminder removed on the tablet arrives on the phone', 'ben', 'dentist', at(d3, '10:00'))
    await add('ana', g, event('dentist', g, ana, d3, '12:00', '13:00'))
    await becomes('moved again: no default reminder comes back', 'ben', 'dentist', at(d3, '12:00'))

    await add('ana', g, event('party', g, ana, d3, '18:00', '22:00'))
    await becomes('second event', 'ben', 'party', at(d3, '17:45', '18:00'))
    await call('ben', 'putRsvp', 'party', ben, 'declined', [g])
    await becomes('declined: nothing on the phone', 'ben', 'party', [])
    await becomes('and nothing on the tablet', 'tablet', 'party', [])

    // Two reminders and the start that fall on the same moments.
    await add('ben', '', { ...event('nine', g, ben, d3, '09:00', '10:00'), groups: [] }).catch(() => {})
    await call('ben', 'putReminders', 'nine', [-1, -2, 1440])
    await becomes('one alert per moment', 'ben', 'nine', [day(2).slice(5) + ' 09:00', d3.slice(5) + ' 09:00'])

    await call('ana', 'deleteEvent', d3, 'dentist')
    await call('ana', 'deleteEvent:sync', g, 'dentist', d3, 'Ana', ana)
    await becomes('deleted: nothing on the phone', 'ben', 'dentist', [])
    await becomes('and nothing on the tablet', 'tablet', 'dentist', [])

    await add('ana', g, event('last', g, ana, d3, '20:00', '21:00'))
    await becomes('third event', 'ben', 'last', at(d3, '19:45', '20:00'))
    await call('ana', 'deleteGroup:sync', g)
    await becomes('calendar deleted: nothing on the phone', 'ben', 'last', [])

    // How far ahead: 400 alerts on Android, 60 on an iPhone.
    for (let i = 0; i < 250; i++) await call('ben', 'putEvent', { ...event('own' + i, '', ben, day(4 + i), '08:00', '09:00'), groups: [] })
    const far = async n => { await call(n, 'refreshReminders', null); return { n: (await peers[n].ctl('lastData', { event: 'reminders' })).length, until: await call(n, 'getRemindersUntil') } }
    await call('ben', 'putReminders', 'own0', [30])
    const a = await far('ben')
    check('all are set on Android', a.n < 400 && a.until === null, JSON.stringify(a))
    for (let i = 250; i < 500; i++) await call('ben', 'putEvent', { ...event('own' + i, '', ben, day(4 + i), '08:00', '09:00'), groups: [] })
    const b = await far('ben')
    check('400 at most, with the day they end', b.n === 400 && b.until > Date.now(), JSON.stringify(b))
    const c = await until(async () => { const r = await far('tablet'); return r.n === 60 && r }, 60000)
    check('60 on an iPhone, with the day they end', !!c && c.until > Date.now() && c.until < b.until, JSON.stringify(c))
  } catch (e) { check('no error', false, e.stack) }
  await finish(failures() ? 1 : 0)
}
main()
