// Times in calendar files written in another time zone (TODO #238).
process.env.TZ = 'America/Chicago'
const test = require('node:test')
const assert = require('node:assert/strict')

const TODAY = new Date(2026, 5, 15)
const file = (...l) => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:u1', 'SUMMARY:x', ...l, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
const read = async (...l) => (await import('../src/ui-shared/lib/ics.js')).parseIcs(file(...l), TODAY)[0]
const feed = async (...l) => (await import('../src/ui-shared/hooks/useWebCalendars.js')).feedEvents({ id: 's' }, file(...l), TODAY)
const span = e => [e.date, e.start, e.endDate || '', e.end].join(' ').replace(/ +/g, ' ')

test('UTC and named zones become local time, in winter and summer', async () => {
  assert.equal(span(await read('DTSTART:20261224T150000Z', 'DTEND:20261224T160000Z')), '2026-12-24 09:00 10:00')
  assert.equal(span(await read('DTSTART:20260701T150000Z', 'DTEND:20260701T160000Z')), '2026-07-01 10:00 11:00')
  assert.equal(span(await read('DTSTART;TZID=Europe/Berlin:20261224T150000', 'DTEND;TZID=Europe/Berlin:20261224T160000')), '2026-12-24 08:00 09:00')
  assert.equal(span(await read('DTSTART;TZID=Asia/Kolkata:20261224T150000', 'DTEND;TZID=Asia/Kolkata:20261224T160000')), '2026-12-24 03:30 04:30')
})

test('Outlook names, quotes and path prefixes are understood', async () => {
  for (const tz of ['W. Europe Standard Time', '"Europe/Berlin"', '/freeassociation.sourceforge.net/Europe/Berlin']) {
    assert.equal((await read('DTSTART;TZID=' + tz + ':20261224T150000')).start, '08:00', tz)
  }
})

test('times without a zone, in an unknown zone or in our own zone stay as written', async () => {
  for (const p of ['', ';TZID=Somewhere', ';TZID=America/Chicago']) {
    const e = await read('DTSTART' + p + ':20261224T150000', 'DTEND' + p + ':20261224T160000')
    assert.equal(span(e), '2026-12-24 15:00 16:00')
    assert.ok(!('zone' in e))
  }
  const day = await read('DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261225')
  assert.equal(day.date, '2026-12-24'); assert.equal(day.allDay, true)
})

test('the day moves with the time', async () => {
  assert.equal(span(await read('DTSTART:20261225T030000Z', 'DTEND:20261225T040000Z')), '2026-12-24 21:00 22:00')
  assert.equal(span(await read('DTSTART:20261225T050000Z', 'DTEND:20261225T070000Z')), '2026-12-24 23:00 2026-12-25 01:00')
  assert.equal(span(await read('DTSTART:20261224T230000Z', 'DTEND:20261225T010000Z')), '2026-12-24 17:00 19:00')
})

test('a flight that lands in another zone', async () => {
  assert.equal(span(await read('DTSTART;TZID=America/Chicago:20261224T170000', 'DTEND;TZID=Europe/Berlin:20261225T090000')), '2026-12-24 17:00 2026-12-25 02:00')
})

test('web calendar: each date of a series is converted on its own', async () => {
  // The US changes its clocks on 2026-03-08, Germany on 2026-03-29.
  const evs = await feed('DTSTART;TZID=Europe/Berlin:20260303T150000', 'DTEND;TZID=Europe/Berlin:20260303T160000', 'RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=5')
  assert.deepEqual(evs.map(span), ['2026-03-03 08:00 09:00', '2026-03-10 09:00 10:00', '2026-03-17 09:00 10:00', '2026-03-24 09:00 10:00', '2026-03-31 08:00 09:00'])
  assert.ok(evs.every(e => !('zone' in e)))
})

test('web calendar: a series that lands on the day before here', async () => {
  const evs = await feed('DTSTART;TZID=Asia/Tokyo:20260602T090000', 'DTEND;TZID=Asia/Tokyo:20260602T100000', 'RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=2')
  assert.deepEqual(evs.map(span), ['2026-06-01 19:00 20:00', '2026-06-08 19:00 20:00'])
})

test('the last day of a series is read in the zone of the event', async () => {
  // Google writes "until 22 December" in Chicago as 05:59:59 UTC the next day.
  const e = await read('DTSTART;TZID=America/Chicago:20261201T090000', 'RRULE:FREQ=DAILY;UNTIL=20261223T055959Z')
  assert.equal(e.recurrenceEnd, '2026-12-22')
})

test('import: a series moves as a whole', async () => {
  const { expandRecurring } = await import('../src/ui-shared/lib/recurring.js')
  const e = await read('DTSTART;TZID=Asia/Tokyo:20260602T090000', 'DTEND;TZID=Asia/Tokyo:20260602T100000', 'RRULE:FREQ=MONTHLY;BYDAY=1TU;COUNT=3')
  assert.equal(span(e), '2026-06-01 19:00 20:00')
  assert.deepEqual(expandRecurring({ id: 'a', ...e }).map(o => o.date), ['2026-06-01', '2026-07-06', '2026-08-03'])
})

test('a repeat on several weekdays moves to our days with its start (#257)', async () => {
  const at = async rule => read('DTSTART;TZID=Asia/Tokyo:20270105T080000', 'RRULE:' + rule)
  // Tuesday and Thursday 08:00 in Tokyo are Monday and Wednesday 17:00 here.
  const e = await at('FREQ=WEEKLY;BYDAY=TU,TH;COUNT=4')
  assert.deepEqual([e.date, e.start, e.recurrenceDays, e.recurrenceEnd], ['2027-01-04', '17:00', [1, 3], '2027-01-13'])
  // Skipping weeks, Monday becomes the Sunday of the week before.
  const skip = await read('DTSTART;TZID=Asia/Tokyo:20270104T080000', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TU;COUNT=4')
  assert.deepEqual([skip.date, skip.recurrence, skip.recurrenceDays], ['2027-01-03', 'none', undefined])
  const web = await feed('DTSTART;TZID=Asia/Tokyo:20270104T080000', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TU;COUNT=4')
  assert.deepEqual(web.map(o => o.date), ['2027-01-03', '2027-01-04', '2027-01-17', '2027-01-18'])
})
