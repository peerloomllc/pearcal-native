// Settings modal - display preferences (24h / week start), holidays, .ics
// import/export, storage reports, PeerLoom Seeder, recovery phrase, linked
// devices, reset app data, About. The older PearCal seeder (blind peer) is
// phone-only and being retired.
//
// The storage section is read-only on purpose. Mobile ships the same two
// reports and hides its two write actions, Reclaim Storage and Sweep Orphaned
// Data, behind `{false && ...}` (#154, PR #143), so desktop does not offer them
// either.
//
// updateProfile-routed prefs use the wrapper from App.jsx (db.updateProfile
// + optimistic setProfile) since bare's profileChanged event only fires
// on sibling-device sync, never on local writes.

import { useCallback, useEffect, useRef, useState } from 'react'
import { HOLIDAY_COUNTRIES, filterHolidayCountries, holidayEventId, holidayCalendarIds, strayHolidayEvents, generateIcs, parseIcs, icsCalendarName, isEncryptedBackup } from '../../ui-shared/index.js'
import { defaultReminders, defaultRemindersUpdate } from '../../lib/reminders.js'
import { ReminderRows } from './ReminderRows.jsx'
import { relayUsageLine } from '../../lib/relayUsage.js'
import { StorageReportModal } from './StorageReportModal.jsx'
import { RecoveryPhraseModal } from './RecoveryPhraseModal.jsx'
import { ResetAppDataModal } from './ResetAppDataModal.jsx'
import { calendarListLine, calendarsLine, personalLine } from '../../ui-shared/lib/seederStatus.js'
import { parseBirthday, birthdayEvent, listBirthdays } from '../../ui-shared/lib/birthdays.js'
import { MORNING_OF } from '../lib/reminderOptions.js'
import { defaultGroupsFor } from '../../ui-shared/lib/defaultGroup.js'
import { defaultStartupView, STARTUP_VIEWS } from '../../ui-shared/lib/defaultView.js'
import { ACCENTS, BACKGROUNDS, accentOf, backgroundOf } from '../../ui-shared/lib/appColors.js'
import { useOpenSection } from '../../ui-shared/hooks/useOpenSection.js'
import { FORM_FIELDS, hiddenFields, setFieldShown } from '../../ui-shared/lib/formFields.js'
import { THEME_MODES, themeModeFromProfile, resolveIsDark, readSystemDark } from '../../ui-shared/lib/themeMode.js'

// Injected by electron/scripts/bundle-ui.sh from electron/package.json#version
// at build time. Falls back to "0.0.0" only if someone runs the bundle without
// that script (e.g., raw esbuild during dev).
const APP_VERSION = process.env.PEARCAL_VERSION || '0.0.0'

const WEEK_STARTS = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
]

