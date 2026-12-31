// Week view — 7-day grid sharing the DayView's hour gutter on the
// left. Click handlers identical to DayView except date is per-column.

import { useLayoutEffect, useMemo, useRef } from 'react'
import { derivedEventColors, leftStripeStyle, formatTime, expandRecurring } from '../../ui-shared/index.js'
import { buildRowItems, packLanes } from '../lib/multiDayLanes.js'
import { isTimedMultiDay, timedSliceOn } from '../../ui-shared/lib/timedSpan.js'
import { useHourHeight } from '../../ui-shared/hooks/useHourHeight.js'
import { sideBySide } from '../lib/sideBySide.js'
import { useDragCreate, fromMinHHMM } from '../hooks/useDragCreate.js'
import { useDragEvent } from '../hooks/useDragEvent.js'
import { DragPreview } from './DragPreview.jsx'
import { NowLine, openingScrollTop } from './NowLine.jsx'

const HOUR_HEIGHT = 56
const HOUR_PAD_LEFT = 56
const DOW_FULL = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']

function shiftDate (dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + days)
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0')
}

function weekStartFor (dateStr, weekStartDow) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  const offset = (dt.getDay() - weekStartDow + 7) % 7
  dt.setDate(dt.getDate() - offset)
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0')
}

function todayLocal () {
  const t = new Date()
  return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0')
}

function eventsForDate (events, dateStr) {
  const out = []
  for (const ev of events) {
    if (ev.recurrence && ev.recurrence !== 'none' && ev.recurrenceEnd && !ev.recurrenceId) {
      for (const occ of expandRecurring(ev)) if (occ.date === dateStr) out.push(occ)
    } else if (ev.date === dateStr) {
      out.push(ev)
    }
    if (ev.endDate && ev.date !== dateStr && dateStr >= ev.date && dateStr <= ev.endDate) {
      if (!out.some(e => e.id === ev.id)) out.push(ev)
    }
  }
  return out
}

