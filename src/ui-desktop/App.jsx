// PearCal Desktop renderer — Apple-Calendar-shaped layout. Phases:
//   D2 — scaffold + Day view (read-only)
//   D3 — sidebar mini-month + group toggles + Week/Month views
//   D4 — mouse interactions (click/right-click), EventModal, Inspector
//   D5 — global keyboard shortcuts + Cmd+K command palette
//   D6 — density + hover polish
//   D7.1 — Profile / Settings / Group Settings modals
// Mobile renderer (src/ui/App.jsx) is untouched.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  useProfile, useGroups, useEvents, useRsvps, useHolidayRepair, useForeverTopUp, useCalendars, useWebCalendars,
  emitter, Tour, WhatsNew, readWhatsNew,
} from '../ui-shared/index.js'
import { Sidebar } from './components/Sidebar/index.jsx'
import { Toolbar } from './components/Toolbar.jsx'
import { DayView } from './components/DayView.jsx'
import { WeekView } from './components/WeekView.jsx'
import { MonthView } from './components/MonthView.jsx'
import { AgendaView } from './components/AgendaView.jsx'
import { EventModal } from './components/EventModal.jsx'
import { ScopePrompt } from './components/ScopePrompt.jsx'
import { EventInspector } from './components/EventInspector.jsx'
import { ContextMenu } from './components/ContextMenu.jsx'
import { CommandPalette } from './components/CommandPalette.jsx'
import { ProfileModal } from './components/ProfileModal.jsx'
import { SettingsModal } from './components/SettingsModal.jsx'
import { ImportIcsModal } from './components/ImportIcsModal.jsx'
import { AboutModal, APP_VERSION } from './components/AboutModal.jsx'
import { GroupSettingsModal } from './components/GroupSettingsModal.jsx'
import { NewGroupModal } from './components/NewGroupModal.jsx'
import { JoinGroupModal } from './components/JoinGroupModal.jsx'
import { LinkedDevicesModal } from './components/LinkedDevicesModal.jsx'
import { OnboardingScreen } from './components/OnboardingScreen.jsx'
import { PairErrorModal, LinkConfirm } from './components/PairErrorModal.jsx'
import { isPairLink, linkQuestion } from '../ui-shared/lib/linkQuestion.js'
import { useViewState } from './hooks/useViewState.js'
import { CalendarEditModal } from './components/CalendarEditModal.jsx'
import { WebCalendarModal } from './components/WebCalendarModal.jsx'
import { useAutoExport } from './hooks/useAutoExport.js'
import { useEventActions } from './hooks/useEventActions.js'
import { useKeyboard } from './hooks/useKeyboard.js'
import { canEditEvent } from './lib/eventPermissions.js'
import { RecoveryPhraseModal } from './components/RecoveryPhraseModal.jsx'
import { parsePearLink, findLinkedEvent, MISSING_EVENT_MESSAGE } from '../ui-shared/lib/pearLinks.js'
import { defaultReminders } from '../lib/reminders.js'
import { defaultGroupsFor } from '../ui-shared/lib/defaultGroup.js'
import { defaultStartupView } from '../ui-shared/lib/defaultView.js'
import { desktopColorTokens } from '../ui-shared/lib/appColors.js'
import { themeModeFromProfile, resolveIsDark, readSystemDark, subscribeSystemDark } from '../ui-shared/lib/themeMode.js'

const FONT = "'Manrope', -apple-system, BlinkMacSystemFont, sans-serif"

const DARK_TOKENS = {
  bg:        '#0E0D0C',
  surface:   '#1A1916',
  border:    '#2C2A26',
  text:      '#F2EFE8',
  muted:     '#9E988C',
  accent:    '#C8922A',
  edge:      '#746D64',   // edges of fields, and switches that are off
  error:     '#CC726D',
  warn:      '#E5864A',
  success:   '#5DBF8A',
  font:      FONT,
}

const LIGHT_TOKENS = {
  bg:        '#FFFFFF',
  surface:   '#F6F4EE',
  border:    '#E2DED4',
  text:      '#1A1816',
  muted:     '#6E6A5E',
  accent:    '#8A6219',
  edge:      '#8F856D',
  error:     '#B3443E',
  warn:      '#9C581C',
  success:   '#367451',
  font:      FONT,
}