export function SettingsModal ({ tokens, profile, updateProfile, db, sync, events = [], setEvents, onSaveEvent, onDeleteEvent, onOpenLinkedDevices, onImportIcs, groups = [], personalCalendars = [], autoExport, onClose }) {
  const [phraseOpen, setPhraseOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [holidayWorking, setHolidayWorking] = useState(false)
  const [holidayQuery, setHolidayQuery] = useState('')
  const icsFileRef = useRef(null)
  // Set when a picked file parses to nothing usable, so the click isn't silent.
  const [icsError, setIcsError] = useState('')
  const [encryptedImport, setEncryptedImport] = useState(null) // null | { text, filename }
  const [unlockPw, setUnlockPw] = useState('')
  const [unlockBusy, setUnlockBusy] = useState(false)
  // Match the same locale-aware default the App uses so the toggle
  // reads "On" only when the user has explicitly chosen 24h.
  const localeUse24h = !new Intl.DateTimeFormat([], { hour: 'numeric' }).format(0).match(/am|pm/i)
  const [use24h,    setUse24h]    = useState(profile?.use24h    ?? localeUse24h)
  const [weekStart, setWeekStart] = useState(profile?.weekStart ?? 0)
  const [defaultView, setDefaultView] = useState(() => defaultStartupView(profile, 'day'))
  const [themeMode,   setThemeMode]   = useState(() => themeModeFromProfile(profile))
  const [saving,    setSaving]    = useState(false)
  const [saved,     setSaved]     = useState(false)
  // Launch-at-startup (TODO #103). Desktop reminders are in-memory timers that
  // die with the process, so they only fire after a reboot if the app is
  // auto-started at login. Default off; the truth lives in the OS login-item,
  // read here on open via db.getLaunchAtLogin (electron main intercept).
  const [launchAtLogin, setLaunchAtLogin] = useState(false)
  // TODO #134 - null until loaded; `configured: false` means this build has no
  // relay wired at all, in which case the section stays hidden rather than
  // offering a switch that controls nothing.
  const [relayStatus, setRelayStatus] = useState(null)
  // { kind: 'breakdown' | 'analyze', report, error } while a report is open.
  const [storageReport, setStorageReport] = useState(null)
  const [storageBusy, setStorageBusy] = useState('')

  useEffect(() => {
    function onKey (e) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    let alive = true
    db?.getLaunchAtLogin?.().then(v => { if (alive) setLaunchAtLogin(!!v) }).catch(() => {})
    return () => { alive = false }
  }, [db])

  useEffect(() => {
    let alive = true
    db?.getRelayStatus?.().then(s => { if (alive) setRelayStatus(s ?? null) }).catch(() => {})
    return () => { alive = false }
  }, [db])

  // Optimistic like the toggle above, and re-read afterwards so the counters
  // below reflect what the worklet actually did rather than what we asked for.
  async function handleUseRelayChange (next) {
    setRelayStatus(prev => prev ? { ...prev, useRelay: next } : prev)
    try {
      await db?.setUseRelay?.(next)
      const fresh = await db?.getRelayStatus?.()
      if (fresh) setRelayStatus(fresh)
    } catch (e) {
      setRelayStatus(prev => prev ? { ...prev, useRelay: !next } : prev)
    }
  }

  async function handleLaunchAtLoginChange (next) {
    setLaunchAtLogin(next)  // optimistic
    try {
      const applied = await db?.setLaunchAtLogin?.(next)
      if (typeof applied === 'boolean') setLaunchAtLogin(applied)
    } catch (e) {
      setLaunchAtLogin(!next)  // revert on failure
    }
  }

  // Own copy: the profile only changes once a save is done, too late for typing.
  const [reminders, setReminders] = useState(() => defaultReminders(profile))

  // Save-on-change so the modal feels native — same pattern as macOS
  // System Settings. The "Saved" pill flashes for 1.5s after each write.
  async function persist (updates) {
    setSaving(true)
    try {
      await updateProfile(updates)
      setSaved(true)
      setTimeout(() => setSaved(false), 1500)
    } catch (e) {
      alert('Could not save: ' + (e?.message ?? 'unknown error'))
    }
    setSaving(false)
  }

  function handleUse24hChange (next) {
    setUse24h(next)
    persist({ use24h: next })
  }
  function handleWeekStartChange (next) {
    setWeekStart(next)
    persist({ weekStart: next })
  }
  function handleDefaultViewChange (next) {
    setDefaultView(next)
    persist({ defaultView: next })
  }
  function handleThemeModeChange (next) {
    setThemeMode(next)
    persist({ themeMode: next, dark: resolveIsDark(next, readSystemDark()) })
  }

  // Holiday subscriptions. Mirrors the mobile toggle (src/ui/App.jsx): on,
  // import this + next year's dates as personal all-day events (skipping any
  // already present by shared ID or date+title); off, remove only the dates no
  // other still-active calendar needs. Holiday events are local/personal, so
  // they go through db.putEvent / db.localDeleteEvent — not group sync.
  const activeCountries = new Set(profile?.holidayCountries ?? [])
  async function toggleCountry (code, fn, on) {
    setHolidayWorking(true)
    const meta = HOLIDAY_COUNTRIES.find(c => c.code === code)
    const color = meta?.color ?? '#CF3535'
    const colors = meta?.colors ?? []
    const desc  = meta?.desc  ?? 'Public Holiday'
    const thisYear = new Date().getFullYear()
    const years = [thisYear, thisYear + 1]
    const newActive = new Set(activeCountries)
    // IDs the calendars that stay on after this toggle still need.
    const otherIds = () => {
      const keep = new Set()
      for (const { code: otherCode, fn: otherFn } of HOLIDAY_COUNTRIES) {
        if (otherCode === code || !newActive.has(otherCode)) continue
        for (const id of holidayCalendarIds(otherFn, years)) keep.add(id)
      }
      return keep
    }
    // Remove this calendar's stored events that `keepIds` does not claim. Matched
    // by title slug rather than exact ID so events sitting at a date an older
    // build computed wrongly are still found.
    const keepAndSweep = async keepIds => {
      for (const ev of strayHolidayEvents(events, fn, years, keepIds)) {
        await db?.localDeleteEvent(ev.date, ev.id).catch(() => {})
        setEvents?.(prev => prev.filter(e => e.id !== ev.id))
      }
    }
    try {
      if (on) {
        newActive.add(code)
        const existingIds = new Set((events ?? []).map(e => e.id))
        const existingKeys = new Set((events ?? []).map(e => e.date + '|' + e.title))
        for (const yr of [thisYear, thisYear + 1]) {
          for (const h of fn(yr)) {
            const id = holidayEventId(h)
            const key = h.date + '|' + h.title
            if (existingIds.has(id) || existingKeys.has(key)) continue
            const ev = {
              id, title: h.title, date: h.date, allDay: true,
              start: '00:00', end: '00:00', reminder: -1,
              groups: [], invitees: [], color, colors, desc, location: '',
              creatorId: 'system', recurrence: 'none',
              recurrenceId: '', recurrenceEnd: '', recurrenceNth: 0, recurrenceWeekday: 0,
              editPermission: 'everyone', updatedAt: Date.now(),
            }
            await db?.putEvent(ev).catch(() => {})
            setEvents?.(prev => prev.find(e => e.id === ev.id) ? prev : [...prev, ev])
            existingIds.add(id)
            existingKeys.add(key)
          }
        }
        // Turning a calendar on also repairs it: drop anything it left behind at
        // a date an older build computed wrongly, keeping the dates it and the
        // other active calendars still want.
        await keepAndSweep(new Set([...otherIds(), ...holidayCalendarIds(fn, years)]))
      } else {
        newActive.delete(code)
        await keepAndSweep(otherIds())
      }
      await updateProfile({ holidayCountries: [...newActive] }).catch(() => {})
    } finally {
      setHolidayWorking(false)
    }
  }

  // One handler for both reports. They are slow enough on a big store to need a
  // busy label, and a failure has to land in the modal rather than disappearing:
  // a silent catch here is how the desktop ended up with features nobody could
  // tell were missing (#146).
  async function runReport (kind) {
    if (storageBusy) return
    setStorageBusy(kind)
    try {
      const report = kind === 'breakdown'
        ? await sync.storageBreakdown()
        : await sync.analyzeStorage({ keepTail: 100 })
      setStorageReport({ kind, report })
    } catch (e) {
      setStorageReport({ kind, error: e?.message || 'That report could not be produced.' })
    } finally {
      setStorageBusy('')
    }
  }

  const section = useOpenSection('general')
  const dark = resolveIsDark(themeMode, readSystemDark())
  const nHidden = FORM_FIELDS.filter(f => !f.phoneOnly && hiddenFields(profile).includes(f.key)).length
  const row = {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '9px 0',
  }
  const btnBase = {
    padding: '7px 14px', fontSize: 13, fontWeight: 500,
    borderRadius: 5, cursor: 'pointer',
    fontFamily: tokens.font, border: `1px solid ${tokens.border}`,
    background: tokens.bg, color: tokens.text,
  }
  const selectStyle = {
    padding: '6px 10px', fontSize: 13, fontWeight: 400,
    borderRadius: 5, border: `1px solid ${tokens.border}`,
    background: tokens.bg, color: tokens.text, fontFamily: tokens.font,
    cursor: 'pointer', outline: 'none',
  }

  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      // Not centered vertically: it would jump each time a section opens.
      display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '7.5vh', zIndex: 100,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: tokens.surface, border: `1px solid ${tokens.border}`,
        borderRadius: 10, padding: 20, width: 460, maxWidth: '90vw',
        maxHeight: '85vh', overflowY: 'auto',
        boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
        fontFamily: tokens.font,
      }}>
        <div style={{ position: 'relative', marginBottom: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 600, textAlign: 'center' }}>Settings</div>
          {saved && (
            <div style={{ position: 'absolute', top: 0, right: 36, fontSize: 12, color: '#5DBF8A' }}>✓ Saved</div>
          )}
          {saving && !saved && (
            <div style={{ position: 'absolute', top: 0, right: 36, fontSize: 12, color: tokens.muted }}>Saving…</div>
          )}
          <button onClick={onClose} style={{
            ...btnBase, padding: '4px 10px', fontSize: 14,
            background: 'transparent', border: 'none',
            position: 'absolute', top: 0, right: 0,
          }}>✕</button>
        </div>

        <Section tokens={tokens} title="General" {...section('general')}>
          <div style={row}>
            <div style={{ flex: 1, fontSize: 13 }}>Theme</div>
            <div style={{ display: 'flex', gap: 4 }}>
              {THEME_MODES.map(t => (
                <button key={t.value}
                  onClick={() => handleThemeModeChange(t.value)}
                  style={{
                    ...btnBase, padding: '4px 10px',
                    background: themeMode === t.value ? tokens.accent : tokens.bg,
                    color:      themeMode === t.value ? tokens.bg     : tokens.text,
                    borderColor: themeMode === t.value ? tokens.accent : tokens.border,
                  }}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div style={row}>
            <div style={{ flex: 1, fontSize: 13 }}>Color</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {ACCENTS.map(a => {
                const on = accentOf(profile) === a
                return (
                  <button key={a.value} title={a.label} aria-label={a.label} aria-pressed={on} onClick={() => persist({ accent: a.value })}
                    style={{
                      width: 24, height: 24, padding: 0, borderRadius: '50%', cursor: 'pointer', background: a[dark ? 'dark' : 'desktopLight'],
                      border: `2px solid ${tokens.surface}`, boxShadow: on ? `0 0 0 2px ${tokens.text}` : 'none',
                    }} />
                )
              })}
            </div>
          </div>
          <div style={row}>
            <div style={{ flex: 1, fontSize: 13 }}>Background</div>
            <div style={{ display: 'flex', gap: 4 }}>
              {BACKGROUNDS.map(b => {
                const on = backgroundOf(profile) === b
                return (
                  <button key={b.value} aria-pressed={on} onClick={() => persist({ background: b.value })}
                    style={{
                      ...btnBase, padding: '4px 10px',
                      background: on ? tokens.accent : tokens.bg,
                      color:      on ? tokens.bg     : tokens.text,
                      borderColor: on ? tokens.accent : tokens.border,
                    }}>
                    {b.label}
                  </button>
                )
              })}
            </div>
          </div>
          <div style={row}>
            <div style={{ flex: 1, fontSize: 13 }}>24-hour time</div>
            <ToggleSwitch tokens={tokens} value={use24h} onChange={handleUse24hChange} />
          </div>
          <div style={row}>
            <div style={{ flex: 1, fontSize: 13 }}>Start week on</div>
            <div style={{ display: 'flex', gap: 4 }}>
              {WEEK_STARTS.map(w => (
                <button key={w.value}
                  onClick={() => handleWeekStartChange(w.value)}
                  style={{
                    ...btnBase, padding: '4px 10px',
                    background: weekStart === w.value ? tokens.accent : tokens.bg,
                    color:      weekStart === w.value ? tokens.bg     : tokens.text,
                    borderColor: weekStart === w.value ? tokens.accent : tokens.border,
                  }}>
                  {w.label}
                </button>
              ))}
            </div>
          </div>
          <div style={row}>
            <div style={{ flex: 1, fontSize: 13 }}>Opens in</div>
            <div style={{ display: 'flex', gap: 4 }}>
              {STARTUP_VIEWS.map(v => (
                <button key={v.value}
                  onClick={() => handleDefaultViewChange(v.value)}
                  style={{
                    ...btnBase, padding: '4px 10px',
                    background: defaultView === v.value ? tokens.accent : tokens.bg,
                    color:      defaultView === v.value ? tokens.bg     : tokens.text,
                    borderColor: defaultView === v.value ? tokens.accent : tokens.border,
                  }}>
                  {v.label}
                </button>
              ))}
            </div>
          </div>
          <div style={row}>
            <div style={{ flex: 1, fontSize: 13 }}>Launch at startup</div>
            <ToggleSwitch tokens={tokens} value={launchAtLogin} onChange={handleLaunchAtLoginChange} />
          </div>
          <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, paddingTop: 2 }}>
            Opens PearCal to the tray when you log in, so reminders still fire after a restart.
          </div>
        </Section>

        <Section tokens={tokens} title="Events" {...section('events')}>
          <div style={{ fontSize: 13, padding: '9px 0' }}>Default reminders</div>
          <ReminderRows reminders={reminders} inputBase={selectStyle} btnBase={btnBase}
            setReminders={list => { setReminders(list); persist(defaultRemindersUpdate(list)) }} />
          <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, paddingTop: 6 }}>
            Applied to new events you create on this device.
          </div>
          {groups.length > 0 && (<>
            <div style={row}>
              <div style={{ flex: 1, fontSize: 13 }}>Default group</div>
              <select
                value={defaultGroupsFor(profile, groups)[0] ?? ''}
                onChange={e => persist({ defaultGroupId: e.target.value })}
                style={selectStyle}>
                <option value="">None (personal)</option>
                {groups.map(g => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
            <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, paddingTop: 2 }}>
              New events you create on this device start in this group.
            </div>
          </>)}
        </Section>

        <Section tokens={tokens} title="Event form" value={nHidden > 0 ? nHidden + ' hidden' : ''} {...section('eventForm')}>
          {FORM_FIELDS.filter(f => !f.phoneOnly).map(f => (
            <div key={f.key} style={row}>
              <div style={{ flex: 1, fontSize: 13 }}>{f.label}</div>
              <ToggleSwitch tokens={tokens} value={!hiddenFields(profile).includes(f.key)}
                onChange={v => persist({ hiddenFields: setFieldShown(profile, f.key, v) })} />
            </div>
          ))}
          <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, paddingTop: 2 }}>
            Turn off the parts of the event form you don't use, on this device. One with something in it still shows. New events keep your default reminder and group.
          </div>
        </Section>

        <Section tokens={tokens} title="Holidays" value={activeCountries.size > 0 ? activeCountries.size + ' on' : ''} {...section('holidays')}>
          <input
            type="text"
            value={holidayQuery}
            onChange={e => setHolidayQuery(e.target.value)}
            placeholder="Filter countries…"
            style={{
              width: '100%', boxSizing: 'border-box', padding: '6px 10px', marginBottom: 8,
              borderRadius: 6, fontSize: 12, border: `1px solid ${tokens.border}`,
              background: tokens.bg, color: tokens.text, fontFamily: tokens.font, outline: 'none',
            }}
          />
          {(() => {
            const filteredCountries = filterHolidayCountries(holidayQuery, HOLIDAY_COUNTRIES)
            const thisYear = new Date().getFullYear()
            return (
              <div style={{
                opacity: holidayWorking ? 0.6 : 1, transition: 'opacity 0.2s',
                maxHeight: 260, overflowY: 'auto', paddingRight: 4,
              }}>
                {filteredCountries.length === 0 ? (
                  <div style={{ fontSize: 12, color: tokens.muted, textAlign: 'center', padding: '10px 0' }}>
                    No matching countries.
                  </div>
                ) : filteredCountries.map(({ code, flag, label: cLabel, fn, color: flagColor }, i) => (
                  <div key={code} style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0',
                    borderBottom: i < filteredCountries.length - 1 ? `1px solid ${tokens.border}` : 'none',
                  }}>
                    <span style={{ fontSize: 18, color: flagColor }}>{flag}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13 }}>{cLabel}</div>
                      <div style={{ fontSize: 11, color: tokens.muted }}>
                        {fn(thisYear).length} holidays · {thisYear}–{thisYear + 1}
                      </div>
                    </div>
                    <ToggleSwitch tokens={tokens} value={activeCountries.has(code)}
                      onChange={v => { if (!holidayWorking) toggleCountry(code, fn, v) }} />
                  </div>
                ))}
              </div>
            )
          })()}
          {activeCountries.size > 0 && (
            <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, paddingTop: 6 }}>
              Added to your personal calendar. Toggle off to remove.
            </div>
          )}
        </Section>

        {onSaveEvent && (
          <BirthdaysSection tokens={tokens} events={events} section={section('birthdays')} btnBase={btnBase}
            onSaveEvent={onSaveEvent} onDeleteEvent={onDeleteEvent} />
        )}

        {onOpenLinkedDevices && (
          <Section tokens={tokens} title="Linked devices" {...section('devices')}>
            <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, padding: '4px 0 8px' }}>
              Pair another phone or computer so the same calendar identity follows you across devices.
            </div>
            <button onClick={onOpenLinkedDevices} style={{ ...btnBase, width: '100%' }}>
              Manage linked devices
            </button>
          </Section>
        )}

        <Section tokens={tokens} title="Recovery phrase" {...section('phrase')}>
          <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, padding: '4px 0 8px' }}>
            12 words that bring back who you are on a new device, and your calendars if you use a seeder.
          </div>
          <button onClick={() => setPhraseOpen(true)} style={{ ...btnBase, width: '100%' }}>
            Show my recovery phrase
          </button>
          {phraseOpen && <RecoveryPhraseModal tokens={tokens} onClose={() => setPhraseOpen(false)} />}
        </Section>

        <SeederSection tokens={tokens} db={db} sync={sync} section={section('seeder')} btnBase={btnBase} />

        {/* Import & Export (TODO #170, #197) - the picked file is handed up to
            App.jsx, which owns the destination prompt and the saveEvent path. */}
        <Section tokens={tokens} title="Import & export" {...section('importExport')}>
          <input ref={icsFileRef} type="file" accept=".ics,.ical,.enc,text/calendar,application/octet-stream"
            style={{ display: 'none' }} onChange={e => {
              const file = e.target.files?.[0]
              if (!file) return
              e.target.value = ''
              setIcsError('')
              setEncryptedImport(null)
              const reader = new FileReader()
              reader.onerror = () => setIcsError('Could not read that file.')
              reader.onload = ev => {
                const text = String(ev.target.result ?? '')
                if (isEncryptedBackup(text)) {
                  setUnlockPw('')
                  setEncryptedImport({ text, filename: file.name })
                  return
                }
                const parsed = parseIcs(text)
                if (!parsed.length) { setIcsError('No events found in that file.'); return }
                onImportIcs?.({ events: parsed, filename: file.name, calName: icsCalendarName(text) })
              }
              reader.readAsText(file)
            }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => icsFileRef.current?.click()}
              style={{ ...btnBase, flex: 1 }}>Import .ics / .enc</button>
            <button onClick={() => {
              const nonHoliday = (events ?? []).filter(e => !e.id?.startsWith('holiday-'))
              if (!nonHoliday.length || !sync) { setIcsError('There are no events to export yet.'); return }
              setIcsError('')
              sync.exportIcs(generateIcs(nonHoliday))
            }} style={{ ...btnBase, flex: 1 }}>Export to .ics</button>
          </div>
          {encryptedImport && (
            <div style={{ marginTop: 8, padding: 10, borderRadius: 8, border: `1px solid ${tokens.border}`, background: tokens.bg, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, color: tokens.muted }}>
                Enter the backup password to unlock {encryptedImport.filename || 'this file'}.
              </div>
              <input
                type="password"
                autoFocus
                value={unlockPw}
                onChange={e => { setUnlockPw(e.target.value); if (icsError) setIcsError('') }}
                placeholder="Backup password"
                style={{ width: '100%', boxSizing: 'border-box', padding: '6px 10px', borderRadius: 6, fontSize: 12,
                  border: `1px solid ${tokens.border}`, background: tokens.surface, color: tokens.text, fontFamily: tokens.font, outline: 'none' }}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button disabled={unlockBusy} onClick={() => { setEncryptedImport(null); setUnlockPw(''); setIcsError('') }}
                  style={{ ...btnBase, flex: 1 }}>Cancel</button>
                <button disabled={unlockBusy || !unlockPw} onClick={async () => {
                  setUnlockBusy(true); setIcsError('')
                  try {
                    const decrypted = await db.decryptBackup(encryptedImport.text, unlockPw)
                    const parsed = parseIcs(decrypted)
                    if (!parsed.length) { setIcsError('No events found in that backup.'); return }
                    const fname = encryptedImport.filename
                    setEncryptedImport(null); setUnlockPw('')
                    onImportIcs?.({ events: parsed, filename: fname, calName: icsCalendarName(decrypted) })
                  } catch (e) {
                    setIcsError(/wrong password/i.test(e?.message || '') ? 'Wrong password.' : (e?.message || 'Could not unlock backup.'))
                  } finally {
                    setUnlockBusy(false)
                  }
                }}
                  style={{ ...btnBase, flex: 1, background: tokens.accent, color: tokens.bg, borderColor: tokens.accent, opacity: unlockBusy || !unlockPw ? 0.6 : 1 }}>
                  {unlockBusy ? 'Unlocking…' : 'Unlock'}
                </button>
              </div>
            </div>
          )}
          <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, paddingTop: 6 }}>
            {icsError || 'Importing asks whether the events stay personal or go to one of your groups. Exporting saves every event except holidays.'}
          </div>
        </Section>

        {autoExport?.config && (
          <AutoExportSection tokens={tokens} groups={groups} personalCalendars={personalCalendars} autoExport={autoExport}
            section={section('autoExport')} row={row} btnBase={btnBase} />
        )}

        {/* Connection — the off-LAN relay backstop (TODO #130 engine, #134 control).
            Wording deliberately mirrors mobile's: same feature, same promise. */}
        {relayStatus?.configured && (
          <Section tokens={tokens} title="Connection" value={relayStatus.useRelay === false ? 'Direct only' : 'Relay on'} {...section('connection')}>
            <div style={row}>
              <div style={{ flex: 1, fontSize: 13 }}>Use a relay when direct fails</div>
              <ToggleSwitch tokens={tokens} value={relayStatus.useRelay !== false}
                onChange={handleUseRelayChange} />
            </div>
            <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, paddingTop: 2 }}>
              Some networks block devices from connecting straight to each other. When
              that happens, PearCal routes through a relay run by PeerLoom. It only ever
              carries scrambled data it can’t read, and it’s only used after a direct
              connection has already failed.
            </div>
            {relayStatus.useRelay !== false && relayUsageLine(relayStatus) && (
              <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, paddingTop: 6 }}>
                {relayUsageLine(relayStatus)}
              </div>
            )}
            {relayStatus.useRelay === false && (
              <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, paddingTop: 6 }}>
                Off — connections stay strictly device to device. On a network that
                blocks them, syncing may not work at all.
              </div>
            )}
          </Section>
        )}

        {sync?.storageBreakdown && (
          <Section tokens={tokens} title="Storage" {...section('storage')}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button disabled={!!storageBusy} onClick={() => runReport('breakdown')}
                style={{ ...btnBase, flex: 1, cursor: storageBusy ? 'wait' : 'pointer', opacity: storageBusy ? 0.6 : 1 }}>
                {storageBusy === 'breakdown' ? 'Measuring…' : 'Storage breakdown'}
              </button>
              <button disabled={!!storageBusy} onClick={() => runReport('analyze')}
                style={{ ...btnBase, flex: 1, cursor: storageBusy ? 'wait' : 'pointer', opacity: storageBusy ? 0.6 : 1 }}>
                {storageBusy === 'analyze' ? 'Analyzing…' : 'Analyze reclaimable'}
              </button>
            </div>
            <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, paddingTop: 6 }}>
              See where this computer's disk space went, and how much of it is old history.
              Both reports only look; neither changes or deletes anything.
            </div>
          </Section>
        )}

        {sync?.resetAppData && (
          <Section tokens={tokens} title="Reset app data" {...section('reset')}>
            <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, padding: '4px 0 8px' }}>
              Clear this computer's calendar and groups, and optionally start over as a new user.
            </div>
            <button onClick={() => setResetOpen(true)} style={{ ...btnBase, width: '100%', color: '#C0504A', borderColor: '#C0504A' }}>
              Reset app data
            </button>
          </Section>
        )}

        <div style={{ marginTop: 6 }}>
          <div style={{ ...row, fontSize: 13, color: tokens.text }}>
            <div style={{ flex: 1 }}>PearCal Desktop</div>
            <div style={{ color: tokens.muted, fontVariantNumeric: 'tabular-nums' }}>v{APP_VERSION}</div>
          </div>
        </div>
      </div>
      {resetOpen && <ResetAppDataModal tokens={tokens} sync={sync} onClose={() => setResetOpen(false)} />}
      {storageReport && (
        <StorageReportModal
          tokens={tokens}
          kind={storageReport.kind}
          report={storageReport.report}
          error={storageReport.error}
          onClose={() => setStorageReport(null)}
        />
      )}
    </div>
  )
}