function parseTimeToMinutes (t) {
  if (!t) return 0
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

// Click anywhere within an hour band → top of that hour. See DayView
// for rationale; D4b drag-to-create will use a finer snap.
function topOfHourAtY (y, hourH) {
  const h = Math.max(0, Math.min(23, Math.floor(y / hourH)))
  return String(h).padStart(2, '0') + ':00'
}

function formatHour (h, use24h) {
  if (use24h) return String(h).padStart(2, '0') + ':00'
  if (h === 0) return '12am'
  if (h === 12) return '12pm'
  return (h > 12 ? h - 12 : h) + (h >= 12 ? 'pm' : 'am')
}

function eventGroups (ev, groupsById) {
  return (ev.groups ?? []).map(id => groupsById.get(id)).filter(Boolean)
}

export function WeekView ({ tokens, events, groupsById, myRsvps, selectedDate, setSelectedDate, use24h, weekStart = 0, navDir = 0, pendingCreateRange = null, interactions = {} }) {
  const startDate = useMemo(() => weekStartFor(selectedDate, weekStart), [selectedDate, weekStart])
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => shiftDate(startDate, i)), [startDate])
  const today = todayLocal()
  const colRefs = useRef({})
  const scrollRef = useRef(null)
  const hourH = useHourHeight(HOUR_HEIGHT, scrollRef)
  useLayoutEffect(() => {
    scrollRef.current.scrollTop = openingScrollTop(days.includes(today), hourH)
  }, [startDate])

  // Drag-to-create. dragRange.date scopes the preview to the active
  // column so other columns don't render a stale ghost.
  const drag = useDragCreate({
    snapMin: 30,
    onClick: ({ date, startMin, clientX, clientY }) => {
      const h = Math.floor(startMin / 60)
      interactions.onSlotClick?.(date, String(h).padStart(2, '0') + ':00', '', clientX, clientY)
    },
    onCommit: ({ date, fromMin, toMin, clientX, clientY }) => {
      interactions.onSlotClick?.(date, fromMinHHMM(fromMin), fromMinHHMM(toMin), clientX, clientY)
    },
  })

  // Drag-on-event: move (drag body) or resize (drag bottom 8px). Same
  // hook as DayView; the visual delta lives on the event itself.
  const dragEv = useDragEvent({
    snapMin: 30,
    onClickThrough: (ev, x, y) => interactions.onEventClick?.(ev, x, y),
    onCommit: (info) => interactions.onEventDragCommit?.(info),
  })

  function handleColMouseDown (date, e) {
    const rect = colRefs.current[date]?.getBoundingClientRect()
    drag.start(e, { rect, date, hourHeight: hourH })
  }
  function handleColContextMenu (date, e) {
    if (e.target.closest('[data-event-id]')) return
    e.preventDefault()
    const rect = colRefs.current[date]?.getBoundingClientRect()
    if (!rect) return
    interactions.onSlotContextMenu?.(date, topOfHourAtY(e.clientY - rect.top, hourH), e.clientX, e.clientY)
  }

  // Keyed wrapper so the toolbar arrows / keyboard arrows trigger a
  // one-shot slide-in animation. navDir=±1 picks slide direction; 0
  // skips animation entirely (used for non-directional date changes
  // like palette jumps and MiniMonth clicks).
  const slideClass = navDir > 0 ? 'pearcal-nav-forward'
                  : navDir < 0 ? 'pearcal-nav-back'
                  : ''
  return (
    <div key={startDate} className={slideClass}
         style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{
        display: 'grid', gridTemplateColumns: HOUR_PAD_LEFT + 'px repeat(7, 1fr)',
        borderBottom: `1px solid ${tokens.border}`, background: tokens.bg,
        // The timeline below has scrollbar-gutter: stable to match
        // header alignment regardless of scrollbar visibility. Reserve
        // the same 8px on the header so the 7 day columns line up.
        paddingRight: 8,
      }}>
        <div />
        {days.map(d => {
          const [y, mo, dd] = d.split('-').map(Number)
          const isToday = d === today
          const isSelected = d === selectedDate
          return (
            <button key={d} onClick={() => setSelectedDate(d)} style={{
              padding: '6px 0', borderLeft: `1px solid ${tokens.border}`,
              background: isToday ? tokens.surface : 'transparent',
              border: 'none', borderLeftColor: tokens.border,
              color: isToday ? tokens.accent : tokens.text,
              fontWeight: isSelected ? 600 : 400, fontSize: 12,
              cursor: 'pointer', fontFamily: tokens.font,
            }}>
              <div style={{ fontSize: 12, color: tokens.muted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {DOW_FULL[new Date(y, mo - 1, dd).getDay()]}
              </div>
              <div style={{ fontSize: 15, fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>{dd}</div>
            </button>
          )
        })}
      </div>

      <AllDayRow tokens={tokens} days={days} today={today} events={events} groupsById={groupsById} myRsvps={myRsvps}
                 interactions={interactions} />

      <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', scrollbarGutter: 'stable' }}>
        <div style={{
          display: 'grid', gridTemplateColumns: HOUR_PAD_LEFT + 'px repeat(7, 1fr)',
          height: hourH * 24, position: 'relative',
        }}>
          <div style={{ position: 'relative' }}>
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} style={{
                position: 'absolute', top: h * hourH, right: 8, fontSize: 12, color: tokens.muted,
                fontVariantNumeric: 'tabular-nums', paddingTop: 2,
              }}>
                {formatHour(h, use24h)}
              </div>
            ))}
          </div>

          {days.map(d => (
            <div key={d}
              ref={el => { if (el) colRefs.current[d] = el }}
              onMouseDown={(e) => handleColMouseDown(d, e)}
              onContextMenu={(e) => handleColContextMenu(d, e)}
              style={{
                position: 'relative', borderLeft: `1px solid ${tokens.border}`, height: hourH * 24,
                background: d === today ? tokens.surface : 'transparent',
                cursor: 'crosshair', userSelect: 'none',
              }}>
              {Array.from({ length: 24 }, (_, h) => (
                // Per-cell hover wash — matches Month view's clickable
                // cells. mousedown bubbles to the column for drag-create.
                <div key={h} data-clickable style={{
                  position: 'absolute', top: h * hourH, left: 0, right: 0, height: hourH,
                  borderTop: `1px solid ${tokens.border}`,
                }} />
              ))}
              {sideBySide(eventsForDate(events, d).filter(e => !e.allDay && e.start && timedSliceOn(e, d)), d, hourH).map(({ ev, col, cols }) => (
                <PositionedEvent key={ev.id} ev={ev} col={col} cols={cols} day={d} hourH={hourH} tokens={tokens} groupsById={groupsById} myRsvps={myRsvps}
                                 use24h={use24h} interactions={interactions}
                                 dragState={dragEv.dragState} onDragStart={dragEv.start} />
              ))}
              {drag.dragRange && drag.dragRange.date === d && (
                <DragPreview tokens={tokens} fromMin={drag.dragRange.from} toMin={drag.dragRange.to} hourHeight={hourH} />
              )}
              {/* Ghost while a create-mode modal is open over this column. */}
              {!drag.dragRange && pendingCreateRange && pendingCreateRange.date === d && (
                <DragPreview tokens={tokens} fromMin={pendingCreateRange.from} toMin={pendingCreateRange.to} hourHeight={hourH} />
              )}
              <NowLine day={d} hourHeight={hourH} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function AllDayRow ({ tokens, days, today, events, groupsById, myRsvps, interactions }) {
  // Multi-day all-day events render as a single bar spanning their columns
  // (lane-packed) rather than a chip repeated in every day column.
  const lanes = useMemo(
    () => packLanes(buildRowItems(events.filter(e => e.allDay), days)),
    [events, days.join(',')]
  )
  if (lanes.length === 0) return null
  return (
    <div style={{
      display: 'grid', gridTemplateColumns: HOUR_PAD_LEFT + 'px 1fr',
      borderBottom: `1px solid ${tokens.border}`, background: tokens.bg,
      minHeight: 28,
      // Match the header + timeline scrollbar-gutter so columns align.
      paddingRight: 8,
    }}>
      <div />
      <div style={{ position: 'relative', minHeight: 28 }}>
        {/* Column backgrounds (borders + today wash) behind the lanes. */}
        <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
          {days.map((d, i) => (
            <div key={i} style={{
              borderLeft: `1px solid ${tokens.border}`,
              background: d === today ? tokens.surface : 'transparent',
            }} />
          ))}
        </div>
        <div style={{ position: 'relative', padding: '4px 0', display: 'flex', flexDirection: 'column', gap: 2 }}>
          {lanes.map((lane, li) => (
            <div key={li} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
              {lane.map(seg => {
                const ev = seg.ev
                const colors = derivedEventColors(ev, eventGroups(ev, groupsById))
                const declined = myRsvps[ev.id] === 'declined'
                return (
                  <div key={ev.id} data-event-id={ev.id} role="button" tabIndex={0}
                    onClick={(e) => { e.stopPropagation(); interactions.onEventClick?.(ev, e.clientX, e.clientY) }}
                    onContextMenu={(e) => { e.stopPropagation(); e.preventDefault(); interactions.onEventContextMenu?.(ev, e.clientX, e.clientY) }}
                    style={{
                      gridColumn: `${seg.startCol + 1} / ${seg.endCol + 2}`,
                      // Pin to row 1 so out-of-column-order cards (e.g. an all-day
                      // holiday packed ahead of earlier-column events) don't get
                      // wrapped into a 2nd implicit grid row. See MonthView.
                      gridRow: 1,
                      margin: '0 4px', padding: '2px 6px',
                      background: tokens.surface, border: `1px solid ${tokens.border}`,
                      borderTopLeftRadius: seg.continuesLeft ? 0 : 3,
                      borderBottomLeftRadius: seg.continuesLeft ? 0 : 3,
                      borderTopRightRadius: seg.continuesRight ? 0 : 3,
                      borderBottomRightRadius: seg.continuesRight ? 0 : 3,
                      fontSize: 12, fontWeight: 500,
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      color: declined ? tokens.muted : tokens.text,
                      textDecoration: declined ? 'line-through' : 'none',
                      cursor: 'pointer',
                      ...leftStripeStyle(colors, 3),
                    }}>
                    {seg.continuesLeft ? '◂ ' : ''}{ev.title}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function PositionedEvent ({ ev, col, cols, day, hourH, tokens, groupsById, myRsvps, use24h, interactions, dragState, onDragStart }) {
  // A timed event that ends on a later day (TODO #198) is drawn as the piece
  // that falls on `day`. It opens on click but does not drag: moving or
  // resizing works within one day only.
  const spans = isTimedMultiDay(ev)
  const slice = spans ? timedSliceOn(ev, day) : null
  const startMin = slice ? slice.startMin : parseTimeToMinutes(ev.start)
  const endMin   = slice ? slice.endMin : (ev.end ? parseTimeToMinutes(ev.end) : startMin + 30)
  const isDragged = dragState && dragState.ev.id === ev.id
  let vStart = startMin, vEnd = endMin
  if (isDragged) {
    if (dragState.mode === 'move') {
      vStart = startMin + dragState.deltaMin
      vEnd   = endMin   + dragState.deltaMin
    } else if (dragState.mode === 'top') {
      vStart = Math.min(endMin - 30, startMin + dragState.deltaMin)
    } else {
      vEnd   = Math.max(startMin + 30, endMin + dragState.deltaMin)
    }
  }
  const top    = (vStart / 60) * hourH
  const height = Math.max(20, ((vEnd - vStart) / 60) * hourH)
  const colors = derivedEventColors(ev, eventGroups(ev, groupsById))
  const declined = myRsvps[ev.id] === 'declined'
  function onMouseDown (e) {
    if (spans) { e.stopPropagation(); return }
    onDragStart?.(e, ev, hourH)
  }
  function onClick (e) {
    if (!spans && e.detail) return // the mouse goes through onMouseDown, a key press comes here
    e.stopPropagation()
    interactions.onEventClick?.(ev, e.clientX, e.clientY)
  }
  function onContextMenu (e) { e.stopPropagation(); e.preventDefault(); interactions.onEventContextMenu?.(ev, e.clientX, e.clientY) }
  return (
    <div data-event-id={ev.id} role="button" tabIndex={0} onMouseDown={onMouseDown} onClick={onClick} onContextMenu={onContextMenu} style={{
      position: 'absolute', top, height,
      left: `calc(4px + ${col} * (100% - 6px) / ${cols})`, width: `calc((100% - 6px) / ${cols} - 2px)`,
      background: tokens.surface, border: `1px solid ${tokens.border}`,
      borderRadius: 4, padding: '2px 6px 2px 8px',
      fontSize: 12, overflow: 'hidden',
      color: declined ? tokens.muted : tokens.text, opacity: isDragged ? 0.7 : 1,
      cursor: isDragged && dragState.mode !== 'move' ? 'ns-resize' : (isDragged ? 'grabbing' : 'pointer'),
      zIndex: isDragged ? 10 : 1,
      ...leftStripeStyle(colors, 3),
    }}>
      <div style={{
        fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        textDecoration: declined ? 'line-through' : 'none', pointerEvents: 'none',
      }}>
        {ev.title}
      </div>
      {height >= 30 && (
        <div style={{ color: tokens.muted, fontSize: 12, fontVariantNumeric: 'tabular-nums', pointerEvents: 'none' }}>
          {slice && !slice.first ? (slice.last ? 'until ' + formatTime(ev.end, use24h) : '') : formatTime(ev.start, use24h)}
        </div>
      )}
<div style={{
        position: 'absolute', left: 0, right: 0, top: 0, height: 8, cursor: 'ns-resize',
        display: 'flex', justifyContent: 'center', alignItems: 'center',
      }}>
        {!spans && height >= 30 && <div style={{ width: 16, height: 2, borderRadius: 1, background: tokens.muted, opacity: 0.6 }} />}
      </div>
      <div style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, cursor: 'ns-resize',
        display: 'flex', justifyContent: 'center', alignItems: 'center',
      }}>
        {!spans && height >= 30 && <div style={{ width: 16, height: 2, borderRadius: 1, background: tokens.muted, opacity: 0.6 }} />}
      </div>
    </div>
  )
}
