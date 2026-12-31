// Up to three reminders, in the event form and as the default in Settings.
import { useState } from 'react'
import { UNIT_MULTIPLIER, MAX_REMINDER_MINUTES } from '../../lib/reminders.js'
import { REMINDER_OPTIONS } from '../lib/reminderOptions.js'

// How a time that is not in the list reads: 180 is 3 hours.
function customFrom (minutes) {
  const unit = ['weeks', 'days', 'hours', 'minutes'].find(u => minutes % UNIT_MULTIPLIER[u] === 0)
  return { text: String(minutes / UNIT_MULTIPLIER[unit]), unit, minutes }
}

function ReminderRow ({ value, taken, onChange, onRemove, inputBase, btnBase }) {
  // What was typed, so 60 minutes does not turn into 1 hour halfway. It counts
  // only while it still belongs to `value`: rows move up when one is removed.
  const [typed, setTyped] = useState(null)
  const custom = typed?.minutes === value ? typed
    : REMINDER_OPTIONS.some(o => o.value === value) ? null : customFrom(value)

  function setCustom (text, unit) {
    const n = parseInt(text, 10)
    const minutes = n >= 1 ? Math.min(MAX_REMINDER_MINUTES, n * UNIT_MULTIPLIER[unit]) : value
    setTyped({ text, unit, minutes })
    if (minutes !== value) onChange(minutes)
  }

  function pick (v) {
    if (v === 'custom') { setTyped(customFrom(180)); onChange(180) } else { setTyped(null); onChange(Number(v)) }
  }

  return (
    <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
      {custom && (<>
        <input type="number" min={1} value={custom.text} aria-label="How long before"
               onChange={e => setCustom(e.target.value, custom.unit)}
               // An empty or too large number goes back to what is stored.
               onBlur={() => { if (parseInt(custom.text, 10) * UNIT_MULTIPLIER[custom.unit] !== value) setTyped(customFrom(value)) }}
               style={{ ...inputBase, width: 70, flexShrink: 0 }} />
        <select value={custom.unit} aria-label="Unit" onChange={e => setCustom(custom.text, e.target.value)}
                style={{ ...inputBase, flex: 1 }}>
          <option value="minutes">minutes before</option>
          <option value="hours">hours before</option>
          <option value="days">days before</option>
          <option value="weeks">weeks before</option>
        </select>
      </>)}
      {!custom && (
        <select value={value} aria-label="Reminder" onChange={e => pick(e.target.value)} style={{ ...inputBase, flex: 1 }}>
          {REMINDER_OPTIONS.map(o => (
            <option key={o.value} value={o.value} disabled={taken.includes(o.value) && o.value !== value}>{o.label}</option>
          ))}
          <option value="custom">Custom…</option>
        </select>
      )}
      <button onClick={onRemove} aria-label="Remove reminder" style={{ ...btnBase, padding: '0 12px' }}>×</button>
    </div>
  )
}

export function ReminderRows ({ reminders, setReminders, inputBase, btnBase }) {
  return (
    <>
      {reminders.map((r, i) => (
        <ReminderRow key={i} value={r} taken={reminders} inputBase={inputBase} btnBase={btnBase}
          onChange={v => setReminders(reminders.map((x, j) => j === i ? v : x))}
          onRemove={() => setReminders(reminders.filter((_, j) => j !== i))} />
      ))}
      {reminders.length < 3 && REMINDER_OPTIONS.some(o => !reminders.includes(o.value)) && (
        <button onClick={() => { const next = REMINDER_OPTIONS.find(o => !reminders.includes(o.value)); if (next) setReminders([...reminders, next.value]) }}
                style={{ ...btnBase, fontSize: 12, padding: '5px 10px' }}>
          + Add reminder
        </button>
      )}
    </>
  )
}