export default function App ({ db, notifs, sync }) {
  const [profile, setProfile] = useProfile(db, emitter)
  // Theme is device-local: profile.themeMode (and legacy profile.dark) lives
  // in local Hyperbee only, since updateProfile syncs just name and avatar.
  const [systemDark, setSystemDark] = useState(() => readSystemDark())
  useEffect(() => subscribeSystemDark(setSystemDark), [])
  const isDark = resolveIsDark(themeModeFromProfile(profile), systemDark)
  const tokens = useMemo(() => ({ ...(isDark ? DARK_TOKENS : LIGHT_TOKENS), ...desktopColorTokens(profile, isDark) }),
    [isDark, profile?.accent, profile?.background])
  // Stamp the theme onto <body> so the global hover-wash CSS var (in
  // electron/src/renderer/index.html) picks the right tint - white wash
  // for dark surfaces, black wash for light. Without this, light-mode
  // hover is invisible (white-on-white).
  useEffect(() => {
    if (typeof document === 'undefined') return
    const theme = isDark ? 'dark' : 'light'
    document.body.setAttribute('data-theme', theme)
    document.body.style.setProperty('--focus-ring', tokens.accent)
    document.documentElement.style.colorScheme = theme
  }, [isDark, tokens.accent])
  const [groups, setGroups] = useGroups(db)
  // #163 - desktop already bridged `pendingApproval` in main.jsx and already had
  // the `listPendingApprovals` proxy entry; nothing ever consumed either, so a
  // joiner waiting on the owner saw no explanation at all.
  const [pendingApprovalGroups, setPendingApprovalGroups] = useState(() => new Set())
  const [events, setEvents, eventsReady] = useEvents(db)
  const [myRsvps] = useRsvps(db)
  // Move any holiday event still sitting at a date an older build got wrong.
  useHolidayRepair(db, profile, events, setEvents, eventsReady)
  // Another year of every "repeat forever" series, birthdays included (#183).
  useForeverTopUp(db, events, setEvents, eventsReady)
  const view      = useViewState()
  const appliedDefaultView = useRef(false)
  useEffect(() => {
    if (!profile || appliedDefaultView.current) return
    appliedDefaultView.current = true
    view.applyDefaultMode(defaultStartupView(profile, 'day'))
  }, [profile, view.applyDefaultMode])
  // Personal calendars + per-device show/hide, persisted (TODO #189). The group
  // checkboxes the sidebar already had now go through the same stored list.
  const cal = useCalendars(db, { activeHolidayCountries: profile?.holidayCountries ?? [] })
  const visibleGroups = useMemo(() => ({
    isVisible: id => !cal.isHidden('group:' + id),
    toggle: id => cal.toggle('group:' + id),
  }), [cal.isHidden, cal.toggle])
  const [calendarEdit, setCalendarEdit] = useState(null) // null | {} (new) | calendar
  // Web calendar subscriptions (TODO #189 phase 2): read-only events built in
  // memory from each downloaded feed.
  const web = useWebCalendars(db, notifs, defaultReminders(profile).join())
  const [webEdit, setWebEdit] = useState(null) // null | {} (new) | subscription
  const autoExport = useAutoExport(db, events, groups, eventsReady, cal.calendars)
  const { saveEvent, deleteEvent } = useEventActions({
    db, notifs, sync, profile, events, setEvents,
  })

  // Interaction state: at most one of these is open at a time
  // (modal | inspector | contextMenu | palette | profileOpen | settingsOpen | groupSettings).
  const [modal,         setModal]         = useState(null)        // { mode, initial }
  const [inspector,     setInspector]     = useState(null)        // { ev, x, y }
  const [contextMenu,   setContextMenu]   = useState(null)        // { x, y, items }
  const [paletteOpen,   setPaletteOpen]   = useState(false)
  const [profileOpen,   setProfileOpen]   = useState(false)
  const [settingsOpen,  setSettingsOpen]  = useState(false)
  const [icsImport,     setIcsImport]     = useState(null)        // { events, filename } from a picked .ics
  const [aboutOpen,     setAboutOpen]     = useState(false)
  const [groupSettings, setGroupSettings] = useState(null)        // group object or null
  const [newGroupOpen,  setNewGroupOpen]  = useState(false)
  const [joinGroupOpen, setJoinGroupOpen] = useState(false)
  const [joinUrl,       setJoinUrl]       = useState('')  // invite link that opened the join modal
  // The one-time Recovery phrase screen waits a moment after launch, so it does
  // not cover the calendar before it has even drawn.
  const [phraseIntroReady, setPhraseIntroReady] = useState(false)
  useEffect(() => {
    if (!profile?.onboardingComplete) return
    const t = setTimeout(() => setPhraseIntroReady(true), 1500)
    return () => clearTimeout(t)
  }, [profile?.onboardingComplete])
  const [linkedDevicesOpen, setLinkedDevicesOpen] = useState(false)
  // Its window shows how linking ends, so open it for the question and after the
  // page was loaded again.
  useEffect(() => {
    if (!db || !profile?.onboardingComplete) return
    const show = () => db.getPairingStatus().then(s => { if (s?.active && !s.completed) setLinkedDevicesOpen(true) }).catch(() => {})
    show()
    emitter.on('pairingConfirm', show)
    return () => emitter.off('pairingConfirm', show)
  }, [db, profile?.onboardingComplete])
  const [pendingLink, setPendingLink] = useState('')      // a device link, until the person agrees
  const [acceptedLink, setAcceptedLink] = useState(null)  // { url }, an object so the same link can be tried again
  // A message about a link: an event this person does not have, or PearOffice
  // not installed. { title, message, page? }
  const [linkNotice, setLinkNotice] = useState(null)
  // The release notes, once after an update: read when the profile first loads,
  // shown when nothing else is open.
  const [newNotes, setNewNotes] = useState(null)
  const [showNewNotes, setShowNewNotes] = useState(false)
  const newNotesRead = useRef(false)
  useEffect(() => {
    if (!profile || newNotesRead.current) return
    newNotesRead.current = true
    setNewNotes(readWhatsNew(APP_VERSION, !!profile.onboardingComplete))
  }, [profile])
  const anythingOpen = !!(modal || inspector || contextMenu || paletteOpen || profileOpen || settingsOpen || icsImport || aboutOpen ||
    groupSettings || newGroupOpen || joinGroupOpen || linkedDevicesOpen || linkNotice || calendarEdit || webEdit)
  useEffect(() => {
    if (newNotes && phraseIntroReady && profile?.recoveryPhraseIntroSeen && !profile.tourPending && !anythingOpen) setShowNewNotes(true)
  }, [newNotes, phraseIntroReady, profile?.recoveryPhraseIntroSeen, profile?.tourPending, anythingOpen])

  const groupsById = useMemo(() => {
    const map = new Map()
    for (const g of groups) map.set(g.id, g)
    return map
  }, [groups])

  const visibleEvents = useMemo(() => cal.filterEvents(web.events.length ? events.concat(web.events) : events),
    [events, web.events, cal.filterEvents])

  // Profile may be null on first render (the bare backend hasn't replied
  // to getProfile yet). Don't early-return here: every hook below this
  // point — closeAllTransient, commands useMemo, useKeyboard — must
  // run unconditionally to satisfy the Rules of Hooks. The loading state
  // is rendered inline at the bottom of the function instead.
  const use24h    = profile?.use24h ?? !new Intl.DateTimeFormat([], { hour: 'numeric' }).format(0).match(/am|pm/i)
  const weekStart = profile?.weekStart ?? 0

  // Interaction handlers — passed down to views. allDay defaults OFF;
  // EventModal computes smart-default start/end times when none are
  // passed (matches mobile App.jsx's openCreate semantics).
  // The optional `anchor` carries click coords ({x, y}) so EventModal
  // can position itself adjacent to the click instead of dead-center —
  // matches Apple Calendar's "popover stays out of your way" behavior.
  // Falls back to centered when no anchor is provided ("+ New", N key,
  // palette command, etc.).
  function openCreateAt (date, start, end, anchor) {
    setInspector(null); setContextMenu(null); setPaletteOpen(false)
    setModal({ mode: 'create', initial: { date, start, end, allDay: false, groups: defaultGroupsFor(profile, groups) }, anchor: anchor ?? null })
  }
  function openInspector (ev, x, y) {
    setContextMenu(null); setModal(null); setPaletteOpen(false)
    setInspector({ ev, x, y })
  }
  function openContextMenu (x, y, items) {
    setInspector(null); setModal(null); setPaletteOpen(false)
    setContextMenu({ x, y, items })
  }
  function openEditModal (ev, anchor) {
    setInspector(null); setContextMenu(null); setPaletteOpen(false)
    setModal({ mode: 'edit', initial: ev, anchor: anchor ?? null })
  }

  // Incoming pearcal://day and pearcal://event links, from another app (via
  // main.jsx's __pearHandleInvite) or from a link in an event's notes
  // (proposals/2026-10-26-pearcal-pearoffice-links.md in the suite root).
  const openLinkRef = useRef(null)
  openLinkRef.current = async (url) => {
    const l = parsePearLink(url)
    if (!l) return
    if (l.kind === 'day') {
      setModal(null); setInspector(null)
      view.setSelectedDate(l.date); view.setMode('day')
      return
    }
    if (l.kind !== 'event') return
    const all = (db ? await db.listEvents().catch(() => null) : null) ?? events
    const found = findLinkedEvent(all, l.calendarId, l.eventId)
    if (found.missing) { setLinkNotice({ title: 'Event not found', message: MISSING_EVENT_MESSAGE }); return }
    view.setSelectedDate(found.event.date); view.setMode('day')
    // Close any open event first, so the modal starts fresh with this one.
    setModal(null)
    setTimeout(() => openEditModal(found.event), 0)
  }
  useEffect(() => {
    const onLink = (e) => {
      let buffered = []
      try { buffered = window.__pearDrainLinks?.() ?? [] } catch {}
      const url = e?.detail || buffered[buffered.length - 1]
      if (url) openLinkRef.current?.(url)
    }
    const onMissing = (e) => {
      const app = e.detail
      if (app) setLinkNotice({ title: `${app.name} isn't installed`, message: `${app.name} isn't installed on this device.`, page: app.page, appName: app.name })
    }
    window.addEventListener('pear:openLink', onLink)
    window.addEventListener('pear:appMissing', onMissing)
    onLink(null)
    return () => {
      window.removeEventListener('pear:openLink', onLink)
      window.removeEventListener('pear:appMissing', onMissing)
    }
  }, [])
  // Close any transient layer — the universal Esc handler. EventModal,
  // EventInspector, ContextMenu, CommandPalette, ProfileModal,
  // SettingsModal, and GroupSettingsModal each also bind Esc locally,
  // but this fallback covers focus-elsewhere edge cases.
  const closeAllTransient = useCallback(() => {
    setModal(null); setInspector(null); setContextMenu(null); setPaletteOpen(false)
    setProfileOpen(false); setSettingsOpen(false); setAboutOpen(false); setGroupSettings(null)
    setNewGroupOpen(false); setJoinGroupOpen(false)
    setLinkedDevicesOpen(false); setAcceptedLink(null)
  }, [])

  // A clicked invite link (main.jsx's __pearHandleInvite) opens the join modal
  // with the link filled in. Nothing listened for this before.
  useEffect(() => {
    const onJoin = () => {
      const url = window.__pearPendingJoin
      window.__pearPendingJoin = null
      if (!url) return
      if (isPairLink(url)) { setPendingLink(url); return }
      closeAllTransient()
      setJoinUrl(url)
      setJoinGroupOpen(true)
    }
    window.addEventListener('pear:pendingJoin', onJoin)
    onJoin()
    return () => window.removeEventListener('pear:pendingJoin', onJoin)
  }, [closeAllTransient])

  function openSettings ()           { closeAllTransient(); setSettingsOpen(true) }
  function openAbout    ()           { closeAllTransient(); setAboutOpen(true) }
  function openProfile  ()           { closeAllTransient(); setProfileOpen(true) }
  function openGroupSettings (group) { closeAllTransient(); setGroupSettings(group) }
  function openNewGroup  ()          { closeAllTransient(); setNewGroupOpen(true) }
  function openJoinGroup ()          { closeAllTransient(); setJoinUrl(''); setJoinGroupOpen(true) }
  function openLinkedDevices ()      { closeAllTransient(); setLinkedDevicesOpen(true) }

  // Group create/join hand-off — mirrors mobile's addGroup
  // (src/ui/App.jsx:1021). The owner-create path skips the redundant
  // db.putGroup + sync.joinGroup since sync.createGroup already wrote
  // the group + members + base on the bare side.
  const addGroup = useCallback(async (g, opts) => {
    if (!opts?.alreadyJoined) {
      await db.putGroup(g).catch(() => {})
      for (const m of (g.members ?? [])) await db.putMember(g.id, m).catch(() => {})
      await sync?.joinGroup?.(g).catch(() => {})
    }
    setGroups(prev => prev.some(x => x.id === g.id) ? prev : [...prev, g])
  }, [db, sync, setGroups])

  // Profile updates: bare's `pear:profileChanged` only fires on
  // sibling-device sync, not local writes (bare.js:1555). Mirror mobile's
  // pattern (src/ui/App.jsx:1116) — write to bare AND optimistically update
  // local state so the UI refreshes immediately. A new name or picture also
  // goes into our entry in each calendar, or the others keep seeing the old
  // one (TODO #226). No auto-initials avatar generation: the modal handles
  // that explicitly.
  const updateProfile = useCallback(async (updates) => {
    await db.updateProfile(updates).catch(e => { throw e })
    setProfile(prev => ({ ...(prev ?? {}), ...updates }))
    const me = { ...profile, ...updates }
    if (me.name === profile?.name && me.avatar === profile?.avatar) return
    const avatar = me.avatar || me.name?.trim()[0]?.toUpperCase() || '?'
    for (const g of groups) {
      if (!g.members?.some(m => m.id === me.id)) continue
      // avatarHash null: it would still point at the old picture.
      const members = g.members.map(m => m.id === me.id ? { ...m, name: me.name, avatar, avatarHash: null } : m)
      await updateGroup({ ...g, members, updatedAt: Date.now() })
    }
  }, [db, sync, profile, groups, setProfile, setGroups])

  // Sync-event subscriptions — mirrors mobile (src/ui/App.jsx:418-590).
  // useGroups/useEvents only do an initial listGroups/listEvents on mount;
  // post-mount changes (autobase apply replicating the joiner's writer key,
  // owner pushing the authoritative member list, group rekeys, etc.) need
  // these to land back into local state.
  //
  // 'sync' fires after each autobase apply: full-reload re-fetches events
  // and the touched group; delta path patches events + refreshes the group
  // record when groupChanged is set (member-list changes set this).
  useEffect(() => {
    if (!db) return

    function refreshGroupRecord (groupId) {
      if (!groupId) return
      db.getGroup(groupId).then(g => {
        if (!g) return
        setGroups(prev => {
          const idx = prev.findIndex(x => x.id === groupId)
          if (idx === -1) return [...prev, g]
          const next = prev.slice()
          next[idx] = g
          return next
        })
      }).catch(() => {})
    }

    async function onSync (payload) {
      const groupId = typeof payload === 'string' ? payload : payload?.groupId
      const delta   = (payload && typeof payload === 'object') ? payload.delta : null
      if (!delta || delta.fullReload) {
        const fresh = await db.listEvents().catch(() => null)
        if (fresh) setEvents(fresh)
        refreshGroupRecord(groupId)
        return
      }
      const changed = delta.changedEvents ?? []
      const removed = delta.removedIds   ?? []
      if (changed.length || removed.length) {
        setEvents(prev => {
          const removedSet = new Set(removed)
          const changedMap = new Map(changed.map(e => [e.id, e]))
          const next = []
          const seen = new Set()
          for (const e of prev) {
            if (removedSet.has(e.id)) continue
            seen.add(e.id)
            next.push(changedMap.get(e.id) ?? e)
          }
          for (const e of changed) {
            if (!seen.has(e.id)) next.push(e)
          }
          return next
        })
      }
      if (delta.groupChanged) refreshGroupRecord(groupId)
    }

    function onGroupKeyUpdated (g) {
      if (!g?.id) return
      setGroups(prev => prev.map(x => x.id === g.id ? g : x))
    }

    function onGroupDeleted (gid) {
      if (!gid) return
      setGroups(prev => prev.filter(x => x.id !== gid))
      setEvents(prev => prev
        .map(e => ({ ...e, groups: (e.groups ?? []).filter(id => id !== gid) }))
        .filter(e => (e.groups ?? []).length > 0))
    }

    async function onGroupJoined (g) {
      if (!g) return
      const fresh = await db.listGroups().catch(() => null)
      if (fresh) setGroups(fresh)
      await db.resyncGroup?.(g.id).catch(() => {})
      const evts = await db.listEvents().catch(() => null)
      if (evts) setEvents(evts)
    }
    const onDomGroupJoined = (e) => onGroupJoined(e.detail)

    const onPendingApproval = (gid) =>
      setPendingApprovalGroups(prev => { const n = new Set(prev); n.add(gid); return n })
    const onPendingApprovalCleared = (gid) =>
      setPendingApprovalGroups(prev => { const n = new Set(prev); n.delete(gid); return n })

    db?.listPendingApprovals?.()
      .then(ids => { if (Array.isArray(ids)) setPendingApprovalGroups(new Set(ids)) })
      .catch(() => {})

    emitter.on('sync',            onSync)
    emitter.on('pendingApproval', onPendingApproval)
    emitter.on('pendingApprovalCleared', onPendingApprovalCleared)
    emitter.on('groupKeyUpdated', onGroupKeyUpdated)
    // #176: a restore from the 12 words opened its calendars, or a copy
    // replaced one. Both change the list wholesale.
    async function onRestoreChanged (st) {
      if (!db || !st || (st.state !== 'done' && st.state !== 'copied')) return
      const fresh = await db.listGroups().catch(() => null)
      if (fresh) setGroups(fresh)
      const evts = await db.listEvents().catch(() => null)
      if (evts) setEvents(evts)
    }
    emitter.on('groupDeleted',    onGroupDeleted)
    emitter.on('restoreChanged',  onRestoreChanged)
    emitter.on('group:joined',    onGroupJoined)
    window.addEventListener('pear:groupJoined', onDomGroupJoined)
    return () => {
      emitter.off('sync',            onSync)
      emitter.off('pendingApproval', onPendingApproval)
      emitter.off('pendingApprovalCleared', onPendingApprovalCleared)
      emitter.off('groupKeyUpdated', onGroupKeyUpdated)
      emitter.off('groupDeleted',    onGroupDeleted)
      emitter.off('restoreChanged',  onRestoreChanged)
      emitter.off('group:joined',    onGroupJoined)
      window.removeEventListener('pear:groupJoined', onDomGroupJoined)
    }
  }, [db, setGroups, setEvents])

  // Group mutations — same db.putGroup + sync.putGroup pattern mobile uses
  // (src/ui/App.jsx:1045-1056). Kept inline here rather than a hook because
  // the surface is just three actions and they all touch local groups state.
  const updateGroup = useCallback(async (updated) => {
    await db.putGroup(updated).catch(() => {})
    await sync?.putGroup(updated).catch(() => {})
    setGroups(prev => prev.map(g => g.id === updated.id ? updated : g))
  }, [db, sync, setGroups])

  const leaveGroup = useCallback(async (id) => {
    const g = groups.find(x => x.id === id)
    if (!g) return
    const updatedMembers = (g.members ?? []).filter(m => m.id !== profile?.id)
    const updatedGroup   = { ...g, members: updatedMembers, updatedAt: Date.now() }
    await db.putGroup(updatedGroup).catch(() => {})
    await sync?.memberLeft?.(id, profile?.id).catch(() => {})
    await db.deleteGroup(id).catch(() => {})
    await sync?.leaveGroup?.(id).catch(() => {})
    setGroups(prev => prev.filter(x => x.id !== id))
  }, [db, sync, groups, profile, setGroups])

  const deleteGroupAction = useCallback(async (id) => {
    await sync?.deleteGroup?.(id).catch(() => {})
    await db.deleteGroup(id).catch(() => {})
    await sync?.leaveGroup?.(id).catch(() => {})
    setGroups(prev => prev.filter(x => x.id !== id))
  }, [db, sync, setGroups])

  // A copy is a NEW event and belongs to whoever made it. Carrying the original
  // `creatorId` through produced a copy attributed to someone else which, if it
  // was also "Only me", the duplicator could not then edit (#162).
  function duplicateOf (ev) {
    return { ...ev, id: undefined, recurrence: 'none', recurrenceDays: undefined, recurrenceId: '',
             creatorId: profile?.id ?? '', rsvpEnabled: false }
  }

  // A repeating event asks which ones to delete first (#257).
  const [deletePrompt, setDeletePrompt] = useState(null)
  // A repeating event dragged to a new time, waiting for that answer (#516).
  const [dragPrompt, setDragPrompt] = useState(null)
  function requestDelete (ev) {
    if (ev.recurrenceId) setDeletePrompt(ev)
    else deleteEvent(ev.id)
  }

  function buildEventContextItems (ev, anchorX, anchorY) {
    const anchor = (anchorX != null && anchorY != null) ? { x: anchorX, y: anchorY } : null
    const mayEdit = canEditEvent(ev, profile?.id)
    return [
      // Edit stays on a locked event — the modal opens read-only, which is how
      // you read the full details. Delete does not: it would append a
      // group-wide deletion of an event this user does not own.
      { label: mayEdit ? 'Edit' : 'View', onClick: () => openEditModal(ev, anchor) },
      { label: 'Duplicate', onClick: () => setModal({ mode: 'create', initial: duplicateOf(ev), anchor }) },
      ...(mayEdit ? [
        { divider: true },
        { label: 'Delete', danger: true, onClick: () => requestDelete(ev) },
      ] : []),
    ]
  }

  function buildSlotContextItems (date, start, anchorX, anchorY) {
    const anchor = (anchorX != null && anchorY != null) ? { x: anchorX, y: anchorY } : null
    return [
      { label: 'New event here', onClick: () => openCreateAt(date, start, start ? bumpHalfHour(start) : '', anchor) },
    ]
  }

  // Drag-commit: View hands back the dragged event with mode + delta-min;
  // we compute the new start/end (preserving duration on move, clamping
  // resize to a 30-min minimum and the day boundary), then ship it through
  // saveEvent — same path the modal uses, so per-group sync fires too.
  function commitEventDrag ({ ev, mode, deltaMin }) {
    // Dragging is a silent edit with no form and no Save button, so it was the
    // easiest way to rewrite an event you do not own (#162). The view snaps the
    // block back on its own once no save arrives.
    if (!canEditEvent(ev, profile?.id)) return
    const startMin = toMin(ev.start || '00:00')
    const endMin   = toMin(ev.end   || ev.start || '00:00')
    const duration = Math.max(30, endMin - startMin)
    let newStart, newEnd
    if (mode === 'move') {
      newStart = Math.max(0, Math.min(24 * 60 - duration, startMin + deltaMin))
      newEnd   = newStart + duration
    } else if (mode === 'top') {
      newStart = Math.max(0, Math.min(endMin - 30, startMin + deltaMin))
      newEnd   = endMin
    } else {
      newStart = startMin
      newEnd   = Math.max(startMin + 30, Math.min(24 * 60, endMin + deltaMin))
    }
    const moved = { ...ev, start: fromMin(newStart), end: fromMin(newEnd) }
    if (ev.recurrenceId) { setDragPrompt(moved); return }
    saveEvent(moved, {})
  }

  const interactions = {
    onSlotClick:        (date, start, end, x, y) => openCreateAt(date, start, end, (x != null && y != null) ? { x, y } : null),
    onEventClick:       openInspector,
    onEventContextMenu: (ev, x, y) => openContextMenu(x, y, buildEventContextItems(ev, x, y)),
    onSlotContextMenu:  (date, start, x, y) => openContextMenu(x, y, buildSlotContextItems(date, start, x, y)),
    onEventDragCommit:  commitEventDrag,
  }

  // While a create-mode EventModal is open with a non-all-day time
  // range, project a ghost block onto the timeline at that range so the
  // calendar context stays visible behind the popover. Apple Calendar
  // does the same — the placeholder you see during drag-to-create
  // doesn't disappear when the form opens.
  const pendingCreateRange = (() => {
    if (modal?.mode !== 'create') return null
    const i = modal.initial ?? {}
    if (i.allDay) return null
    if (!i.date || !i.start) return null
    const fromMin_ = toMin(i.start)
    const toMin_ = i.end ? toMin(i.end) : Math.min(24 * 60, fromMin_ + 60)
    if (toMin_ <= fromMin_) return null
    return { date: i.date, from: fromMin_, to: toMin_, title: i.title || '(new event)' }
  })()

  const viewProps = {
    tokens: tokens,
    events: visibleEvents,
    groupsById,
    myRsvps,
    selectedDate: view.selectedDate,
    setSelectedDate: view.setSelectedDate,
    use24h,
    weekStart,
    interactions,
    pendingCreateRange,
  }

  // Command list for the palette. Includes static commands, group
  // visibility toggles, group-settings entries, and one entry per event
  // so users can jump-to-event by typing a title fragment.
  const commands = useMemo(() => {
    const out = [
      { id: 'view:day',   icon: '☷', label: 'View: Day',   hint: 'Switch to day view',   shortcut: '1',     action: () => view.setMode('day') },
      { id: 'view:week',  icon: '▥', label: 'View: Week',  hint: 'Switch to week view',  shortcut: '2',     action: () => view.setMode('week') },
      { id: 'view:month', icon: '▦', label: 'View: Month', hint: 'Switch to month view', shortcut: '3',     action: () => view.setMode('month') },
      { id: 'view:agenda', icon: '☰', label: 'View: Agenda', hint: 'Switch to agenda view', shortcut: '4',   action: () => view.setMode('agenda') },
      { id: 'goto:today', icon: '◉', label: 'Today',       hint: 'Jump to today',        shortcut: 'T',     action: () => view.goToToday() },
      { id: 'create:new', icon: '+', label: 'New Event',   hint: 'Create an event on the selected date', shortcut: 'N', action: () => openCreateAt(view.selectedDate, '', '') },
      { id: 'open:profile',   icon: '◐', label: 'Profile…',   hint: 'Edit your name + avatar', action: openProfile  },
      { id: 'open:settings',  icon: '⚙', label: 'Settings…',  hint: 'Display preferences', shortcut: '⌘,', action: openSettings },
      { id: 'open:about',     icon: 'ⓘ', label: 'About PearCal…', hint: 'How P2P works, donate, share, contact', action: openAbout },
      { id: 'group:new',      icon: '+', label: 'New Group…', hint: 'Create a group and invite people', action: openNewGroup },
      { id: 'group:join',     icon: '↘', label: 'Join Group…', hint: 'Paste an invite link to join', action: openJoinGroup },
      { id: 'open:devices',   icon: '⎌', label: 'Linked Devices…', hint: 'Pair another device or manage paired ones', action: openLinkedDevices },
    ]
    for (const g of groups) {
      const visible = visibleGroups.isVisible(g.id)
      out.push({
        id: 'toggle:' + g.id,
        icon: visible ? '☑' : '☐',
        label: (visible ? 'Hide ' : 'Show ') + (g.emoji ? g.emoji + ' ' : '') + g.name,
        hint: 'Toggle group visibility',
        action: () => visibleGroups.toggle(g.id),
      })
      out.push({
        id: 'group:' + g.id,
        icon: '⚙',
        label: 'Group settings: ' + (g.emoji ? g.emoji + ' ' : '') + g.name,
        hint: 'Edit name, color, members, leave/delete',
        action: () => openGroupSettings(g),
      })
    }
    for (const ev of events) {
      out.push({
        id: 'event:' + ev.id,
        icon: '·',
        label: ev.title || '(untitled)',
        hint: ev.date + (ev.allDay ? ' · all-day' : (ev.start ? ' · ' + ev.start : '')),
        action: () => {
          view.setSelectedDate(ev.date)
          view.setMode('day')
        },
      })
    }
    return out
  }, [groups, events, visibleGroups, view])

  useKeyboard({
    selectedDate:    view.selectedDate,
    setSelectedDate: view.setSelectedDate,
    mode:            view.mode,
    setMode:         view.setMode,
    navigate:        view.navigateBy,
    goToToday:       view.goToToday,
    onCreate:        () => openCreateAt(view.selectedDate, '', ''),
    onOpenPalette:   () => setPaletteOpen(true),
    onOpenSettings:  openSettings,
    onCloseTransient: closeAllTransient,
  })

  if (!profile) {
    return (
      <div style={{
        height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: tokens.bg, color: tokens.muted,
        fontFamily: tokens.font, fontSize: 14,
      }}>
        Loading PearCal…
      </div>
    )
  }

  // First-launch onboarding gate. Bare seeds an empty profile with no
  // onboardingComplete flag (bare.js:5837); flipping it via updateProfile
  // (either inline here or via a successful pair handshake) drops the
  // user into the calendar.
  const linkAsk = pendingLink && (
    <PairErrorModal tokens={tokens} error={linkQuestion('computer')} onClose={() => setPendingLink('')}
      onConfirm={() => {
        if (profile.onboardingComplete) openLinkedDevices()
        setAcceptedLink({ url: pendingLink }); setPendingLink('')
      }} />
  )
  if (!profile.onboardingComplete) {
    return (
      <>
        <OnboardingScreen
          tokens={tokens}
          profile={profile}
          db={db}
          updateProfile={updateProfile}
          openedLink={acceptedLink}
        />
        {linkAsk}
        <LinkConfirm tokens={tokens} db={db} />
      </>
    )
  }

  return (
    <div style={{
      height: '100vh', display: 'flex',
      background: tokens.bg, color: tokens.text,
      fontFamily: tokens.font,
    }}>
      <Sidebar
        tokens={tokens}
        profile={profile}
        groups={groups}
        selectedDate={view.selectedDate}
        setSelectedDate={view.setSelectedDate}
        miniCursor={view.miniCursor}
        setMiniCursor={view.setMiniCursor}
        visibleGroups={visibleGroups}
        cal={cal}
        onNewCalendar={() => setCalendarEdit({})}
        onCalendarContextMenu={(c, x, y) => {
          openContextMenu(x, y, [
            { label: 'Edit calendar…', onClick: () => setCalendarEdit(c) },
            { label: cal.isHidden('personal:' + c.id) ? 'Show events' : 'Hide events',
              onClick: () => cal.toggle('personal:' + c.id) },
          ])
        }}
        web={web}
        onNewWebCalendar={() => setWebEdit({})}
        onWebCalendarContextMenu={(sb, x, y) => {
          openContextMenu(x, y, [
            { label: 'Edit web calendar…', onClick: () => setWebEdit(sb) },
            { label: 'Download now', onClick: () => web.refresh(sb) },
            { label: cal.isHidden('sub:' + sb.id) ? 'Show events' : 'Hide events',
              onClick: () => cal.toggle('sub:' + sb.id) },
          ])
        }}
        pendingApprovalGroups={pendingApprovalGroups}
        onOpenProfile={openProfile}
        onOpenSettings={openSettings}
        onOpenAbout={openAbout}
        onNewGroup={openNewGroup}
        onJoinGroup={openJoinGroup}
        onGroupContextMenu={(g, x, y) => {
          openContextMenu(x, y, [
            { label: 'Group settings…', onClick: () => openGroupSettings(g) },
            { label: visibleGroups.isVisible(g.id) ? 'Hide events' : 'Show events',
              onClick: () => visibleGroups.toggle(g.id) },
            { divider: true },
            g.ownerId === profile.id
              ? { label: 'Delete group', danger: true, onClick: async () => {
                  if (confirm('Delete "' + g.name + '" for everyone?')) await deleteGroupAction(g.id)
                }}
              : { label: 'Leave group', danger: true, onClick: async () => {
                  const devices = await db.listLinkedDevices().catch(() => [])
                  const linked = devices.some(d => !d.isThisDevice)
                  if (confirm('Leave "' + g.name + '"?' + (linked ? ' This also removes it from your other linked devices.' : ''))) await leaveGroup(g.id)
                }},
          ])
        }}
      />
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <Toolbar
          tokens={tokens}
          selectedDate={view.selectedDate}
          setSelectedDate={view.setSelectedDate}
          mode={view.mode}
          setMode={view.setMode}
          navigateBy={view.navigateBy}
          goToToday={view.goToToday}
          isFullyToday={view.isFullyToday}
          onCreate={() => openCreateAt(view.selectedDate, '', '')}
        />
        {view.mode === 'day'   && <DayView   {...viewProps} />}
        {view.mode === 'week'  && <WeekView  {...viewProps} navDir={view.navDir} />}
        {view.mode === 'month' && <MonthView {...viewProps} navDir={view.navDir} setMode={view.setMode} />}
        {view.mode === 'agenda' && <AgendaView key={view.selectedDate} {...viewProps} />}
      </main>

      {modal && (
        <EventModal
          tokens={tokens}
          mode={modal.mode}
          initial={modal.initial}
          anchor={modal.anchor}
          groups={groups}
          calendars={cal.calendars}
          profile={profile}
          use24h={use24h}
          db={db}
          onSave={(ev, opts) => { saveEvent(ev, opts); setModal(null) }}
          onDelete={() => { requestDelete(modal.initial); setModal(null) }}
          onClose={() => setModal(null)}
        />
      )}
      {inspector && (
        <EventInspector
          tokens={tokens}
          ev={inspector.ev}
          anchor={{ x: inspector.x, y: inspector.y }}
          groupsById={groupsById}
          myId={profile?.id}
          use24h={use24h}
          canEdit={canEditEvent(inspector.ev, profile?.id)}
          sync={sync}
          onEdit={() => openEditModal(inspector.ev, { x: inspector.x, y: inspector.y })}
          onDelete={() => { requestDelete(inspector.ev); setInspector(null) }}
          onDuplicate={() => {
            const anchor = { x: inspector.x, y: inspector.y }
            setInspector(null)
            setModal({ mode: 'create', initial: duplicateOf(inspector.ev), anchor })
          }}
          onClose={() => setInspector(null)}
        />
      )}
      {deletePrompt && (
        <ScopePrompt tokens={tokens} title="Delete which events?" danger
                     onChoose={scope => { deleteEvent(deletePrompt.id, scope); setDeletePrompt(null) }}
                     onCancel={() => setDeletePrompt(null)} />
      )}
      {dragPrompt && (
        <ScopePrompt tokens={tokens} title="Apply changes to…"
                     onChoose={scope => { saveEvent(dragPrompt, { scope }); setDragPrompt(null) }}
                     onCancel={() => setDragPrompt(null)} />
      )}
      {linkNotice && (
        <div onMouseDown={() => setLinkNotice(null)} style={{
          position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.35)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div onMouseDown={e => e.stopPropagation()} style={{
            width: 320, padding: 18, borderRadius: 8, fontFamily: tokens.font,
            background: tokens.surface, color: tokens.text, border: `1px solid ${tokens.border}`,
            boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
          }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>{linkNotice.title}</div>
            <div style={{ fontSize: 13, color: tokens.muted, lineHeight: 1.5 }}>{linkNotice.message}</div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
              {linkNotice.page && (
                <button onClick={() => { sync?.openURL?.(linkNotice.page); setLinkNotice(null) }} style={{
                  padding: '6px 12px', fontSize: 12, borderRadius: 4, cursor: 'pointer', fontFamily: tokens.font,
                  border: `1px solid ${tokens.border}`, background: tokens.bg, color: tokens.text,
                }}>Get {linkNotice.appName}</button>
              )}
              <button onClick={() => setLinkNotice(null)} style={{
                padding: '6px 12px', fontSize: 12, borderRadius: 4, cursor: 'pointer', fontFamily: tokens.font,
                border: 'none', background: tokens.accent, color: tokens.bg,
              }}>OK</button>
            </div>
          </div>
        </div>
      )}
      {contextMenu && (
        <ContextMenu
          tokens={tokens}
          x={contextMenu.x} y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}
      {paletteOpen && (
        <CommandPalette
          tokens={tokens}
          commands={commands}
          onJumpToDate={(d) => view.setSelectedDate(d)}
          onClose={() => setPaletteOpen(false)}
        />
      )}
      {profileOpen && (
        <ProfileModal
          tokens={tokens}
          profile={profile}
          updateProfile={updateProfile}
          onClose={() => setProfileOpen(false)}
        />
      )}
      {settingsOpen && (
        <SettingsModal
          tokens={tokens}
          personalCalendars={cal.calendars}
          profile={profile}
          updateProfile={updateProfile}
          db={db}
          sync={sync}
          events={events}
          setEvents={setEvents}
          onSaveEvent={saveEvent}
          onDeleteEvent={deleteEvent}
          onOpenLinkedDevices={openLinkedDevices}
          onImportIcs={setIcsImport}
          groups={groups}
          autoExport={autoExport}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {icsImport && (
        <ImportIcsModal
          tokens={tokens}
          events={icsImport.events}
          filename={icsImport.filename}
          calName={icsImport.calName}
          groups={groups}
          calendars={cal.calendars}
          existingEventIds={new Set((events ?? []).flatMap(e => e.recurrenceId ? [e.id, e.recurrenceId] : [e.id]))}
          onImport={async (toImport, { calendarId, newCalendarName } = {}) => {
            // Personal events land in the chosen calendar (TODO #189).
            let calId = calendarId ?? 'default'
            if (calId === '__new__') {
              calId = (await cal.createCalendar({ name: newCalendarName,
                color: ['#6C9BF5','#5DBF8A','#E5864A','#D45F7A','#A97FD4','#4BBDCC','#F5C842','#E07B54'][cal.calendars.length % 8] })
                .catch(() => null))?.id ?? 'default'
            }
            const calColor = cal.calendarsById.get(calId)?.color ?? null
            for (const { ev, uid, keptGroups } of toImport) {
              const id = uid || ('e' + Date.now() + '-' + Math.random().toString(36).slice(2, 7))
              const firstGroup = keptGroups.length ? groupsById.get(keptGroups[0]) : null
              // Routed through saveEvent, not db.putEvent, so an event landing in
              // a group actually reaches that group's Autobase.
              saveEvent({
                id, title: ev.title, date: ev.date,
                allDay: ev.allDay ?? true, start: ev.start ?? '', end: ev.end ?? '',
                endDate: ev.endDate ?? '', desc: ev.desc ?? '', location: ev.location ?? '',
                meetingLink: ev.meetingLink ?? '',
                groups: keptGroups, invitees: [],
                color: firstGroup?.color ?? '', colors: [],
                // A repeat rule the file carried (#184); saveEvent expands it.
                recurrence: ev.recurrence ?? 'none', recurrenceId: '', recurrenceEnd: ev.recurrenceEnd ?? '',
                recurrenceNth: ev.recurrenceNth ?? 0, recurrenceWeekday: ev.recurrenceWeekday ?? 0,
                recurrenceInterval: ev.recurrenceInterval ?? 1,
                ...(ev.recurrenceDays && { recurrenceDays: ev.recurrenceDays }),
                ...(ev.skipDates && { skipDates: ev.skipDates }),
                repeatForever: !!ev.repeatForever, rsvpEnabled: false,
                editPermission: keptGroups.length ? 'everyone' : 'creator',
                creatorId: profile?.id ?? 'unknown',
                ...(keptGroups.length === 0 && calId !== 'default' ? { calendarId: calId } : {}),
                ...(keptGroups.length === 0 && calColor ? { color: calColor } : {}),
              }, {})
            }
            setIcsImport(null)
          }}
          onClose={() => setIcsImport(null)} />
      )}
      {webEdit && (
        <WebCalendarModal tokens={tokens} web={web}
          subscription={webEdit.id ? webEdit : null}
          onClose={() => setWebEdit(null)} />
      )}
      {calendarEdit && (
        <CalendarEditModal
          tokens={tokens}
          cal={cal}
          calendar={calendarEdit.id ? calendarEdit : null}
          events={events}
          saveEventQuiet={async ev => {
            await db?.putEvent(ev)
            setEvents(prev => prev.map(e => e.id === ev.id ? ev : e))
          }}
          removeEvent={ev => deleteEvent(ev.id)}
          onClose={() => setCalendarEdit(null)} />
      )}
      {aboutOpen && (
        <AboutModal
          tokens={tokens}
          sync={sync}
          onReplayTour={async () => {
            await updateProfile({ tourPending: true })
            setAboutOpen(false)
          }}
          onClose={() => setAboutOpen(false)}
        />
      )}
      {linkedDevicesOpen && (
        <LinkedDevicesModal
          tokens={tokens}
          db={db}
          profile={profile}
          openedLink={acceptedLink}
          onClose={() => { setLinkedDevicesOpen(false); setAcceptedLink(null) }}
        />
      )}
      {linkAsk}
      <LinkConfirm tokens={tokens} db={db} />
      {groupSettings && (
        <GroupSettingsModal
          tokens={tokens}
          group={groups.find(g => g.id === groupSettings.id) ?? groupSettings}
          profile={profile}
          db={db}
          pendingApproval={pendingApprovalGroups.has(groupSettings.id)}
          onUpdate={updateGroup}
          onLeave={leaveGroup}
          onDelete={deleteGroupAction}
          onClose={() => setGroupSettings(null)}
        />
      )}
      {newGroupOpen && (
        <NewGroupModal
          tokens={tokens}
          profile={profile}
          sync={sync}
          db={db}
          addGroup={addGroup}
          onClose={() => setNewGroupOpen(false)}
        />
      )}
      {joinGroupOpen && (
        <JoinGroupModal
          key={joinUrl}
          initialUrl={joinUrl}
          tokens={tokens}
          profile={profile}
          db={db}
          sync={sync}
          onJoined={(g) => setGroups(prev => prev.some(x => x.id === g.id) ? prev : [...prev, g])}
          onClose={() => setJoinGroupOpen(false)}
        />
      )}
      {/* One-time Recovery phrase screen (decided 2026-10-22): after setup and
          once after updating; never on top of the tour. */}
      {!profile.tourPending && !profile.recoveryPhraseIntroSeen && phraseIntroReady && (
        <RecoveryPhraseModal tokens={tokens} intro onClose={() => updateProfile({ recoveryPhraseIntroSeen: true })} />
      )}
      {showNewNotes && newNotes && <WhatsNew tokens={tokens} version={APP_VERSION} sections={newNotes} onClose={() => setNewNotes(null)} />}
      {profile.tourPending && (
        <Tour
          tokens={tokens}
          steps={DESKTOP_TOUR_STEPS}
          onDone={() => updateProfile({ tourPending: false })}
          onSkip={() => updateProfile({ tourPending: false })}
        />
      )}
    </div>
  )
}

// Steps render in order against `[data-tour="<anchor>"]` in the live DOM.
// Anchors that aren't present (e.g. the user has no groups yet) gracefully
// fall through to a centered tooltip — see Tour.jsx.
const DESKTOP_TOUR_STEPS = [
  { anchor: 'sidebar-mini-month', placement: 'right',
    title: 'Pick a date',
    body: 'The mini month at the top of the sidebar jumps the main view to any day. Click a date to fly there.' },
  { anchor: 'sidebar-groups', placement: 'right',
    title: 'Your groups',
    body: 'Groups live in the sidebar. Toggle a group\'s checkbox to hide its events; right-click for settings.' },
  { anchor: 'sidebar-add-group', placement: 'right',
    title: 'Share a calendar',
    body: 'Use + to start a new group, or ↘ to join one with an invite link or QR. Group settings show a QR + paste link to share.' },
  { anchor: 'toolbar-views', placement: 'bottom',
    title: 'Switch the view',
    body: 'Day, Week, Month or Agenda - pick whichever fits what you\'re planning. Keyboard shortcuts: 1, 2, 3, 4. In Day and Week, Ctrl + scroll or pinch the trackpad to make the hours taller or shorter.' },
  { anchor: 'toolbar-create', placement: 'bottom',
    title: 'Create an event',
    body: 'Click + to add an event, or drag across empty time in Day/Week to create one in place.' },
  { anchor: 'sidebar-profile', placement: 'top',
    title: 'Your profile',
    body: 'Click your avatar to edit your name and photo. Profile + groups stay in sync across paired devices.' },
  { anchor: 'sidebar-settings', placement: 'top',
    title: 'Settings & linked devices',
    body: 'The gear opens settings (Ctrl+,). Pair a phone or another computer under the same identity from "Manage linked devices".' },
]

function todayLocal () {
  const t = new Date()
  return t.getFullYear() + '-' +
    String(t.getMonth() + 1).padStart(2, '0') + '-' +
    String(t.getDate()).padStart(2, '0')
}

function bumpHalfHour (hhmm) {
  if (!hhmm) return ''
  const [h, m] = hhmm.split(':').map(Number)
  const total = h * 60 + m + 30
  const nh = Math.floor(total / 60) % 24
  const nm = total % 60
  return String(nh).padStart(2, '0') + ':' + String(nm).padStart(2, '0')
}

function toMin (hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
function fromMin (mins) {
  const m = ((mins % 1440) + 1440) % 1440
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
}
