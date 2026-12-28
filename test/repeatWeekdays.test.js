// One event on several weekdays, and "This & Future" when deleting (#257).
const test = require('node:test')
const assert = require('node:assert')

let R, parseIcs, generateIcs
test.before(async () => {
  R = await import('../src/ui-shared/lib/recurring.js')
  const ics = await import('../src/ui-shared/lib/ics.js')
  parseIcs = ics.parseIcs
  generateIcs = ics.generateIcs
})

const ev = (more = {}) => ({ id: 'a', title: 'Gym', date: '2027-01-04', allDay: true, start: '', end: '', groups: [],
  recurrence: 'weekly', recurrenceInterval: 1, recurrenceEnd: '2027-01-20', repeatForever: false, ...more })
const dates = e => R.expandRecurring(e).map(o => o.date)
const TODAY = new Date(2027, 0, 2)
const file = (...l) => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'SUMMARY:Gym', ...l, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')

test('weekly on Monday, Tuesday and Wednesday', () => {
  assert.deepStrictEqual(dates(ev({ recurrenceDays: [3, 1, 2] })),
    ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-18', '2027-01-19', '2027-01-20'])
})

test('every 2 and 3 weeks skips whole weeks, also from the middle of a week and across a new year', () => {
  const two = ['2026-12-30', '2027-01-03', '2027-01-13', '2027-01-17']
  assert.deepStrictEqual(dates(ev({ date: '2026-12-30', recurrence: 'biweekly', recurrenceDays: [0, 3] })), two)
  assert.deepStrictEqual(dates(ev({ date: '2026-12-30', recurrenceInterval: 2, recurrenceDays: [0, 3] })), two)
  assert.deepStrictEqual(dates(ev({ recurrenceInterval: 3, recurrenceEnd: '2027-02-01', recurrenceDays: [1, 5] })),
    ['2027-01-04', '2027-01-08', '2027-01-25', '2027-01-29'])
})

test('Sunday is the last day of the week', () => {
  assert.deepStrictEqual(dates(ev({ date: '2027-01-10', recurrence: 'biweekly', recurrenceEnd: '2027-02-01', recurrenceDays: [0, 1] })),
    ['2027-01-10', '2027-01-18', '2027-01-24', '2027-02-01'])
})

test('one day, no field or a broken field repeats as before', () => {
  const plain = ['2027-01-04', '2027-01-11', '2027-01-18']
  for (const recurrenceDays of [undefined, [], [1], [1, 1], 'x', [9, 'a'], null]) {
    assert.deepStrictEqual(dates(ev({ recurrenceDays })), plain)
  }
  assert.strictEqual(dates(ev({ recurrence: 'daily', recurrenceDays: [1, 3] })).length, 17)
})

test('a forever series is topped up on all its days', () => {
  const now = new Date(2027, 9, 20)
  const add = R.planForeverExtensions(R.expandRecurring(ev({ recurrenceEnd: '', repeatForever: true, recurrenceDays: [1, 3] })), now)
  assert.ok(add.length > 90)
  assert.ok(add.every(o => [1, 3].includes(R.parseDate(o.date).getDay())))
  assert.strictEqual(new Set(add.map(o => o.date)).size, add.length)
})

test('what the form saves: the own day is included, one day saves no list', () => {
  assert.deepStrictEqual(R.withRepeatDays(ev({ recurrenceDays: [5, 3] })).recurrenceDays, [1, 3, 5])
  for (const e of [ev({ recurrenceDays: [] }), ev({ recurrenceDays: [1] }), ev(), ev({ recurrence: 'monthly', recurrenceDays: [1, 2] })]) {
    assert.ok(!('recurrenceDays' in R.withRepeatDays(e)))
  }
  assert.deepStrictEqual(R.moveRepeatDay([1, 3], '2027-01-04', '2027-01-05').sort(), [2, 3])
  assert.deepStrictEqual(R.moveRepeatDay([1, 3], '2027-01-04', '2027-01-06'), [1, 3])
  assert.strictEqual(R.moveRepeatDay(undefined, '2027-01-04', '2027-01-06'), undefined)
})

test('a series made again starts on a chosen day', () => {
  assert.strictEqual(R.firstRepeatDate('2027-01-04', ev({ date: '2027-01-13' })), '2027-01-06')
  assert.strictEqual(R.firstRepeatDate('2027-01-04', ev({ recurrenceDays: [1, 3] })), '2027-01-04')
})

test('deleting this and future', () => {
  const series = R.expandRecurring(ev({ recurrenceEnd: '', repeatForever: true, recurrenceDays: [1, 3] }))
  const other = { ...ev(), id: 'b', recurrenceId: 'b' }
  const shadow = { ...series[4], id: 'shadow:x', isShadow: true }
  const all = [...series, other, shadow]
  const mid = R.planDeleteFuture(all, series[3])
  assert.strictEqual(mid.gone.length, series.length - 3)
  assert.deepStrictEqual(mid.ended.map(e => [e.date, e.repeatForever, e.recurrenceEnd]),
    ['2027-01-04', '2027-01-06', '2027-01-11'].map(d => [d, false, '2027-01-11']))
  assert.strictEqual(R.planForeverExtensions(mid.ended, new Date(2027, 0, 5)).length, 0)
  assert.deepStrictEqual(R.expandRecurring({ ...mid.ended[0], recurrenceId: undefined }).map(e => e.date), mid.ended.map(e => e.date))
  const first = R.planDeleteFuture(all, series[0])
  assert.deepStrictEqual([first.gone.length, first.ended.length], [series.length, 0])
  const last = R.planDeleteFuture(all, series[series.length - 1])
  assert.deepStrictEqual([last.gone.length, last.ended.length], [1, series.length - 1])
  // An earlier part of the series that already ended keeps its own end.
  const parts = [{ ...series[0], repeatForever: false, recurrenceEnd: '2027-01-05' }, ...series.slice(1)]
  assert.deepStrictEqual(R.planDeleteFuture(parts, series[3]).ended.map(e => e.date), ['2027-01-06', '2027-01-11'])
})

test('calendar files: read, write and read again', () => {
  const [one] = parseIcs(file('DTSTART;VALUE=DATE:20270104', 'RRULE:FREQ=WEEKLY;BYDAY=WE,MO,TU;UNTIL=20270120'), TODAY)
  assert.deepStrictEqual([one.recurrence, one.recurrenceDays], ['weekly', [1, 2, 3]])
  const occs = R.expandRecurring({ ...one, id: 'i', groups: [] })
  assert.strictEqual(occs.length, 9)
  const text = generateIcs(occs)
  assert.strictEqual(text.match(/BEGIN:VEVENT/g).length, 1)
  assert.match(text, /RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE;UNTIL=20270120/)
  const [back] = parseIcs(text, TODAY)
  assert.deepStrictEqual(dates({ ...back, id: 'j' }), occs.map(o => o.date))
})

test('calendar files: COUNT counts every day, one BYDAY saves no list', () => {
  const [c] = parseIcs(file('DTSTART;VALUE=DATE:20270104', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5'), TODAY)
  assert.strictEqual(c.recurrenceEnd, '2027-01-18')
  const [m] = parseIcs(file('DTSTART;VALUE=DATE:20270104', 'RRULE:FREQ=WEEKLY;BYDAY=MO,MO;COUNT=5'), TODAY)
  assert.ok(!('recurrenceDays' in m))
})

test('calendar files: rules PearCal cannot follow come in once', () => {
  const rec = (r) => parseIcs(file('DTSTART;VALUE=DATE:20270104', 'RRULE:' + r), TODAY)[0].recurrence
  assert.strictEqual(rec('FREQ=WEEKLY;BYDAY=TU,WE;COUNT=5'), undefined) // not on its own start day
  assert.strictEqual(rec('FREQ=WEEKLY;BYDAY=1MO,TU;COUNT=5'), undefined)
  assert.strictEqual(rec('FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=SU,MO;COUNT=5'), undefined)
  // Google writes WKST=SU; it only matters when Sunday is one of the days.
  assert.strictEqual(rec('FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=MO,TH;COUNT=5'), 'biweekly')
  assert.strictEqual(rec('FREQ=WEEKLY;WKST=SU;BYDAY=SU,MO;COUNT=5'), 'weekly')
})
