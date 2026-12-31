// Agenda view: events in one scrolling list, day by day, from the selected date
// on. Clicking an event opens the inspector, right-click its menu.

import { useMemo, useState } from 'react'
import { derivedEventColors, leftStripeStyle, formatTime } from '../../ui-shared/index.js'
import { isTimedMultiDay, timedSliceOn } from '../../ui-shared/lib/timedSpan.js'
import { agendaDays } from '../lib/agendaDays.js'
import { localDate } from './NowLine.jsx'

// Repeating events and web calendars can fill years, so days are drawn in
// batches as the list is scrolled.
const BATCH = 60

function dayLabel (day, today) {
  const text = new Date(day + 'T12:00:00').toLocaleDateString('en-US',
    { weekday: 'long', month: 'long', day: 'numeric', ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) })
  return day === today ? 'Today · ' + text : text
}

function timeLabel (ev, day, use24h) {
  if (ev.allDay || !ev.start) return 'All day'
  if (isTimedMultiDay(ev)) {
    const s = timedSliceOn(ev, day)
    if (s.first) return 'from ' + formatTime(ev.start, use24h)
    return s.last ? 'until ' + formatTime(ev.end, use24h) : 'All day'
  }
  return formatTime(ev.start, use24h) + (ev.end ? '–' + formatTime(ev.end, use24h) : '')
}

export function AgendaView ({ tokens, events, groupsById, myRsvps, selectedDate, use24h, interactions = {} }) {
  const days = useMemo(() => agendaDays(events, selectedDate), [events, selectedDate])
  const [shown, setShown] = useState(BATCH)
  const today = localDate(new Date())

  function onScroll (e) {
    const el = e.currentTarget
    if (shown < days.length && el.scrollHeight - el.scrollTop - el.clientHeight < 800) setShown(n => n + BATCH)
  }

  return (
    <div onScroll={onScroll} style={{ flex: 1, overflowY: 'auto', padding: '0 24px 24px' }}>
      {days.slice(0, shown).map(({ day, events: list }) => (
        <section key={day} data-agenda-day={day}>
          <div style={{
            position: 'sticky', top: 0, zIndex: 2, background: tokens.bg,
            padding: '14px 0 6px', marginBottom: 6, borderBottom: `1px solid ${tokens.border}`,
            fontSize: 12, fontWeight: 600, color: day === today ? tokens.accent : tokens.muted,
          }}>
            {dayLabel(day, today)}
          </div>
          {list.length === 0 && (
            <div style={{ fontSize: 13, color: tokens.muted, padding: '6px 0' }}>No events</div>
          )}
          {list.map(ev => (
            <AgendaRow key={ev.id} ev={ev} day={day} past={day < today} tokens={tokens} groupsById={groupsById}
                       declined={myRsvps[ev.id] === 'declined'} use24h={use24h} interactions={interactions} />
          ))}
        </section>
      ))}
    </div>
  )
}

function AgendaRow ({ ev, day, past, tokens, groupsById, declined, use24h, interactions }) {
  const groups = (ev.groups ?? []).map(id => groupsById.get(id)).filter(Boolean)
  const details = [ev.location, groups.map(g => g.name).join(', ')].filter(Boolean).join(' · ')
  return (
    <div data-event-id={ev.id} role="button" tabIndex={0}
      onClick={e => interactions.onEventClick?.(ev, e.clientX, e.clientY)}
      onContextMenu={e => { e.preventDefault(); interactions.onEventContextMenu?.(ev, e.clientX, e.clientY) }}
      style={{
        display: 'flex', alignItems: 'baseline', gap: 16,
        padding: '8px 12px', marginBottom: 6,
        background: past ? tokens.bg : tokens.surface, border: `1px solid ${tokens.border}`, borderRadius: 6,
        cursor: 'pointer',
        ...leftStripeStyle(derivedEventColors(ev, groups), 4),
      }}>
      <div style={{ width: 130, flexShrink: 0, fontSize: 12, color: tokens.muted, fontVariantNumeric: 'tabular-nums' }}>
        {timeLabel(ev, day, use24h)}
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: declined || past ? tokens.muted : tokens.text, overflowWrap: 'anywhere', textDecoration: declined ? 'line-through' : 'none' }}>
          {ev.title}
        </div>
        {details && (
          <div style={{ fontSize: 12, color: tokens.muted, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {details}
          </div>
        )}
      </div>
    </div>
  )
}
