const test = require('node:test')
const assert = require('node:assert/strict')

test('a copy is a new, single event that belongs to the person copying', async () => {
  const { duplicateEvent } = await import('../src/ui-shared/lib/duplicateEvent.js')
  const ev = {
    id: 'e1_3', title: 'Swim', date: '2026-12-28', endDate: '', allDay: false, start: '09:00', end: '10:00',
    groups: ['g'], invitees: ['m'], color: '#111111', colors: ['#111111'], calendarId: 'default', desc: 'bring towel',
    location: 'Pool', meetingLink: '', editPermission: 'creator', creatorId: 'other', recurrence: 'weekly',
    recurrenceId: 'e1', recurrenceEnd: '2027-06-01', recurrenceInterval: 2, repeatForever: true, rsvpEnabled: true,
    privateNote: 'secret', updatedAt: 5, updatedById: 'other', isShadow: true, sourceEventId: 'x', birthYear: 1990,
  }
  assert.deepEqual(duplicateEvent(ev, 'e2', 'me'), {
    id: 'e2', title: 'Swim', date: '2026-12-28', endDate: '', allDay: false, start: '09:00', end: '10:00',
    groups: ['g'], invitees: ['m'], color: '#111111', colors: ['#111111'], calendarId: 'default', desc: 'bring towel',
    location: 'Pool', meetingLink: '', editPermission: 'creator', creatorId: 'me', reminder: 0, rsvpEnabled: false,
    recurrence: 'none', recurrenceId: '', recurrenceEnd: '', recurrenceNth: 0, recurrenceWeekday: 0, recurrenceInterval: 1,
  })
})
