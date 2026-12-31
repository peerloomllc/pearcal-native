// Centered modal for create + edit. The form is intentionally simple
// for D4 — title, date, all-day toggle, time range, group multi-select,
// notes, location. Recurring + reminders + RSVP-enable land in later
// phases; the underlying record format already accepts those fields,
// so existing events with them will round-trip safely (we just don't
// expose UI to change them yet).

import { useEffect, useRef, useState } from 'react'
import { useFormFields } from '../../ui-shared/hooks/useFormFields.js'
import { remindersFilled } from '../../ui-shared/lib/formFields.js'
import { defaultReminders } from '../../lib/reminders.js'
import { ReminderRows } from './ReminderRows.jsx'
import { DEFAULT_EVENT_COLOR, inkOn } from '../../ui-shared/lib/colors.js'
import { addDays, timedEndDate, endsBeforeStart, moveStartKeepLength } from '../../ui-shared/lib/timedSpan.js'
import { formatTime } from '../../ui-shared/lib/time.js'
import { withRepeatDays, moveRepeatDay, parseDate } from '../../ui-shared/lib/recurring.js'
import { TitleInput } from './TitleInput.jsx'
import { ScopePrompt } from './ScopePrompt.jsx'
import { canEditEvent, isHolidayEvent as isHoliday } from '../lib/eventPermissions.js'
import { ask, useWindowKeys, windowProps } from '../../ui-shared/index.js'

function makeEventId () {
  return 'e' + Date.now() + Math.floor(Math.random() * 1000)
}