// TODO #182: the birthday list, as on the phone. Each birthday is a yearly
// personal event (src/ui-shared/lib/birthdays.js) with a reminder on the
// morning of the day; removing one deletes every stored year of it.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
function BirthdaysSection ({ tokens, events, section, btnBase, onSaveEvent, onDeleteEvent }) {
  const list = listBirthdays(events)
  const [name, setName] = useState('')
  const [month, setMonth] = useState('')
  const [day, setDay] = useState('')
  const [year, setYear] = useState('')
  const [err, setErr] = useState('')
  const [confirmId, setConfirmId] = useState(null)
  const small = { fontSize: 12, color: tokens.muted, lineHeight: 1.5 }
  const field = { padding: '6px 8px', fontSize: 13, borderRadius: 5, border: `1px solid ${tokens.border}`,
    background: tokens.bg, color: tokens.text, fontFamily: tokens.font, outline: 'none', boxSizing: 'border-box' }

  function add () {
    const r = parseBirthday({ name, month, day, year })
    if (r.error) { setErr(r.error); return }
    onSaveEvent(birthdayEvent(r.birthday), { reminders: [MORNING_OF] })
    setName(''); setMonth(''); setDay(''); setYear(''); setErr('')
  }

  function remove (seriesId) {
    setConfirmId(null)
    for (const ev of events) if (ev.birthday && (ev.recurrenceId || ev.id) === seriesId) onDeleteEvent(ev.id)
  }

  return (
    <Section tokens={tokens} title="Birthdays" value={list.length > 0 ? String(list.length) : ''} {...section}>
      <div style={{ ...small, padding: '4px 0 8px' }}>
        Birthdays show on your calendar every year, with a reminder that morning. Only you see them unless you
        share one into a group. The year is optional; with it, the calendar shows the age.
      </div>
      {list.map(b => (
        <div key={b.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: `1px solid ${tokens.border}` }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, color: tokens.text }}>{b.birthday.name}</div>
            <div style={{ fontSize: 11, color: tokens.muted }}>
              {b.birthday.day} {MONTHS[b.birthday.month - 1]}{b.birthday.year ? ' ' + b.birthday.year + ' · turns ' + (Number(b.next.slice(0, 4)) - b.birthday.year) + ' on ' + Number(b.next.slice(8, 10)) + ' ' + MONTHS[Number(b.next.slice(5, 7)) - 1] + ' ' + b.next.slice(0, 4) : ''}
            </div>
          </div>
          {confirmId === b.id ? (
            <>
              <button onClick={() => setConfirmId(null)} style={{ ...btnBase, padding: '3px 10px', fontSize: 12 }}>Keep</button>
              <button onClick={() => remove(b.id)} style={{ ...btnBase, padding: '3px 10px', fontSize: 12, background: '#C0504A', color: '#fff', borderColor: '#C0504A' }}>Remove</button>
            </>
          ) : (
            <button onClick={() => setConfirmId(b.id)} style={{ ...btnBase, padding: '3px 10px', fontSize: 12 }}>Remove</button>
          )}
        </div>
      ))}
      <div style={{ display: 'flex', gap: 6, paddingTop: 8 }}>
        <input value={name} onChange={e => { setName(e.target.value); setErr('') }} placeholder="Name" style={{ ...field, flex: 1, minWidth: 0 }} />
        <select value={day} onChange={e => { setDay(e.target.value); setErr('') }} style={{ ...field, width: 64 }}>
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select>
        <select value={month} onChange={e => { setMonth(e.target.value); setErr('') }} style={{ ...field, width: 110 }}>
          <option value="">Month</option>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <input value={year} onChange={e => { setYear(e.target.value.replace(/\D/g, '').slice(0, 4)); setErr('') }}
          onKeyDown={e => { if (e.key === 'Enter') add() }} placeholder="Year" style={{ ...field, width: 64 }} />
        <button onClick={add} style={btnBase}>Add</button>
      </div>
      {err && <div style={{ ...small, color: '#C0504A', paddingTop: 6 }}>{err}</div>}
    </Section>
  )
}

