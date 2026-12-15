// TODO #198 - timed events that span several days.
// Pure helpers in src/ui-shared/lib/timedSpan.js.
const test = require('node:test')
const assert = require('node:assert/strict')

const lib = () => import('../src/ui-shared/lib/timedSpan.js')
const NYE = { date: '2026-12-31', start: '23:00', endDate: '2027-01-02', end: '02:00' }

test('#198: a three-day timed event splits into first, middle and last pieces', async () => {
  const { timedSliceOn } = await lib()
  assert.deepEqual(timedSliceOn(NYE, '2026-12-31'), { startMin: 1380, endMin: 1440, first: true, last: false })
  assert.deepEqual(timedSliceOn(NYE, '2027-01-01'), { startMin: 0, endMin: 1440, first: false, last: false })
  assert.deepEqual(timedSliceOn(NYE, '2027-01-02'), { startMin: 0, endMin: 120, first: false, last: true })
  assert.equal(timedSliceOn(NYE, '2026-12-30'), null)
  assert.equal(timedSliceOn(NYE, '2027-01-03'), null)
})

test('#198: a single-day event is one piece', async () => {
  const { timedSliceOn, isTimedMultiDay } = await lib()
  const ev = { date: '2026-05-01', start: '09:00', end: '10:30', endDate: '' }
  assert.deepEqual(timedSliceOn(ev, '2026-05-01'), { startMin: 540, endMin: 630, first: true, last: true })
  assert.equal(isTimedMultiDay(ev), false)
})

test('#198: an old overnight record (end before start, no endDate) ends next day', async () => {
  const { timedSliceOn, timedEndDate, isTimedMultiDay } = await lib()
  const shift = { date: '2026-03-07', start: '23:00', end: '07:00', endDate: '' }
  assert.equal(timedEndDate(shift), '2026-03-08')
  assert.equal(isTimedMultiDay(shift), true)
  assert.deepEqual(timedSliceOn(shift, '2026-03-07'), { startMin: 1380, endMin: 1440, first: true, last: false })
  assert.deepEqual(timedSliceOn(shift, '2026-03-08'), { startMin: 0, endMin: 420, first: false, last: true })
})

test('#198: an event ending exactly at midnight does not show on the next day', async () => {
  const { timedSliceOn } = await lib()
  const ev = { date: '2026-06-01', start: '22:00', endDate: '2026-06-02', end: '00:00' }
  assert.deepEqual(timedSliceOn(ev, '2026-06-01'), { startMin: 1320, endMin: 1440, first: true, last: true })
  assert.equal(timedSliceOn(ev, '2026-06-02'), null)
})

test('#198: wall-clock arithmetic across a DST change and a month end', async () => {
  const { timedSliceOn, addDays } = await lib()
  assert.equal(addDays('2026-03-07', 1), '2026-03-08')
  assert.equal(addDays('2026-02-28', 1), '2026-03-01')
  assert.equal(addDays('2028-02-28', 1), '2028-02-29')
  const ev = { date: '2026-03-07', start: '20:00', endDate: '2026-03-09', end: '08:00' }
  assert.deepEqual(timedSliceOn(ev, '2026-03-08'), { startMin: 0, endMin: 1440, first: false, last: false })
})

test('#198: endsBeforeStart flags an end that is not after the start', async () => {
  const { endsBeforeStart } = await lib()
  assert.equal(endsBeforeStart(NYE), false)
  assert.equal(endsBeforeStart({ date: '2026-12-31', start: '23:00', endDate: '', end: '01:00' }), true)
  assert.equal(endsBeforeStart({ date: '2026-12-31', start: '23:00', endDate: '', end: '23:00' }), true)
  assert.equal(endsBeforeStart({ date: '2026-12-31', start: '09:00', endDate: '', end: '10:00' }), false)
})

test('#198: moving the start keeps the length, across days', async () => {
  const { moveStartKeepLength } = await lib()
  // 27 hours long. Start one hour later and the end moves one hour too.
  assert.deepEqual(moveStartKeepLength(NYE, '2026-12-31', '23:30'), { endDate: '2027-01-02', end: '02:30' })
  // Moving the date moves the end date.
  assert.deepEqual(moveStartKeepLength(NYE, '2027-01-05', '23:00'), { endDate: '2027-01-07', end: '02:00' })
  // A one-hour event pushed past midnight ends the next day.
  assert.deepEqual(moveStartKeepLength({ date: '2026-05-01', start: '09:00', end: '10:00', endDate: '' }, '2026-05-01', '23:30'),
    { endDate: '2026-05-02', end: '00:30' })
  // Bad or missing end falls back to one hour.
  assert.deepEqual(moveStartKeepLength({ date: '2026-05-01', start: '09:00', end: '', endDate: '' }, '2026-05-01', '10:00'),
    { endDate: '', end: '11:00' })
})

test('#198: .ics round-trip keeps the end date of a timed event', async () => {
  const { parseIcs, generateIcs } = await import('../src/ui-shared/lib/ics.js')
  const out = generateIcs([{ id: 'nye', title: 'NYE', allDay: false, recurrence: 'none', ...NYE }])
  assert.match(out, /DTSTART:20261231T230000/)
  assert.match(out, /DTEND:20270102T020000/)
  const [ev] = parseIcs(out)
  assert.equal(ev.date, '2026-12-31')
  assert.equal(ev.start, '23:00')
  assert.equal(ev.endDate, '2027-01-02')
  assert.equal(ev.end, '02:00')
})

test('#198: an old overnight record exports its DTEND on the next day', async () => {
  const { generateIcs } = await import('../src/ui-shared/lib/ics.js')
  const out = generateIcs([{ id: 's', title: 'Shift', allDay: false, recurrence: 'none', date: '2026-03-07', start: '23:00', end: '07:00', endDate: '' }])
  assert.match(out, /DTEND:20260308T070000/)
})

test('#198: a same-day timed .ics event gets no endDate', async () => {
  const { parseIcs } = await import('../src/ui-shared/lib/ics.js')
  const [ev] = parseIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:x\nDTSTART:20260501T090000\nDTEND:20260501T100000\nEND:VEVENT\nEND:VCALENDAR\n')
  assert.equal(ev.endDate, undefined)
})
