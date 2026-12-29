// Many events without reminders of their own (holidays, events others share):
// the next reminders are still found quickly (TODO #302), and an event from
// before reminders had rows of their own keeps its reminder.
//
// Usage: node test/harness/reminders-many.js
const { createEngines } = require('./engines.js')

const EVENTS = 3000

async function main () {
  const { launch, peers, check, finish, failures } = await createEngines({ prefix: 'reminders-many' })
  const call = (...a) => peers.phone.call(...a)
  try {
    await launch('phone')
    await call('updateProfile', { name: 'Tim', onboardingComplete: true })
    for (let i = 0; i < EVENTS; i++) {
      await call('putEvent', {
        id: 'e' + i, title: 'Event ' + i, date: '2098-01-' + String(1 + (i % 28)).padStart(2, '0'), allDay: false, start: '10:00', end: '11:00',
        groups: [], invitees: [], color: '#5DBF8A', creatorId: 'x', recurrence: 'none', updatedAt: Date.now(), ...(i === 2800 ? { reminder: 30 } : {})
      })
    }
    await call('putReminders', 'e0', [15])
    const start = Date.now()
    const next = await call('computeUpcomingReminders', 50, 'UTC')
    const took = Date.now() - start
    check('the next reminders of ' + EVENTS + ' events come quickly', took < 5000 && next.length === 50, took + ' ms, ' + next.length)
    check('a reminder with its own row is in there', next.some(r => r.eventId === 'e0' && r.fireAt === Date.parse('2098-01-01T09:45:00Z')), JSON.stringify(next[0]))
    check('an old event keeps its reminder', JSON.stringify(await call('getReminders', 'e2800')) === '[30]')
    check('an event without one has none', JSON.stringify(await call('getReminders', 'e1')) === '[]')
  } catch (e) {
    check('no error', false, e.stack)
  }
  await finish(failures() ? 1 : 0)
}

main()