// TODO #179: PeerLoom Seeder on desktop, ported from the phone's Settings
// (src/ui/App.jsx). Desktop has no camera for the QR code, so the link from the
// seeder's dashboard is pasted. Without this a desktop-only user had no seeder,
// so no backup of the calendar list and no recovery from the 12 words.
function SeederSection ({ tokens, db, sync, section, btnBase }) {
  const [seeders, setSeeders] = useState([])
  const [st, setSt] = useState(null)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [pending, setPending] = useState({})   // seederKey:groupId -> the switch's new state
  const [confirm, setConfirm] = useState(null) // seederKey being asked about

  const load = useCallback(() => {
    db.keyringStatus?.().then(x => setSt(x ?? null)).catch(() => {})
    return db.listPeerloomSeeders?.().then(list => setSeeders(list ?? [])).catch(() => {})
  }, [db])
  useEffect(() => {
    load()
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [load])

  async function pair () {
    const clean = link.trim().replace(/^[a-z]+:/i, (m) => m.toLowerCase())
    if (!clean) return
    setBusy(true); setMsg('Pairing… this can take up to a minute.')
    try {
      const r = await db.pairPeerloomSeeder(clean)
      setMsg(`Paired. ${r?.groups ?? 0} group${r?.groups === 1 ? ' is' : 's are'} backing up to it.`)
      setLink('')
    } catch (e) {
      const m = String(e?.message ?? e)
      setMsg(/invalid pairing|not a .*link|pairing link/i.test(m)
        ? 'That is not a seeder pairing link.'
        : /timed out|did not answer/i.test(m)
          ? 'Could not reach the seeder. Check that its dashboard still shows the code, then try again.'
          : 'Could not pair: ' + m)
    }
    setBusy(false); load()
  }

  async function setGroup (seederKey, groupId, on) {
    const id = seederKey + ':' + groupId
    setPending(p => ({ ...p, [id]: on }))
    try { await db.setPeerloomSeederGroup(seederKey, groupId, on) } catch (e) { setMsg(e?.message || 'Could not change that') }
    await load()
    setPending(p => { const { [id]: _, ...rest } = p; return rest })
  }

  async function forget (seederKey) {
    setConfirm(null); setBusy(true); setMsg('Stopping…')
    try {
      const r = await db.forgetPeerloomSeeder(seederKey)
      const kept = r?.kept ?? []
      setMsg(kept.length
        ? `Stopped on this computer. ${kept.length === 1 ? 'This group still uses it' : 'These groups still use it'}: ${kept.map(g => g.addedByName ? `${g.name} (added by ${g.addedByName})` : g.name).join(', ')}. Only whoever added it or the group owner can remove it there.`
        : 'Stopped using this seeder.')
    } catch (e) { setMsg('Could not stop: ' + (e?.message ?? e)) }
    setBusy(false); load()
  }

  const small = { fontSize: 12, color: tokens.muted, lineHeight: 1.5 }
  const listLine = calendarListLine(st)
  const calLine = calendarsLine(st)
  const persLine = personalLine(st)
  return (
    <Section tokens={tokens} title="PeerLoom Seeder" {...section}>
      <div style={{ ...small, padding: '4px 0 8px' }}>
        An always-on box that keeps your groups available when your devices are off, and keeps your
        calendar list so your 12 words can bring your calendars back. It only ever holds scrambled data.
        Paste the pairing link its dashboard shows.
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input value={link} onChange={e => { setLink(e.target.value); setMsg('') }}
          onKeyDown={e => { if (e.key === 'Enter') pair() }}
          placeholder="Pairing link" spellCheck={false} disabled={busy}
          style={{ flex: 1, minWidth: 0, padding: '7px 10px', fontSize: 12, borderRadius: 5,
            border: `1px solid ${tokens.border}`, background: tokens.bg, color: tokens.text,
            fontFamily: 'ui-monospace, monospace', outline: 'none' }} />
        <button onClick={pair} disabled={busy || !link.trim()}
          style={{ ...btnBase, opacity: busy || !link.trim() ? 0.5 : 1, cursor: busy || !link.trim() ? 'default' : 'pointer' }}>
          Pair
        </button>
      </div>
      {msg && <div style={{ ...small, paddingTop: 6 }}>{msg}</div>}
      {listLine && <div style={{ ...small, paddingTop: 6 }}>{listLine}</div>}
      {persLine && <div style={{ ...small, paddingTop: 2 }}>{persLine}</div>}
      {calLine && <div style={{ ...small, paddingTop: 2, color: calLine.warn ? '#F5A623' : tokens.muted }}>{calLine.text}</div>}
      {seeders.map(sd => (
        <div key={sd.seederKey} style={{ marginTop: 8, padding: '10px 12px', borderRadius: 6, border: `1px solid ${tokens.border}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0, fontSize: 12, fontFamily: 'ui-monospace, monospace', color: tokens.text,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {sd.seederKey.slice(0, 16)}…
            </div>
            {sd.paired && confirm !== sd.seederKey && (
              <button onClick={() => setConfirm(sd.seederKey)} disabled={busy}
                style={{ ...btnBase, padding: '4px 10px', fontSize: 12, color: '#C0504A', borderColor: '#C0504A' }}>
                Stop using
              </button>
            )}
            {confirm === sd.seederKey && (
              <>
                <button onClick={() => setConfirm(null)} style={{ ...btnBase, padding: '4px 10px', fontSize: 12 }}>Keep</button>
                <button onClick={() => forget(sd.seederKey)}
                  style={{ ...btnBase, padding: '4px 10px', fontSize: 12, background: '#C0504A', color: '#fff', borderColor: '#C0504A' }}>
                  Stop using it
                </button>
              </>
            )}
          </div>
          {confirm === sd.seederKey && (
            <div style={{ ...small, paddingTop: 6 }}>
              This computer stops backing up to it, and removes it from the groups you added it to.
            </div>
          )}
          {sd.groups.map(g => {
            const p = pending[sd.seederKey + ':' + g.groupId]
            const busyRow = p !== undefined
            return (
              <div key={g.groupId} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0 0 12px',
                opacity: g.canChange && !busyRow ? 1 : 0.6 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: tokens.text }}>{g.name}</div>
                  {g.on && !g.canChange && (
                    <div style={{ fontSize: 11, color: tokens.muted }}>
                      Added by {g.addedByName || 'a member'}. Only they or the group owner can remove it.
                    </div>
                  )}
                </div>
                {busyRow && <span style={{ fontSize: 11, color: tokens.muted }}>{p ? 'Adding…' : 'Removing…'}</span>}
                <div style={{ pointerEvents: g.canChange && !busyRow ? 'auto' : 'none' }}>
                  <ToggleSwitch tokens={tokens} value={busyRow ? p : g.on} onChange={(v) => setGroup(sd.seederKey, g.groupId, v)} />
                </div>
              </div>
            )
          })}
        </div>
      ))}
      <button onClick={() => sync?.openURL?.('https://peerloomllc.com/seeder')}
        style={{ background: 'none', border: 'none', padding: '8px 0 0', fontSize: 12, color: tokens.accent, cursor: 'pointer', fontFamily: tokens.font }}>
        Get PeerLoom Seeder
      </button>
    </Section>
  )
}

// Automatic .ics export to a folder (TODO #186). Settings and the folder live
// in Electron main; useAutoExport in App.jsx does the writing, so this section
// only edits the settings.
function AutoExportSection ({ tokens, groups, personalCalendars = [], autoExport, section, row, btnBase }) {
  const { config, update, pickFolder } = autoExport
  const [encFormOpen, setEncFormOpen] = useState(false)
  const [encPw, setEncPw] = useState('')
  const [encConfirm, setEncConfirm] = useState('')
  const [encErr, setEncErr] = useState('')
  const [encBusy, setEncBusy] = useState(false)
  const chosen = new Set(config.calendars ?? [])
  // TODO #189: one entry per personal calendar once there is more than one.
  const calendars = [{ id: 'personal', name: personalCalendars.length > 1 ? 'All personal' : 'Personal' },
                    ...(personalCalendars.length > 1 ? personalCalendars.map(c => ({ id: 'personal:' + c.id, name: c.name })) : []),
                    ...groups.map(g => ({ id: g.id, name: g.name || 'Untitled group' }))]

  async function handleEnable (next) {
    let cfg = config
    if (next && !cfg.folder) {
      cfg = await pickFolder()
      if (!cfg?.folder) return
    }
    // First switch-on ticks every calendar, so it does something right away.
    const patch = { enabled: next }
    if (next && !(cfg.calendars ?? []).length) patch.calendars = calendars.map(c => c.id)
    await update(patch)
  }

  function toggleCalendar (id, on) {
    const next = new Set(chosen)
    if (on) next.add(id); else next.delete(id)
    update({ calendars: [...next] })
  }

  async function handleEncryptToggle (on) {
    setEncErr('')
    if (on && config.encryptionAvailable === false) {
      setEncErr('OS keyring unavailable; cannot save a backup password on this machine.')
      return
    }
    if (on && !config.hasPassword) {
      setEncPw(''); setEncConfirm(''); setEncFormOpen(true)
      return
    }
    setEncBusy(true)
    try { await update({ encrypted: on }) }
    catch (e) { setEncErr(e?.message || 'Could not update encryption setting.') }
    finally { setEncBusy(false) }
  }

  async function handleSavePassword () {
    if (!encPw) { setEncErr('Enter a password.'); return }
    if (encPw !== encConfirm) { setEncErr('Passwords do not match.'); return }
    setEncBusy(true); setEncErr('')
    try {
      await update({ password: encPw, encrypted: true })
      setEncPw(''); setEncConfirm(''); setEncFormOpen(false)
    } catch (e) {
      setEncErr(e?.message || 'Could not save password.')
    } finally {
      setEncBusy(false)
    }
  }

  let status = config.encrypted
    ? 'Keeps one password-encrypted .ics.enc file per calendar in the folder you pick and updates it whenever events change, as long as PearCal is running. You will need your password to import them.'
    : 'Keeps one .ics file per calendar in a folder you pick and updates it whenever events change, as long as PearCal is running (the tray counts). Other apps on this computer, such as a backup tool or an AI assistant, can read them. Anyone who can open the folder can read these events.'
  if (config.enabled && config.lastError) status = 'Could not write to the folder: ' + config.lastError
  else if (config.enabled && config.lastWrite) status = 'Last updated ' + new Date(config.lastWrite).toLocaleString() + '.'

  return (
    <Section tokens={tokens} title="Automatic export" value={config.enabled && config.folder ? 'On' : ''} {...section}>
      <div style={row}>
        <div style={{ flex: 1, fontSize: 13 }}>Keep a copy in a folder</div>
        <ToggleSwitch tokens={tokens} value={!!(config.enabled && config.folder)} onChange={handleEnable} />
      </div>
      {config.folder && (
        <div style={row}>
          <div title={config.folder} style={{ flex: 1, minWidth: 0, fontSize: 12, color: tokens.muted,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{config.folder}</div>
          <button onClick={pickFolder} style={btnBase}>Change folder</button>
        </div>
      )}
      {config.enabled && config.folder && calendars.map(c => (
        <div key={c.id} style={{ ...row, padding: '5px 0' }}>
          <div style={{ flex: 1, fontSize: 13 }}>{c.name}</div>
          <ToggleSwitch tokens={tokens} value={chosen.has(c.id)} onChange={on => toggleCalendar(c.id, on)} />
        </div>
      ))}
      {config.enabled && config.folder && (<>
        <div style={{ ...row, marginTop: 4, paddingTop: 8, borderTop: `1px solid ${tokens.border}` }}>
          <div style={{ flex: 1, fontSize: 13 }}>Encrypt backups (.ics.enc)</div>
          <ToggleSwitch tokens={tokens} value={!!config.encrypted} onChange={on => { if (!encBusy) handleEncryptToggle(on) }} />
        </div>
        {config.encrypted && !encFormOpen && (
          <div style={row}>
            <div style={{ flex: 1, fontSize: 12, color: tokens.muted }}>Password set</div>
            <button disabled={encBusy} onClick={() => { setEncPw(''); setEncConfirm(''); setEncErr(''); setEncFormOpen(true) }} style={btnBase}>Change password</button>
          </div>
        )}
        {encFormOpen && (
          <div style={{ marginTop: 6, padding: 10, borderRadius: 8, border: `1px solid ${tokens.border}`, background: tokens.bg, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input type="password" value={encPw} onChange={e => { setEncPw(e.target.value); setEncErr('') }}
              placeholder="Backup password"
              style={{ width: '100%', boxSizing: 'border-box', padding: '6px 10px', borderRadius: 6, fontSize: 12,
                border: `1px solid ${tokens.border}`, background: tokens.surface, color: tokens.text, fontFamily: tokens.font, outline: 'none' }} />
            <input type="password" value={encConfirm} onChange={e => { setEncConfirm(e.target.value); setEncErr('') }}
              placeholder="Confirm password"
              style={{ width: '100%', boxSizing: 'border-box', padding: '6px 10px', borderRadius: 6, fontSize: 12,
                border: `1px solid ${tokens.border}`, background: tokens.surface, color: tokens.text, fontFamily: tokens.font, outline: 'none' }} />
            <div style={{ fontSize: 11, color: tokens.muted }}>
              A forgotten password cannot be recovered.
            </div>
            {encErr && <div style={{ fontSize: 11, color: '#D45F7A' }}>{encErr}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button disabled={encBusy} onClick={() => { setEncFormOpen(false); setEncPw(''); setEncConfirm(''); setEncErr('') }}
                style={{ ...btnBase, flex: 1 }}>Cancel</button>
              <button disabled={encBusy} onClick={handleSavePassword}
                style={{ ...btnBase, flex: 1, background: tokens.accent, color: tokens.bg, borderColor: tokens.accent }}>
                Save password
              </button>
            </div>
          </div>
        )}
        {!encFormOpen && encErr && (
          <div style={{ fontSize: 12, color: '#D45F7A', paddingTop: 4 }}>{encErr}</div>
        )}
      </>)}
      <div style={{ fontSize: 12, color: tokens.muted, lineHeight: 1.5, paddingTop: 6 }}>
        {status}
      </div>
    </Section>
  )
}

// A part of Settings that folds. Its content stays mounted, so folding it does
// not lose a half-typed pairing link. `value` sums it up on the closed line.
function Section ({ tokens, title, value, open, onToggle, children }) {
  const ref = useRef(null)
  const wasOpen = useRef(open)
  // Opening one closes another, which may push this one out of view.
  useEffect(() => {
    if (open && !wasOpen.current) ref.current.scrollIntoView({ block: 'nearest' })
    wasOpen.current = open
  }, [open])
  return (
    <div ref={ref} style={{ borderBottom: `1px solid ${tokens.border}` }}>
      <button onClick={onToggle} aria-expanded={open} style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '11px 0',
        background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left',
        color: tokens.text, fontFamily: tokens.font, fontSize: 13, fontWeight: 600,
      }}>
        <span style={{ flex: 1 }}>{title}</span>
        {value && <span style={{ fontSize: 12, fontWeight: 400, color: tokens.muted }}>{value}</span>}
        <span aria-hidden style={{ width: 12, textAlign: 'center', fontSize: 16, lineHeight: 1, color: tokens.muted,
          transition: 'transform 0.15s', transform: open ? 'rotate(90deg)' : 'none' }}>›</span>
      </button>
      <div style={{ display: open ? 'block' : 'none', paddingBottom: 14 }}>{children}</div>
    </div>
  )
}

export function ToggleSwitch ({ tokens, value, onChange }) {
  return (
    <button
      onClick={() => onChange(!value)}
      role="switch"
      aria-checked={value}
      style={{
        width: 36, height: 20, borderRadius: 10,
        background: value ? tokens.accent : tokens.border,
        border: 'none', position: 'relative', cursor: 'pointer',
        padding: 0, flexShrink: 0,
        transition: 'background 120ms ease',
      }}>
      <div style={{
        position: 'absolute', top: 2, left: value ? 18 : 2,
        width: 16, height: 16, borderRadius: '50%',
        background: '#fff',
        transition: 'left 120ms ease',
      }} />
    </button>
  )
}
