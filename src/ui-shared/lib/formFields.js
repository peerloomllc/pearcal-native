// The parts of the event form a person can hide (TODO #248, proposal
// proposals/2026-12-24-event-form-fields.md). Hidden ones are listed in
// `profile.hiddenFields`, which stays on this device.

export const FORM_FIELDS = [
  { key: 'repeat',      label: 'Repeat' },
  { key: 'reminders',   label: 'Reminders' },
  { key: 'groups',      label: 'Groups' },
  { key: 'busyTime',    label: 'Share busy time', phoneOnly: true },
  { key: 'meetingLink', label: 'Meeting link' },
  { key: 'location',    label: 'Location' },
  { key: 'notes',       label: 'Notes' },
  { key: 'privateNote', label: 'Private notes' },
  { key: 'whoCanEdit',  label: 'Who can edit' },
]

export function hiddenFields (profile) {
  return Array.isArray(profile?.hiddenFields) ? profile.hiddenFields : []
}

// The list to save after a switch changes. Names this version does not know stay.
export function setFieldShown (profile, key, shown) {
  const rest = hiddenFields(profile).filter(k => k !== key)
  return shown ? rest : [...rest, key]
}

// The default reminder alone is not worth showing a hidden field for.
export function remindersFilled (reminders, profile) {
  const def = typeof profile?.defaultReminder === 'number' ? profile.defaultReminder : 15
  return reminders.join() !== (def > 0 ? String(def) : '')
}

// `filled` has a key for each field this form has right now, true when there is
// something in it. `seen` collects those, so emptying a field does not make it
// disappear.
export function visibleFields (hidden, filled, seen, all) {
  for (const k of Object.keys(filled)) if (filled[k]) seen.add(k)
  const shown = key => all || !hidden.includes(key) || seen.has(key)
  return { shown, more: Object.keys(filled).some(k => !shown(k)) }
}
