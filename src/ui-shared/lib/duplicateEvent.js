// The fields a copy of an event keeps. The rest belongs to the original: its
// repeat rule, RSVPs, private note and author. Desktop copies the same way
// (duplicateOf in src/ui-desktop/App.jsx).
const KEEP = ['title', 'date', 'endDate', 'allDay', 'start', 'end', 'groups', 'invitees', 'color', 'colors',
  'calendarId', 'desc', 'location', 'meetingLink', 'editPermission']

export function duplicateEvent (ev, id, profileId) {
  const copy = { id, creatorId: profileId ?? 'unknown', invitees: [], groups: [], reminder: 0, rsvpEnabled: false,
    recurrence: 'none', recurrenceId: '', recurrenceEnd: '', recurrenceNth: 0, recurrenceWeekday: 0, recurrenceInterval: 1 }
  for (const k of KEEP) if (ev[k] !== undefined) copy[k] = ev[k]
  return copy
}
