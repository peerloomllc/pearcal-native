// The event title, with up to five earlier titles that contain what was typed,
// as on phones. Click one or use the arrow keys and Enter; `onPick` gets the
// latest event with that title.

import { useEffect, useState } from 'react'
import { formatTime } from '../../ui-shared/lib/time.js'

export function TitleInput ({ tokens, inputRef, value, onChange, onPick, db, use24h, style }) {
  const [past, setPast] = useState(new Map()) // title -> its latest event
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  useEffect(() => {
    Promise.resolve(db?.listEvents?.()).then(events => {
      const byTitle = new Map()
      for (const e of events ?? []) {
        if (e.title && (e.updatedAt ?? 0) >= (byTitle.get(e.title)?.updatedAt ?? 0)) byTitle.set(e.title, e)
      }
      setPast(byTitle)
    }).catch(() => {})
  }, [db])

  const q = value.trim().toLowerCase()
  const matches = open && q
    ? [...past.keys()].filter(t => t.toLowerCase().includes(q) && t !== value).slice(0, 5)
    : []

  function pick (t) {
    setOpen(false)
    onPick(past.get(t))
  }

  function onKeyDown (e) {
    if (!matches.length) return
    if (e.key === 'ArrowDown') setActive(i => (i + 1) % matches.length)
    else if (e.key === 'ArrowUp') setActive(i => (i <= 0 ? matches.length : i) - 1)
    else if (e.key === 'Enter' && active >= 0) pick(matches[active])
    else if (e.key === 'Escape') { setOpen(false); e.stopPropagation() } // closes the list, not the form
    else return
    e.preventDefault()
  }

  return (
    <div style={{ position: 'relative' }}>
      <input ref={inputRef} value={value} placeholder="Event title" style={style}
        role="combobox" aria-expanded={matches.length > 0} aria-controls="title-suggestions"
        aria-activedescendant={matches[active] ? 'title-suggestion-' + active : undefined}
        onChange={e => { onChange(e.target.value); setOpen(true); setActive(-1) }}
        onKeyDown={onKeyDown} onBlur={() => setOpen(false)} />
      {matches.length > 0 && (
        <div id="title-suggestions" role="listbox" style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 5, marginTop: 2, overflow: 'hidden',
          background: tokens.surface, border: `1px solid ${tokens.border}`, borderRadius: 5,
          boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
        }}>
          {matches.map((t, i) => {
            const e = past.get(t)
            return (
              <div key={t} id={'title-suggestion-' + i} role="option" aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                // Keeps the cursor in the title.
                onMouseDown={ev => { ev.preventDefault(); pick(t) }}
                style={{
                  display: 'flex', justifyContent: 'space-between', gap: 8, padding: '7px 10px',
                  fontSize: 13, color: tokens.text, cursor: 'pointer',
                  background: i === active ? tokens.border : 'transparent',
                }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t}</span>
                <span style={{ fontSize: 11, color: tokens.muted, flexShrink: 0 }}>
                  {e.allDay ? 'All day' : e.start ? formatTime(e.start, use24h) + ' - ' + formatTime(e.end, use24h) : ''}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