// Smart-default times — match mobile App.jsx's openCreate (line 1205):
// when a slot was clicked we use that snapped time as start and round
// up to the next hour-mark for end; when nothing was clicked (the
// "+ New" button or a month-cell create) start defaults to the next
// hour from now and end is one hour after that.
function nextHourMark (hh) {
  return String((hh + 1) % 24).padStart(2, '0') + ':00'
}
function toMin (hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
function fromMin (mins) {
  const m = ((mins % 1440) + 1440) % 1440
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
}
function defaultsFor (initialStart) {
  if (initialStart) {
    const h = parseInt(initialStart.split(':')[0], 10)
    return { start: initialStart, end: nextHourMark(h) }
  }
  const now = new Date()
  const next = new Date(now.getTime() + (60 - now.getMinutes()) * 60000)
  next.setSeconds(0, 0)
  return {
    start: String(next.getHours()).padStart(2, '0') + ':00',
    end:   nextHourMark(next.getHours()),
  }
}

// Modal layout — width and viewport margin. The modal is always centered
// (TODO #109), so it needs no anchor-position math.
const MODAL_WIDTH  = 460
const MODAL_MARGIN = 16

export function EventModal ({ tokens, mode, initial, anchor, groups, calendars = [], profile, use24h, db, onSave, onDelete, onClose }) {
  // Personal calendar (TODO #189). This form rebuilds the event from its own
  // fields, so the calendar has to be carried explicitly or a save drops it.
  const [calendarId, setCalendarId] = useState(initial?.calendarId || 'default')
  const [title,    setTitle]    = useState(initial?.title ?? '')
  const [date,     setDate]     = useState(initial?.date ?? '')
  const [allDay,   setAllDay]   = useState(initial?.allDay ?? false)
  // `||` instead of `??` here: parent passes empty strings (not undefined)
  // when no slot time was clicked, and we want those to fall through to
  // the smart defaults rather than land in the input as ''.
  const seedTimes = defaultsFor(initial?.start)
  const [start,    setStart]    = useState(initial?.start || seedTimes.start)
  const [end,      setEnd]      = useState(initial?.end   || seedTimes.end)

  // Keep End synced to Start by preserving the current duration. User
  // edits Start → End shifts by the same delta. User edits End → only
  // End changes (and the implicit duration is whatever they set).
  // Standard Apple Calendar / Outlook behavior.
  function handleStartChange (newStart) {
    if (isRecurring) {
      const oldDuration = (toMin(end) - toMin(start) + 1440) % 1440
      setStart(newStart)
      setEnd(fromMin(toMin(newStart) + oldDuration))
      return
    }
    // The end may be on a later day (TODO #198), so move its date too.
    const next = moveStartKeepLength({ date, start, end, endDate: timedEndDate({ date, start, end, endDate }) }, date, newStart)
    setStart(newStart)
    setEnd(next.end)
    setEndDate(next.endDate)
  }
  function handleDateChange (nextDate) {
    if (!allDay && !isRecurring && nextDate && start) {
      setEndDate(moveStartKeepLength({ date, start, end, endDate }, nextDate, start).endDate)
    }
    setDate(nextDate)
  }
  // Events may span multiple days. We store the inclusive end day in
  // `endDate`; '' means single-day. Only surfaced for non-recurring events
  // (matches the mobile UI). Timed events gained it in TODO #198; an old
  // overnight record (end before start, no endDate) opens with its real end day.
  const [endDate,  setEndDate]  = useState(() => {
    const e = initial ?? {}
    if (!e.endDate && !e.allDay && (e.recurrence ?? 'none') === 'none' && !e.recurrenceId && e.start && e.end && e.end < e.start) return timedEndDate(e)
    return e.endDate ?? ''
  })
  const [timeErr,  setTimeErr]  = useState('')
  const [groupIds, setGroupIds] = useState(initial?.groups ?? [])
  const [notes,    setNotes]    = useState(initial?.desc ?? '')
  const [location, setLocation] = useState(initial?.location ?? '')

  // Parity fields (TODO #108) — previously preserved-but-not-editable.
  const [meetingLink,    setMeetingLink]    = useState(initial?.meetingLink ?? '')
  const [editPermission, setEditPermission] = useState(initial?.editPermission ?? 'creator')
  const [invitees,       setInvitees]       = useState(initial?.invitees ?? [])
  const [privateNote,    setPrivateNote]    = useState('')   // loaded async; personal, not synced
  const [reminders,      setReminders]      = useState(() => {
    // New events seed the profile default (matches mobile); editing loads the
    // saved reminders via db below.
    return mode === 'create' ? defaultReminders(profile) : []
  })
  // Guards against saving the async-loaded reminders/private-note before they
  // arrive — otherwise a quick save would wipe existing values.
  const [loaded, setLoaded] = useState(mode === 'create')

  // Load saved reminders + private note for an existing event.
  useEffect(() => {
    if (mode !== 'edit' || !initial?.id || !db) { setLoaded(true); return }
    let alive = true
    Promise.allSettled([
      Promise.resolve(db.getReminders?.(initial.id)).then(r => { if (alive && Array.isArray(r)) setReminders(r) }),
      Promise.resolve(db.getPrivateNote?.(initial.id)).then(t => { if (alive && typeof t === 'string') setPrivateNote(t) }),
    ]).then(() => { if (alive) setLoaded(true) })
    return () => { alive = false }
  }, [mode, initial?.id, db])

  function toggleInvitee (uid) {
    setInvitees(prev => prev.includes(uid) ? prev.filter(x => x !== uid) : [...prev, uid])
  }
  // Members across the selected groups (deduped, excluding myself) — the
  // candidate invitee list. Empty invitees = visible to everyone in the group.
  const inviteCandidates = (() => {
    const seen = new Set(); const out = []
    for (const gid of groupIds) {
      const g = groups.find(x => x.id === gid)
      for (const m of (g?.members ?? [])) {
        if (m.id === profile?.id) continue
        if (!seen.has(m.id)) { seen.add(m.id); out.push(m) }
      }
    }
    return out
  })()

  // RSVP (TODO #108). Creator toggles "request RSVP" and sees the roster;
  // invitees see a going/declined control. Loaded once on open (matches mobile).
  const isEventCreator = !initial?.creatorId || initial.creatorId === profile?.id

  // Event-level edit lock — parity with mobile's `isReadOnly` / `formLocked`
  // (src/ui/App.jsx:4220, :4264). Rule lives in lib/eventPermissions.js because
  // the inspector popover, the right-click menu and drag-to-move need the same
  // answer (#162).
  const isHolidayEvent = mode === 'edit' && isHoliday(initial)
  const isReadOnly = mode === 'edit' && !canEditEvent(initial, profile?.id)
  // Applied to the field groups the lock covers. The RSVP response control and
  // the private note stay live: neither touches the shared event record, and an
  // invitee must still be able to answer a locked event.
  const lockedFields = isReadOnly ? { opacity: 0.45, pointerEvents: 'none' } : undefined

  const [rsvpEnabled,  setRsvpEnabled]  = useState(!!initial?.rsvpEnabled)
  const [myRsvp,       setMyRsvp]       = useState(null)   // own response (non-creator)
  const [rsvpList,     setRsvpList]     = useState([])     // all responses (creator)
  const [rsvpExpanded, setRsvpExpanded] = useState(false)

  useEffect(() => {
    if (mode !== 'edit' || !initial?.id || !rsvpEnabled || !db) return
    let alive = true
    if (isEventCreator) {
      Promise.resolve(db.listRsvps?.(initial.id)).then(r => { if (alive && Array.isArray(r)) setRsvpList(r) }).catch(() => {})
    } else if (profile?.id) {
      Promise.resolve(db.getRsvp?.(initial.id, profile.id)).then(r => { if (alive) setMyRsvp(r?.status ?? 'pending') }).catch(() => {})
    }
    return () => { alive = false }
  }, [mode, initial?.id, rsvpEnabled, isEventCreator, db, profile?.id])

  async function respondRsvp (status) {
    if (!db || mode !== 'edit' || !initial?.id || !profile?.id) return
    setMyRsvp(status)
    try { await db.putRsvp?.(initial.id, profile.id, status, initial.groups ?? []) }
    catch (e) { console.warn('[RSVP-ERR]', e?.message) }
  }

  // Recurrence (parity with mobile — TODO #102). "Custom…" is a UI mode stored
  // as a unit cadence + recurrenceInterval. Editing an existing occurrence
  // prompts for scope (this / future / all) before saving.
  const [recurrence,   setRecurrence]   = useState(initial?.recurrence ?? 'none')
  const [recInterval,  setRecInterval]  = useState(initial?.recurrenceInterval ?? 1)
  const [recEnd,       setRecEnd]       = useState(initial?.recurrenceEnd ?? '')
  const [repeatForever, setRepeatForever] = useState(!!initial?.repeatForever)
  const [recNth,       setRecNth]       = useState(initial?.recurrenceNth ?? 0)
  const [recWeekday,   setRecWeekday]   = useState(initial?.recurrenceWeekday ?? 0)
  // The other weekdays of a weekly repeat; they follow the event's date (#257).
  const [recDays,      setRecDays]      = useState(initial?.recurrenceDays ?? [])
  const daysDateRef = useRef(date)
  useEffect(() => {
    const from = daysDateRef.current
    daysDateRef.current = date
    if (recDays.length && from !== date) setRecDays(moveRepeatDay(recDays, from, date))
  }, [date])
  const [customMode,   setCustomMode]   = useState((initial?.recurrenceInterval ?? 1) > 1)
  const [intervalDraft, setIntervalDraft] = useState(null)
  const [scopePrompt,  setScopePrompt]  = useState(null)  // pending {ev, opts} for a series edit

  const isRecurring = recurrence !== 'none'
  const fields = useFormFields(profile, {
    repeat: isRecurring,
    reminders: loaded && remindersFilled(reminders, profile),
    groups: groupIds.length > 0,
    location: !!location,
    meetingLink: !!meetingLink,
    notes: !!notes,
    privateNote: !!privateNote,
    ...(groupIds.length > 0 && { whoCanEdit: editPermission === 'everyone' }),
  })
  const showEndDate = !isRecurring

  function defaultRecEnd () {
    if (!date) return ''
    const [y, m, d] = date.split('-').map(Number)
    const end = new Date(y + 1, m - 1, d)
    return String(end.getFullYear()) + '-' + String(end.getMonth() + 1).padStart(2, '0') + '-' + String(end.getDate()).padStart(2, '0')
  }
  function handleFreqChange (val) {
    if (val === 'custom') {
      setCustomMode(true)
      if (!['daily', 'weekly', 'monthly', 'yearly'].includes(recurrence)) setRecurrence('daily')
      if (!(recInterval > 1)) setRecInterval(2)
      setIntervalDraft(null)
      if (!recEnd && !repeatForever) setRecEnd(defaultRecEnd())
      return
    }
    setCustomMode(false)
    setIntervalDraft(null)
    if (val === 'none') { setRecurrence('none'); return }
    setRecInterval(1)
    setRecurrence(val)
    if (!recEnd && !repeatForever) setRecEnd(defaultRecEnd())
    if (val === 'monthly-nth' && date) {
      const dt = new Date(date + 'T12:00:00')
      const weekday = dt.getDay()
      let nth = 0; const tmp = new Date(dt.getFullYear(), dt.getMonth(), 1)
      while (tmp <= dt) { if (tmp.getDay() === weekday) nth++; tmp.setDate(tmp.getDate() + 1) }
      setRecNth(nth); setRecWeekday(weekday)
    }
  }

  const titleRef = useRef(null)
  useEffect(() => { titleRef.current?.focus() }, [])

  // Esc-to-close at the modal level — App.jsx wires its own global
  const box = useRef(null)
  useWindowKeys(box, onClose)

  // A suggested title was picked: take over what that event had, as on phones.
  function fillFrom (e) {
    setTitle(e.title)
    setAllDay(!!e.allDay)
    if (!e.allDay && e.start) { setStart(e.start); setEnd(e.end || e.start) }
    if (e.location) setLocation(e.location)
    if (e.meetingLink) setMeetingLink(e.meetingLink)
    const last = e.allDay ? e.endDate : timedEndDate(e)
    const days = last > e.date ? Math.round((Date.parse(last) - Date.parse(e.date)) / 86400000) : 0
    setEndDate(days ? addDays(date, days) : '')
    setTimeErr('')
  }

  function toggleGroup (id) {
    setGroupIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  function handleSave () {
    // No right to modify this one. Mobile returns without writing rather than
    // saving a change the rest of the group will never accept; do the same.
    // Reachable via Enter/keyboard even though the Save button is hidden.
    if (isReadOnly) { onClose(); return }
    const t = title.trim()
    if (!t || !date) return
    if (!allDay && !isRecurring && endsBeforeStart({ date, start, endDate, end })) { setTimeErr('The end must be after the start.'); return }
    let ev = {
      id: initial?.id ?? makeEventId(),
      title: t,
      date,
      allDay,
      start: allDay ? '' : start,
      end:   allDay ? '' : end,
      groups: groupIds,
      // Invitees only meaningful for group events; drop them for personal ones.
      invitees: groupIds.length ? invitees.filter(id => inviteCandidates.some(m => m.id === id)) : [],
      desc: notes,
      location,
      meetingLink: meetingLink.trim(),
      color:       (!groupIds.length && calendars.find(c => c.id === calendarId)?.color) || initial?.color || DEFAULT_EVENT_COLOR,
      colors:      initial?.colors ?? [],
      calendarId,
      creatorId:   initial?.creatorId ?? profile?.id ?? 'unknown',
      recurrence,
      recurrenceId:      initial?.recurrenceId ?? '',
      recurrenceEnd:     recurrence === 'none' ? '' : (repeatForever ? '' : recEnd),
      recurrenceNth:     recNth,
      recurrenceWeekday: recWeekday,
      recurrenceInterval: recurrence === 'none' ? 1 : recInterval,
      repeatForever:     recurrence === 'none' ? false : repeatForever,
      editPermission:    groupIds.length ? editPermission : 'creator',
      // Persist the chosen end day only for multi-day events; a single-day or
      // repeating event clears it back to ''.
      endDate:           (showEndDate && endDate && endDate !== date) ? endDate : '',
      // Only the creator of a group event controls RSVP; otherwise preserve.
      rsvpEnabled:       (isEventCreator && groupIds.length) ? rsvpEnabled : (initial?.rsvpEnabled ?? false),
    }
    // Only write the async-loaded fields once they've actually loaded, so a
    // fast save can't blank them. `privateNote` rides on the event; the bare
    // worklet splits it into its own (un-synced) store on putEvent. Leaving it
    // off the object entirely means putEvent won't touch the existing note.
    if (loaded) ev.privateNote = privateNote
    const opts = loaded ? { reminders } : {}
    ev = withRepeatDays({ ...ev, recurrenceDays: recDays })
    if (mode === 'edit' && initial?.date && initial.date !== date) opts._prevDate = initial.date
    // Editing one occurrence of a series → ask whether to apply to this / future
    // / all before committing (the chosen scope drives regeneration upstream).
    if (mode === 'edit' && initial?.recurrenceId) { setScopePrompt({ ev, opts }); return }
    onSave(ev, opts)
  }

  async function handleDelete () {
    if (isReadOnly) return
    if (mode !== 'edit' || !initial?.id) return
    if (!initial.recurrenceId && !await ask({ title: 'Delete "' + (initial.title ?? 'this event') + '"?', confirmLabel: 'Delete', danger: true })) return
    onDelete(initial.id)
  }

  const inputBase = {
    width: '100%', padding: '7px 10px', borderRadius: 5,
    fontSize: 13, fontWeight: 400,
    border: `1px solid ${tokens.edge}`, background: tokens.bg, color: tokens.text,
    fontFamily: tokens.font, boxSizing: 'border-box', outline: 'none',
  }

  const label = {
    fontSize: 12, fontWeight: 600, color: tokens.muted,
    textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 5,
  }

  const btnBase = {
    padding: '7px 14px', fontSize: 13, fontWeight: 500,
    borderRadius: 5, cursor: 'pointer',
    fontFamily: tokens.font, border: `1px solid ${tokens.border}`,
    background: tokens.bg, color: tokens.text,
  }

  // Compute placement once on render. window dimensions can change if
  // the user resizes mid-modal, but for a single-shot popover the
  // initial calculation is good enough; recomputing on resize would
  // also fight the user's instinctive close-on-click-outside.
  // Always a centered dialog (TODO #109). The modal grew tall enough — and its
  // height now varies enough with content (recurrence, reminders, invitees…) —
  // that anchoring it beside the clicked event reliably clipped against the
  // window edge. Centering + a viewport-bounded maxHeight + inner scroll always
  // fits, regardless of how the content expands.
  const overlayStyle = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100,
    display: 'flex', alignItems: 'center', justifyContent: 'center', padding: MODAL_MARGIN,
  }
  const panelStyle = {
    outline: 'none', background: tokens.surface, border: `1px solid ${tokens.border}`,
    borderRadius: 10, padding: 20, width: MODAL_WIDTH, maxWidth: '90vw',
    maxHeight: `calc(100vh - ${MODAL_MARGIN * 2}px)`, overflowY: 'auto',
    boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
  }

  return (
    <div onClick={onClose} style={overlayStyle}>
      <div ref={box} {...windowProps(mode === 'edit' ? 'Edit event' : 'New event')} onClick={e => e.stopPropagation()} className="pearcal-modal-enter" style={panelStyle}>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>
          {mode === 'edit' ? 'Edit event' : 'New event'}
        </div>

        <div style={{ marginBottom: 12, ...lockedFields }}>
          <div style={label}>Title</div>
          <TitleInput tokens={tokens} inputRef={titleRef} value={title} onChange={setTitle}
                      onPick={fillFrom} db={db} use24h={use24h} style={inputBase} />
        </div>

        {/* RSVP — roster for the creator, response control for invitees (TODO #108) */}
        {mode === 'edit' && rsvpEnabled && isEventCreator && (() => {
          const going    = rsvpList.filter(r => r.status === 'going')
          const declined = rsvpList.filter(r => r.status === 'declined')
          const respIds  = new Set(rsvpList.map(r => r.memberId))
          const pending  = inviteCandidates.filter(m => !respIds.has(m.id))
          const nameFor  = id => inviteCandidates.find(m => m.id === id)?.name || id.slice(0, 6)
          return (
            <div role="button" tabIndex={0} aria-expanded={rsvpExpanded} onClick={() => setRsvpExpanded(e => !e)} style={{
              cursor: 'pointer', marginBottom: 12, padding: '8px 12px',
              border: `1px solid ${tokens.border}`, borderRadius: 6, fontSize: 13,
              display: 'flex', flexDirection: 'column', gap: 6,
            }}>
              <div style={{ display: 'flex', gap: 12 }}>
                <span><span style={{ color: tokens.success }}>✓</span> {going.length} going</span>
                <span><span style={{ color: tokens.error }}>✗</span> {declined.length} declined</span>
                <span style={{ color: tokens.muted }}>? {pending.length} pending</span>
              </div>
              {rsvpExpanded && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, color: tokens.muted }}>
                  {going.length > 0 && <div><span style={{ color: tokens.success }}>✓</span> {going.map(r => nameFor(r.memberId)).join(', ')}</div>}
                  {declined.length > 0 && <div><span style={{ color: tokens.error }}>✗</span> {declined.map(r => nameFor(r.memberId)).join(', ')}</div>}
                  {pending.length > 0 && <div>? {pending.map(m => m.name).join(', ')}</div>}
                </div>
              )}
            </div>
          )
        })()}

        {mode === 'edit' && rsvpEnabled && !isEventCreator && (
          <div style={{ marginBottom: 12 }}>
            <div style={label}>Your response</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {[['going', 'Going'], ['declined', 'Decline']].map(([val, lbl]) => {
                const sel = myRsvp === val
                const col = val === 'going' ? tokens.success : tokens.error
                return (
                  <button key={val} onClick={() => respondRsvp(val)} style={{
                    ...btnBase, flex: 1, padding: '8px 0',
                    background: sel ? col : tokens.bg, color: sel ? tokens.bg : tokens.text,
                    borderColor: sel ? col : tokens.border,
                  }}>{lbl}</button>
                )
              })}
            </div>
          </div>
        )}

        {/* Everything from here to the Notes field is the shared event record,
            so the lock covers it as one block (mobile does the same, wrapping
            its whole form body). */}
        <div style={lockedFields}>

        <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
          <div style={{ flex: 1 }}>
            <div style={label}>Date</div>
            <input type="date" aria-label="Start date" value={date} onChange={e => handleDateChange(e.target.value)} style={inputBase} />
          </div>
          <label style={{
            display: 'flex', alignItems: 'flex-end', gap: 6, paddingBottom: 8,
            fontSize: 13, color: tokens.text, cursor: 'pointer',
          }}>
            <input type="checkbox" checked={allDay} onChange={e => setAllDay(e.target.checked)} />
            All day
          </label>
        </div>

        {!allDay && (
          <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
            <div style={{ flex: 1 }}>
              <div style={label}>Start</div>
              <TimeSelect tokens={tokens} value={start} use24h={use24h} onChange={handleStartChange} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={label}>End</div>
              <TimeSelect tokens={tokens} value={end} use24h={use24h} onChange={setEnd} />
            </div>
          </div>
        )}

        {showEndDate && (
          <div style={{ marginBottom: 12 }}>
            <div style={label}>End date</div>
            <input type="date" aria-label="End date" value={endDate || date} min={date}
                   onChange={e => { setTimeErr(''); setEndDate(e.target.value === date ? '' : e.target.value) }}
                   style={inputBase} />
            {timeErr && <div style={{ fontSize: 12, color: tokens.error, marginTop: 4 }}>{timeErr}</div>}
          </div>
        )}

        {!allDay && start && groupIds.length > 0 && (
          <div style={{ fontSize: 12, color: tokens.muted, marginBottom: 12, lineHeight: 1.4 }}>
            Everyone sees this time as {formatTime(start, use24h)}, also in other time zones.
          </div>
        )}

        {/* Recurrence (parity with mobile — TODO #102) */}
        {fields.shown('repeat') && (
        <div style={{ marginBottom: 12 }}>
          <div style={label}>Repeat</div>
          <select aria-label="Repeats" value={customMode ? 'custom' : recurrence}
                  onChange={e => handleFreqChange(e.target.value)} style={inputBase}>
            <option value="none">Does not repeat</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="biweekly">Every 2 weeks</option>
            <option value="monthly">Monthly (same date)</option>
            <option value="monthly-nth">Monthly (same weekday)</option>
            <option value="yearly">Yearly</option>
            <option value="custom">Custom…</option>
          </select>
        </div>
        )}

        {customMode && (
          <div style={{ marginBottom: 12 }}>
            <div style={label}>Every</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input type="number" min="1" max="999" inputMode="numeric"
                     style={{ ...inputBase, width: 90 }}
                     value={intervalDraft != null ? intervalDraft : String(recInterval)}
                     onChange={e => {
                       const raw = e.target.value
                       setIntervalDraft(raw)
                       const parsed = parseInt(raw, 10)
                       if (Number.isFinite(parsed) && parsed >= 1) setRecInterval(Math.min(999, parsed))
                     }}
                     onBlur={() => {
                       const parsed = parseInt(intervalDraft ?? '', 10)
                       setRecInterval(Number.isFinite(parsed) ? Math.max(1, Math.min(999, parsed)) : 1)
                       setIntervalDraft(null)
                     }} />
              <select aria-label="Repeats every, unit of time" value={recurrence} onChange={e => setRecurrence(e.target.value)}
                      style={{ ...inputBase, flex: 1 }}>
                <option value="daily">{recInterval === 1 ? 'day' : 'days'}</option>
                <option value="weekly">{recInterval === 1 ? 'week' : 'weeks'}</option>
                <option value="monthly">{recInterval === 1 ? 'month' : 'months'}</option>
                <option value="yearly">{recInterval === 1 ? 'year' : 'years'}</option>
              </select>
            </div>
          </div>
        )}

        {(recurrence === 'weekly' || recurrence === 'biweekly') && date && (
          <div style={{ marginBottom: 12 }}>
            <div style={label}>On</div>
            <RepeatDayButtons tokens={tokens} date={date} days={recDays} weekStart={profile?.weekStart ?? 0}
                              onChange={setRecDays} />
          </div>
        )}

        {isRecurring && (
          <div style={{ marginBottom: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13,
                            color: tokens.text, cursor: 'pointer', marginBottom: repeatForever ? 0 : 8 }}>
              <input type="checkbox" checked={repeatForever}
                     onChange={e => setRepeatForever(e.target.checked)} />
              Repeat forever
            </label>
            {!repeatForever && (
              <>
                <div style={label}>Repeat until</div>
                <input type="date" aria-label="Repeat until" value={recEnd} min={date}
                       onChange={e => setRecEnd(e.target.value)} style={inputBase} />
              </>
            )}
          </div>
        )}

        {/* Reminders (parity with mobile — TODO #108) */}
        {fields.shown('reminders') && (
        <div style={{ marginBottom: 12 }}>
          <div style={label}>Reminders</div>
          <ReminderRows reminders={reminders} setReminders={setReminders} inputBase={inputBase} btnBase={btnBase} />
        </div>
        )}

        {groupIds.length === 0 && calendars.length > 1 && initial?.creatorId !== 'system' && (
          <div style={{ marginBottom: 12 }}>
            <div style={label}>Calendar</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {calendars.map(c => {
                const selected = calendarId === c.id
                return (
                  <button key={c.id} onClick={() => setCalendarId(c.id)} style={{
                    padding: '4px 10px', borderRadius: 14,
                    background: selected ? (c.color ?? tokens.muted) : 'transparent',
                    color: !selected ? tokens.text : c.color ? inkOn(c.color) : tokens.bg,
                    border: `1px solid ${c.color ?? tokens.border}`,
                    fontSize: 12, fontWeight: 500, cursor: 'pointer', fontFamily: tokens.font,
                  }}>
                    {selected ? '✓ ' : ''}{c.name}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {fields.shown('groups') && (
        <div style={{ marginBottom: 12 }}>
          <div style={label}>Groups</div>
          {groups.length === 0 && (
            <div style={{ fontSize: 13, color: tokens.muted }}>
              No groups. Event will be personal-only.
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {groups.map(g => {
              const selected = groupIds.includes(g.id)
              return (
                <button key={g.id} onClick={() => toggleGroup(g.id)} style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  padding: '4px 10px', borderRadius: 14,
                  background: selected ? (g.color ?? tokens.muted) : 'transparent',
                  color: !selected ? tokens.text : g.color ? inkOn(g.color) : tokens.bg,
                  border: `1px solid ${g.color ?? tokens.border}`,
                  fontSize: 12, fontWeight: 500, cursor: 'pointer',
                  fontFamily: tokens.font,
                }}>
                  {selected ? '✓ ' : ''}{g.emoji ? g.emoji + ' ' : ''}{g.name}
                </button>
              )
            })}
          </div>
        </div>
        )}

        {/* Invitees + edit permission — group events only (TODO #108) */}
        {groupIds.length > 0 && inviteCandidates.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            <div style={label}>Invite</div>
            <div style={{ fontSize: 12, color: tokens.muted, marginBottom: 6 }}>
              {invitees.length === 0 ? 'Everyone in the group is invited.' : 'Only the selected people are invited.'}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {inviteCandidates.map(m => {
                const sel = invitees.includes(m.id)
                return (
                  <button key={m.id} onClick={() => toggleInvitee(m.id)} style={{
                    padding: '4px 10px', borderRadius: 14, fontSize: 12, fontWeight: 500,
                    cursor: 'pointer', fontFamily: tokens.font,
                    background: sel ? tokens.accent : 'transparent',
                    color: sel ? tokens.bg : tokens.text,
                    border: `1px solid ${sel ? tokens.accent : tokens.border}`,
                  }}>
                    {sel ? '✓ ' : ''}{m.name || m.id.slice(0, 6)}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {groupIds.length > 0 && fields.shown('whoCanEdit') && (
          <div style={{ marginBottom: 12 }}>
            <div style={label}>Who can edit</div>
            <select aria-label="Who can edit" value={editPermission} onChange={e => setEditPermission(e.target.value)} style={inputBase}>
              <option value="creator">Only me</option>
              <option value="everyone">Anyone in the group</option>
            </select>
          </div>
        )}

        {/* Request RSVP — group events, creator only (TODO #108) */}
        {groupIds.length > 0 && isEventCreator && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12,
                          fontSize: 13, color: tokens.text, cursor: 'pointer' }}>
            <input type="checkbox" checked={rsvpEnabled} onChange={e => setRsvpEnabled(e.target.checked)} />
            Request RSVP from invitees
          </label>
        )}

        {fields.shown('location') && (
        <div style={{ marginBottom: 12 }}>
          <div style={label}>Location</div>
          <input value={location} onChange={e => setLocation(e.target.value)}
                 placeholder="Optional" style={inputBase} />
        </div>
        )}

        {fields.shown('meetingLink') && (
        <div style={{ marginBottom: 12 }}>
          <div style={label}>Meeting link</div>
          <input value={meetingLink} onChange={e => setMeetingLink(e.target.value)}
                 placeholder="Optional (https://…)" style={inputBase} />
        </div>
        )}

        {fields.shown('notes') && (
        <div style={{ marginBottom: 12 }}>
          <div style={label}>Notes</div>
          <textarea value={notes} onChange={e => setNotes(e.target.value)}
                    rows={3} placeholder="Optional"
                    style={{ ...inputBase, resize: 'vertical', minHeight: 60 }} />
        </div>
        )}

        </div>{/* end locked block */}

        {isReadOnly && (
          <div style={{ fontSize: 12, color: tokens.muted, textAlign: 'center',
                        padding: '8px 0', marginBottom: 12,
                        border: `1px solid ${tokens.border}`, borderRadius: 6 }}>
            {isHolidayEvent
              ? 'Public holiday — turn these off in Settings to remove them'
              : 'Read only — only the person who created this event can edit it'}
          </div>
        )}

        {/* Private note stays editable on a locked event — it is per-device and
            never enters the group record. It also has to persist on its own,
            because a read-only viewer has no Save button; mobile writes it
            through on change for the same reason (src/ui/App.jsx:4882). The
            `loaded` guard stops a keystroke landing before the async read of
            the existing note and blanking it. */}
        {fields.shown('privateNote') && (
        <div style={{ marginBottom: 16 }}>
          <div style={label}>Private note</div>
          <textarea value={privateNote}
                    onChange={e => {
                      const v = e.target.value
                      setPrivateNote(v)
                      if (loaded && mode === 'edit' && initial?.id) {
                        Promise.resolve(db?.putPrivateNote?.(initial.id, v)).catch(() => {})
                      }
                    }}
                    rows={2} placeholder="Only visible to you, on this device"
                    style={{ ...inputBase, resize: 'vertical', minHeight: 44 }} />
        </div>
        )}

        {fields.more && (
          <div style={{ textAlign: 'center', marginBottom: 16 }}>
            <button onClick={fields.showAll} style={{ background: 'none', border: 'none', cursor: 'pointer',
              color: tokens.accent, fontSize: 12, fontFamily: tokens.font }}>Show all fields</button>
          </div>
        )}

        {/* Read-only viewers get Close only. Delete is withheld for the same
            reason Save is: it would append a group-wide deletion of an event
            this user does not own. Mobile reaches the same place by putting
            both inside its pointer-events-none body. */}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          {mode === 'edit' && !isReadOnly && (
            <button onClick={handleDelete} style={{
              ...btnBase,
              color: tokens.error, borderColor: tokens.error, marginRight: 'auto',
            }}>Delete</button>
          )}
          <button onClick={onClose} style={btnBase}>{isReadOnly ? 'Close' : 'Cancel'}</button>
          {!isReadOnly && (
            <button onClick={handleSave} disabled={!title.trim() || !date} style={{
              ...btnBase,
              background: tokens.accent, color: tokens.bg, borderColor: tokens.accent,
              opacity: (!title.trim() || !date) ? 0.5 : 1,
              cursor:  (!title.trim() || !date) ? 'default' : 'pointer',
            }}>{mode === 'edit' ? 'Save' : 'Create'}</button>
          )}
        </div>

        {/* Series-edit scope chooser (parity with mobile's bottom sheet) */}
        {scopePrompt && (
          <ScopePrompt tokens={tokens} title="Apply changes to…"
                       onChoose={scope => { const p = scopePrompt; setScopePrompt(null); onSave(p.ev, { ...p.opts, scope }) }}
                       onCancel={() => setScopePrompt(null)} />
        )}
      </div>
    </div>
  )
}

// The weekdays a weekly event repeats on (#257). The day of the event's own
// date is always one of them.
function RepeatDayButtons ({ tokens, date, days, weekStart, onChange }) {
  const own = parseDate(date).getDay()
  const chosen = new Set([...days, own])
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
      {[0, 1, 2, 3, 4, 5, 6].map(i => {
        const d = (i + weekStart) % 7
        const on = chosen.has(d)
        const name = new Date(2023, 0, 1 + d).toLocaleDateString('en-US', { weekday: 'long' })
        return (
          <button key={d} type="button" title={name} aria-label={name} aria-pressed={on} disabled={d === own}
                  onClick={() => onChange([...chosen].filter(x => x !== d).concat(on ? [] : [d]))}
                  style={{ width: 32, height: 32, padding: 0, borderRadius: '50%', fontSize: 13, fontFamily: tokens.font,
                           cursor: d === own ? 'default' : 'pointer',
                           border: `1px solid ${on ? tokens.accent : tokens.border}`,
                           background: on ? tokens.accent : 'transparent',
                           color: on ? tokens.bg : tokens.text }}>
            {name[0]}
          </button>
        )
      })}
    </div>
  )
}

// 24h-aware time picker. Native <input type="time"> displays in the OS
// locale's preferred format (12h with AM/PM in en-US Chromium), which
// ignores the user's profile.use24h setting. Custom 2- or 3-select
// picker honors use24h regardless of locale. Underlying value contract
// is unchanged: always "HH:MM" 24h.
function TimeSelect ({ tokens, value, use24h, onChange }) {
  const [h, m] = (value || '00:00').split(':').map(Number)
  function fire (newH, newM) {
    onChange(String(newH).padStart(2, '0') + ':' + String(newM).padStart(2, '0'))
  }
  const sel = {
    padding: '7px 8px', fontSize: 13, fontWeight: 400,
    border: `1px solid ${tokens.edge}`, background: tokens.bg, color: tokens.text,
    fontFamily: tokens.font, outline: 'none', borderRadius: 5,
    appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none',
    cursor: 'pointer',
  }
  if (use24h) {
    return (
      <div style={{ display: 'flex', gap: 4 }}>
        <select aria-label="Hour" value={h} onChange={e => fire(parseInt(e.target.value, 10), m)} style={{ ...sel, flex: 1 }}>
          {Array.from({ length: 24 }, (_, i) => (
            <option key={i} value={i}>{String(i).padStart(2, '0')}</option>
          ))}
        </select>
        <select aria-label="Minute" value={m} onChange={e => fire(h, parseInt(e.target.value, 10))} style={{ ...sel, flex: 1 }}>
          {Array.from({ length: 60 }, (_, i) => (
            <option key={i} value={i}>{String(i).padStart(2, '0')}</option>
          ))}
        </select>
      </div>
    )
  }
  // 12h: hour (1..12), minute, AM/PM
  const ampm = h >= 12 ? 'pm' : 'am'
  const h12  = h % 12 === 0 ? 12 : h % 12
  function setH12 (newH12) {
    let newH = newH12 % 12
    if (ampm === 'pm') newH += 12
    fire(newH, m)
  }
  function setAmPm (newAmPm) {
    let newH = h12 % 12
    if (newAmPm === 'pm') newH += 12
    fire(newH, m)
  }
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      <select aria-label="Hour" value={h12} onChange={e => setH12(parseInt(e.target.value, 10))} style={{ ...sel, flex: 1 }}>
        {Array.from({ length: 12 }, (_, i) => (
          <option key={i} value={i + 1}>{i + 1}</option>
        ))}
      </select>
      <select aria-label="Minute" value={m} onChange={e => fire(h, parseInt(e.target.value, 10))} style={{ ...sel, flex: 1 }}>
        {Array.from({ length: 60 }, (_, i) => (
          <option key={i} value={i}>{String(i).padStart(2, '0')}</option>
        ))}
      </select>
      <select aria-label="AM or PM" value={ampm} onChange={e => setAmPm(e.target.value)} style={{ ...sel, width: 60 }}>
        <option value="am">AM</option>
        <option value="pm">PM</option>
      </select>
    </div>
  )
}
