// Web calendar reminders between two linked devices, and next to an older one.
//
//   node test/harness/web-calendar-reminders.js
//   OLD_BARE=/path/to/v1.0.66/src/bare.js node test/harness/web-calendar-reminders.js

const { createEngines } = require('./engines.js')

const TZ = 'America/Chicago'
const p = n => String(n).padStart(2, '0')
function ics (n) { // n events, one an hour, from tomorrow 10:00 UTC
  const t0 = new Date(); t0.setUTCDate(t0.getUTCDate() + 1); t0.setUTCHours(10, 0, 0, 0)
  const out = ['BEGIN:VCALENDAR']
  for (let i = 0; i < n; i++) {
    const d = new Date(t0.getTime() + i * 3600000)
    const s = d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + 'T' + p(d.getUTCHours())
    out.push('BEGIN:VEVENT', 'UID:' + i, 'SUMMARY:web ' + i, 'DTSTART:' + s + '0000Z', 'DTEND:' + s + '3000Z', 'END:VEVENT')
  }
  return { text: out.concat('END:VCALENDAR').join('\r\n'), first: t0.getTime() }
}

async function main () {
  const E = await createEngines({ prefix: 'web-rem' })
  const { peers, launch, check, until, finish } = E
  try {
    await launch('A')
    await launch('B', process.env.OLD_BARE ? { PEARCAL_E2E_BARE: process.env.OLD_BARE } : undefined)
    const { A, B } = peers
    await A.call('updateProfile', { name: 'A', onboardingComplete: true })
    await A.call('enablePersonalSync')
    await B.call('consumePairLink', (await A.call('startPairing')).url)
    check('devices pair', !!await until(async () => (await B.call('listLinkedDevices').catch(() => []))?.length >= 2, 120000))
    check('B can write', !!await until(async () => (await B.call('getPersonalSyncStatus'))?.writable, 120000))

    const alerts = async e => (await e.call('computeUpcomingReminders', 50, TZ)).filter(t => String(t.eventId).startsWith('web-'))
    const sub = await A.call('putSubscription', { url: 'https://example.com/a.ics', name: 'Web', color: '#4BBDCC' })
    const feed = ics(60)
    await A.call('putSubscriptionFeed', sub.id, { url: sub.url, text: feed.text })
    check('no alerts while the switch is off', (await alerts(A)).length === 0)

    const on = await A.call('putSubscription', { ...sub, reminders: true })
    const got = await alerts(A)
    check('20 alerts when it is on', got.length === 20)
    check('the first is 15 minutes before, the second at the start', got[0]?.fireAt === feed.first - 15 * 60000 && got[1]?.fireAt === feed.first)

    const subOnB = async () => (await B.call('listSubscriptions')).find(s => s.id === sub.id)
    if (!process.env.OLD_BARE) {
      check('the switch reaches B', !!await until(async () => (await subOnB())?.reminders === true, 60000))
      await B.call('putSubscriptionFeed', sub.id, { url: sub.url, text: feed.text })
      check('B alerts too', (await alerts(B)).length === 20)
      await B.call('putSubscription', { ...(await subOnB()), reminders: false })
    } else {
      check('the old device has the calendar', !!await until(async () => (await subOnB())?.updatedAt === on.updatedAt, 60000))
      await B.call('putSubscription', { ...(await subOnB()), name: 'Renamed' })
    }
    check('A follows the change from B and stops alerting', !!await until(async () => {
      const s = (await A.call('listSubscriptions')).find(x => x.id === sub.id)
      return s && !s.reminders && (await alerts(A)).length === 0
    }, 60000))
    if (process.env.OLD_BARE) check('A has the new name', (await A.call('listSubscriptions'))[0].name === 'Renamed')
  } finally { await finish() }
}

main().catch(e => { console.error(e); process.exit(1) })
