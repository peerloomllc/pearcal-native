// TODO #191: personal data saved on a newly linked device before its personal
// base turns writable must reach the primary once writable.
//
// Two real engines (src/bare.js) on a private DHT.
//   node test/harness/secondary-prewritable-e2e.js

const { createEngines } = require('./engines.js')

async function main () {
  const E = await createEngines({ prefix: 'pcal-191' })
  const { peers, launch, check, until, finish } = E
  try {
    await launch('A')
    await launch('B')
    const A = peers.A
    const B = peers.B

    await A.call('updateProfile', { name: 'Primary', onboardingComplete: true })
    const primaryCal = await A.call('putPersonalCalendar', { name: 'Primary Cal', color: '#4A90D9' })
    const primaryEv = {
      id: 'primary-ev-1', title: 'From Primary', date: '2026-12-15', allDay: true, start: '', end: '',
      groups: [], invitees: [], color: '#4A90D9', calendarId: primaryCal.id, creatorId: 'a', recurrence: 'none',
    }
    await A.call('putEvent', primaryEv)
    await A.call('enablePersonalSync')

    // Also save an item on B before pairing starts (no personal base open yet).
    const prePairEv = {
      id: 'sec-prepair-ev', title: 'Before Pair', date: '2026-12-16', allDay: true, start: '', end: '',
      groups: [], invitees: [], color: '#5DBF8A', creatorId: 'b', recurrence: 'none',
      privateNote: 'Saved before pair',
    }
    await B.call('putEvent', prePairEv)
    await B.call('putReminders', prePairEv.id, [30])

    const snap = await A.call('startPairing')
    check('A starts pairing', !!snap?.url)
    await B.call('consumePairLink', snap.url)

    // Immediately after consumePairLink, write an event, private note, reminder,
    // personal calendar and web calendar subscription without waiting for writable.
    const statusAtWrite = await B.call('getPersonalSyncStatus')
    const earlyCal = await B.call('putPersonalCalendar', { name: 'Early Secondary Cal', color: '#5DBF8A' })
    const earlySub = await B.call('putSubscription', { url: 'https://example.org/early.ics', name: 'Early Feed', color: '#4BBDCC' })
    const earlyEv = {
      id: 'sec-early-ev', title: 'Saved Right After Pair', date: '2026-12-17', allDay: true, start: '', end: '',
      groups: [], invitees: [], color: '#5DBF8A', calendarId: earlyCal.id, creatorId: 'b', recurrence: 'none',
      privateNote: 'Saved while unwritable',
    }
    await B.call('putEvent', earlyEv)
    await B.call('putReminders', earlyEv.id, [15, 60])
    check('B wrote immediately after consumePairLink (writable=' + statusAtWrite?.writable + ')', statusAtWrite?.enabled === true)

    const writable = await until(async () => (await B.call('getPersonalSyncStatus'))?.writable, 120000)
    check('B becomes writable on personal base', !!writable)

    // Pre-pair writes on B must reach A.
    const gotPrePairEv = await until(async () => (await A.call('listEvents')).find(e => e.id === prePairEv.id), 60000)
    check('pre-pair event from B reaches A', gotPrePairEv?.title === 'Before Pair')

    const gotPrePairNote = await until(async () => (await A.call('getPrivateNote', prePairEv.id)) === 'Saved before pair', 60000)
    check('pre-pair private note from B reaches A', !!gotPrePairNote)

    const gotPrePairRem = await until(async () => {
      const r = await A.call('getReminders', prePairEv.id)
      return Array.isArray(r) && r.length === 1 && r[0] === 30 ? r : null
    }, 60000)
    check('pre-pair reminder from B reaches A', !!gotPrePairRem)

    // Post-pair (pre-writable) writes on B must reach A.
    const gotEarlyEv = await until(async () => (await A.call('listEvents')).find(e => e.id === earlyEv.id), 60000)
    check('early post-pair event from B reaches A', gotEarlyEv?.title === 'Saved Right After Pair' && gotEarlyEv?.calendarId === earlyCal.id)

    const gotEarlyNote = await until(async () => (await A.call('getPrivateNote', earlyEv.id)) === 'Saved while unwritable', 60000)
    check('early post-pair private note from B reaches A', !!gotEarlyNote)

    const gotEarlyRem = await until(async () => {
      const r = await A.call('getReminders', earlyEv.id)
      return Array.isArray(r) && r.length === 2 && r[0] === 15 && r[1] === 60 ? r : null
    }, 60000)
    check('early post-pair reminders from B reach A', !!gotEarlyRem)

    const gotEarlyCal = await until(async () => (await A.call('listPersonalCalendars')).find(c => c.id === earlyCal.id), 60000)
    check('early post-pair personal calendar from B reaches A', gotEarlyCal?.name === 'Early Secondary Cal')

    const gotEarlySub = await until(async () => (await A.call('listSubscriptions')).find(s => s.id === earlySub.id), 60000)
    check('early post-pair web subscription from B reaches A', gotEarlySub?.name === 'Early Feed')

    // Primary's pre-existing data also reaches B intact.
    const gotPrimaryEv = await until(async () => (await B.call('listEvents')).find(e => e.id === primaryEv.id), 60000)
    check('primary pre-existing event reaches B', gotPrimaryEv?.title === 'From Primary')
  } catch (e) {
    check('harness ran without throwing', false, e.message)
  }
  await finish()
}

main()
