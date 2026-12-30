// Dates of a series that were skipped, moved or cancelled in the calendar the
// file comes from (TODO #279), and very large files (TODO #281).
process.env.TZ = 'Europe/Berlin'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

let ics, feed, recurring
test.before(async () => {
  ics = await import('../src/ui-shared/lib/ics.js')
  feed = await import('../src/ui-shared/lib/feedEvents.js')
  recurring = await import('../src/ui-shared/lib/recurring.js')
})

const example = name => fs.readFileSync(path.join(__dirname, 'fixtures', 'ics', name + '.ics'), 'utf8')
const file = (...events) => ['BEGIN:VCALENDAR', ...events.flatMap(l => ['BEGIN:VEVENT', ...l, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')
const line = e => [e.date, e.start, e.title].filter(Boolean).join(' ')
const TODAY = new Date(2026, 0, 1)
const fed = (text, today = TODAY) => feed.feedEvents({ id: 's' }, text, today)
// What an import stores.
const imported = (text, today = TODAY) => ics.parseIcs(text, today)
  .flatMap(ev => recurring.expandRecurring({ ...ev, id: ev.uid, recurrenceId: '' }))
const dates = evs => evs.map(e => e.date).sort()

test('Google: skipped weeks are left out and a moved meeting shows once', () => {
  const weekly = ['2017-06-01', '2017-06-08', '2017-06-15', '2017-06-22', '2017-07-27', '2017-08-10']
  for (const evs of [fed(example('google')), imported(example('google'))]) {
    assert.deepEqual(dates(evs), [...weekly.slice(0, 4), '2017-07-03', ...weekly.slice(4), '2017-12-01'])
    assert.match(evs.find(e => e.date === '2017-07-03').title, /^Last meeting in June moved/)
    assert.equal(new Set(evs.map(e => e.id)).size, evs.length)
  }
})

test('Apple: the alarm text does not replace the notes, and exceptions count', () => {
  for (const evs of [fed(example('apple')), imported(example('apple'))]) {
    assert.equal(evs.length, 24)
    assert.ok(evs.every(e => !e.desc))
    assert.ok(evs.some(e => line(e) === '2026-01-27 18:30 Volleyball (moved to Tuesday)'))
    assert.ok(!dates(evs).includes('2026-01-26'), 'the date it was moved from')
    assert.ok(!dates(evs).includes('2026-02-09'), 'a skipped date')
  }
})

test('Outlook: series with many changed dates have one event per date', () => {
  // The numbers are from the Python library recurring-ical-events.
  const evs = fed(example('outlook'), new Date(2020, 10, 1)).filter(e => e.date >= '2020-10-01' && e.date < '2021-04-01')
  assert.equal(evs.length, 112)
  assert.equal(new Set(evs.map(e => line(e))).size, 112)
  assert.ok(!evs.some(e => line(e) === '2020-12-23 09:30 Busy'), 'a skipped date')
  assert.ok(evs.some(e => line(e) === '2020-12-24 10:00 Busy'))
})

const SERIES = ['UID:s', 'SUMMARY:Stand-up', 'DTSTART;TZID=America/New_York:20260105T190000', 'RRULE:FREQ=DAILY;COUNT=5']

test('cancelled events are left out, alone or as one date of a series', () => {
  assert.deepEqual(imported(file(['UID:a', 'SUMMARY:Off', 'DTSTART:20260105T100000', 'STATUS:CANCELLED'])), [])
  const evs = imported(file(SERIES, ['UID:s', 'RECURRENCE-ID;TZID=America/New_York:20260107T190000',
    'DTSTART;TZID=America/New_York:20260107T190000', 'STATUS:CANCELLED']))
  assert.deepEqual(evs.map(line), ['2026-01-06 01:00 Stand-up', '2026-01-07 01:00 Stand-up', '2026-01-09 01:00 Stand-up', '2026-01-10 01:00 Stand-up'])
})

test('exceptions written in UTC match the day in the zone of the series', () => {
  const evs = imported(file([...SERIES, 'EXDATE:20260107T000000Z,20260109T000000Z']))
  assert.deepEqual(dates(evs), ['2026-01-06', '2026-01-08', '2026-01-10'])
})

test('a changed date without a title gets the one of its series', () => {
  const evs = imported(file(['UID:s', 'RECURRENCE-ID;TZID=America/New_York:20260106T190000', 'DTSTART;TZID=America/New_York:20260106T200000'], SERIES))
  assert.ok(evs.some(e => line(e) === '2026-01-07 02:00 Stand-up'))
  assert.equal(evs.length, 5)
})

test('changed dates of a series that is not in the file all come in', () => {
  const one = day => ['UID:s', 'SUMMARY:Only this one', 'RECURRENCE-ID:202601' + day + 'T100000', 'DTSTART:202601' + day + 'T110000']
  assert.equal(new Set(imported(file(one('05'), one('06'))).map(e => e.id)).size, 2)
})

test('importing again adds nothing, also not for a series an older version imported', () => {
  const evs = ics.parseIcs(example('google'), TODAY)
  const again = ids => ics.routeIcsImport(evs, { existingEventIds: ids }).filter(r => !r.skipped).length
  assert.equal(again([]), 3)
  assert.equal(again(evs.map(e => e.uid)), 0)
  assert.equal(again([...new Set(evs.map(e => e.seriesUid ?? e.uid))]), 0)
})

test('a very large calendar is cut to the limit, oldest events first', () => {
  const many = Array.from({ length: 30 }, (_, i) => ['UID:d' + i, 'SUMMARY:Daily ' + i, 'DTSTART:19000101T080000', 'RRULE:FREQ=DAILY;COUNT=999999999'])
  const single = y => ['UID:y' + y, 'SUMMARY:Year ' + y, 'DTSTART;VALUE=DATE:' + y + '0301']
  const events = ics.parseIcs(file(single(1990), single(2030), ...many), TODAY)
  const fit = ics.fitEvents(events, 1000)
  assert.deepEqual(fit.events, events.slice(0, 3))
  assert.equal(fit.occurrences.length, 502)
  assert.equal(fit.left, 29)
  assert.deepEqual(ics.fitEvents(events.slice(0, 2), 1).events.map(e => e.title), ['Year 2030'])
  const daily = Array.from({ length: 200 }, (_, i) => ['UID:f' + i, 'SUMMARY:x', 'DTSTART:20260101T080000', 'RRULE:FREQ=DAILY'])
  const big = feed.readFeed({ id: 's' }, file(...daily), TODAY)
  assert.ok(big.events.length <= ics.MAX_CALENDAR_EVENTS && big.events.length > ics.MAX_CALENDAR_EVENTS - 500)
  assert.ok(big.left > 0)
  assert.equal(feed.readFeed({ id: 's' }, example('apple'), TODAY).left, 0)
})

test('all-day events keep their last day east and west of the date line', () => {
  const text = file(['UID:a', 'SUMMARY:Trip', 'DTSTART;VALUE=DATE:20260105', 'DTEND;VALUE=DATE:20260108'],
    ['UID:b', 'SUMMARY:Day', 'DTEND;VALUE=DATE:20260106', 'DTSTART;VALUE=DATE:20260105'])
  for (const tz of ['Pacific/Auckland', 'Pacific/Tongatapu', 'Pacific/Kiritimati', 'Pacific/Honolulu', 'Europe/Berlin']) {
    process.env.TZ = tz
    const evs = ics.parseIcs(text, new Date(2026, 0, 1))
    assert.deepEqual(evs.map(e => [e.date, e.endDate]), [['2026-01-05', '2026-01-07'], ['2026-01-05', undefined]], tz)
    const out = ics.generateIcs(evs.map(e => ({ ...e, id: e.uid })))
    assert.deepEqual(out.match(/DTEND.*/g).map(l => l.trim()), ['DTEND;VALUE=DATE:20260108', 'DTEND;VALUE=DATE:20260106'], tz)
    assert.equal(recurring.fmtDate(new Date('2026-01-05T12:00:00')), '2026-01-05', tz)
  }
  process.env.TZ = 'Europe/Berlin'
})
