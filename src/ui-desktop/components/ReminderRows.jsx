// Up to three reminders, in the event form and as the default in Settings.
import { REMINDER_OPTIONS } from '../lib/reminderOptions.js'

export function ReminderRows ({ reminders, setReminders, inputBase, btnBase }) {
  return (
    <>
      {reminders.map((r, i) => (
        <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
          <select value={r}
                  onChange={e => { const v = Number(e.target.value); setReminders(reminders.map((x, j) => j === i ? v : x)) }}
                  style={{ ...inputBase, flex: 1 }}>
            {REMINDER_OPTIONS.map(o => (
              <option key={o.value} value={o.value} disabled={reminders.includes(o.value) && o.value !== r}>{o.label}</option>
            ))}
          </select>
          <button onClick={() => setReminders(reminders.filter((_, j) => j !== i))}
                  style={{ ...btnBase, padding: '0 12px' }}>×</button>
        </div>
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
