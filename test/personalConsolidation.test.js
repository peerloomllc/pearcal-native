const test = require('node:test')
const assert = require('node:assert')
const {
  decideEventConsolidation,
  decideTombstoneConsolidation,
  decideReminderConsolidation,
  decideNoteConsolidation,
  decideNoteDeletionConsolidation,
  decideLwwRowConsolidation,
} = require('../src/lib/personalConsolidation.js')
const { newerCalendar } = require('../src/lib/calendars.js')
const { newerSubscription } = require('../src/lib/webCalendars.js')

test('events: primary consolidates unmarked sibling events even if already in view', () => {
  const local = { id: 'e1', date: '2026-12-12', title: 'Dentist', updatedAt: 100 }
  assert.strictEqual(
    decideEventConsolidation({ isPrimary: true, marker: null, local, view: local }),
    'publish'
  )
  assert.strictEqual(
    decideEventConsolidation({ isPrimary: true, marker: { updatedAt: 100 }, local, view: local }),
    'skip'
  )
})

test('events: secondary publishes missing or newer local events and only marks mirrored ones', () => {
  const local = { id: 'e1', date: '2026-12-12', title: 'Dentist', updatedAt: 200 }
  assert.strictEqual(
    decideEventConsolidation({ isPrimary: false, marker: null, local, view: null }),
    'publish'
  )
  assert.strictEqual(
    decideEventConsolidation({ isPrimary: false, marker: null, local, view: { ...local, updatedAt: 100, title: 'Old' } }),
    'publish'
  )
  assert.strictEqual(
    decideEventConsolidation({ isPrimary: false, marker: null, local, view: { ...local, updatedAt: 200 } }),
    'markOnly'
  )
  // Legacy event in view without updatedAt matches by content so secondary does not re-append
  const legacyView = { id: 'e1', date: '2026-12-12', title: 'Dentist' }
  assert.strictEqual(
    decideEventConsolidation({ isPrimary: false, marker: null, local, view: legacyView }),
    'markOnly'
  )
})

test('events: group and shadow events are always skipped', () => {
  assert.strictEqual(
    decideEventConsolidation({
      isPrimary: false,
      marker: null,
      local: { id: 'g1', date: '2026-12-12', groups: ['grp1'], updatedAt: 100 },
      view: null,
    }),
    'skip'
  )
  assert.strictEqual(
    decideEventConsolidation({
      isPrimary: false,
      marker: null,
      local: { id: 's1', date: '2026-12-12', isShadow: true, updatedAt: 100 },
      view: null,
    }),
    'skip'
  )
})

test('tombstones: secondary only publishes deletes when the event still exists in view', () => {
  const tomb = { date: '2026-12-12', ts: 500 }
  assert.strictEqual(
    decideTombstoneConsolidation({ isPrimary: false, marker: null, local: tomb, view: { id: 'e1' } }),
    'publish'
  )
  assert.strictEqual(
    decideTombstoneConsolidation({ isPrimary: false, marker: null, local: tomb, view: null }),
    'markOnly'
  )
  assert.strictEqual(
    decideTombstoneConsolidation({ isPrimary: true, marker: null, local: tomb, view: null }),
    'publish'
  )
  assert.strictEqual(
    decideTombstoneConsolidation({ isPrimary: false, marker: { ts: 500 }, local: tomb, view: { id: 'e1' } }),
    'skip'
  )
})

test('reminders: secondary publishes when view is absent or differs, marks when equal', () => {
  const token = JSON.stringify([15, 60])
  assert.strictEqual(
    decideReminderConsolidation({ isPrimary: false, marker: null, token, view: null }),
    'publish'
  )
  assert.strictEqual(
    decideReminderConsolidation({ isPrimary: false, marker: null, token, view: [15] }),
    'publish'
  )
  assert.strictEqual(
    decideReminderConsolidation({ isPrimary: false, marker: null, token, view: [15, 60] }),
    'markOnly'
  )
  assert.strictEqual(
    decideReminderConsolidation({ isPrimary: true, marker: null, token, view: [15, 60] }),
    'publish'
  )
  assert.strictEqual(
    decideReminderConsolidation({ isPrimary: false, marker: { token }, token, view: null }),
    'skip'
  )
})

test('notes: secondary publishes missing or edited notes and clears stale deletion markers', () => {
  const local = { text: 'Bring ID', updatedAt: 200 }
  assert.strictEqual(
    decideNoteConsolidation({ isPrimary: false, marker: null, local, view: null }),
    'publish'
  )
  assert.strictEqual(
    decideNoteConsolidation({ isPrimary: false, marker: null, local, view: { text: 'Old', updatedAt: 100 } }),
    'publish'
  )
  assert.strictEqual(
    decideNoteConsolidation({ isPrimary: false, marker: null, local, view: { text: 'Bring ID', updatedAt: 200 } }),
    'markOnly'
  )
  assert.strictEqual(
    decideNoteDeletionConsolidation({ isPrimary: false, view: { text: 'Still there', updatedAt: 100 } }),
    'publish'
  )
  assert.strictEqual(
    decideNoteDeletionConsolidation({ isPrimary: false, view: null }),
    'clearMarker'
  )
  assert.strictEqual(
    decideNoteDeletionConsolidation({ isPrimary: true, view: null }),
    'publish'
  )
})

test('calendars and subscriptions: secondary publishes missing or newer rows only', () => {
  const cal = { id: 'c1', name: 'Health', updatedAt: 300 }
  assert.strictEqual(
    decideLwwRowConsolidation({ isPrimary: false, marker: null, local: cal, view: null, pickNewer: newerCalendar }),
    'publish'
  )
  assert.strictEqual(
    decideLwwRowConsolidation({
      isPrimary: false,
      marker: null,
      local: cal,
      view: { id: 'c1', name: 'Old', updatedAt: 200 },
      pickNewer: newerCalendar,
    }),
    'publish'
  )
  assert.strictEqual(
    decideLwwRowConsolidation({
      isPrimary: false,
      marker: null,
      local: cal,
      view: { id: 'c1', name: 'Health', updatedAt: 300 },
      pickNewer: newerCalendar,
    }),
    'markOnly'
  )

  const sub = { id: 's1', url: 'https://example.org/a.ics', name: 'A', updatedAt: 400 }
  assert.strictEqual(
    decideLwwRowConsolidation({ isPrimary: false, marker: null, local: sub, view: null, pickNewer: newerSubscription }),
    'publish'
  )
  assert.strictEqual(
    decideLwwRowConsolidation({
      isPrimary: false,
      marker: null,
      local: sub,
      view: { ...sub, updatedAt: 400 },
      pickNewer: newerSubscription,
    }),
    'markOnly'
  )
})
