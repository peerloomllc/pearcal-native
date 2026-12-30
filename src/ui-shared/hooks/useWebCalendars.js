import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { icsCalendarName } from '../lib/ics.js'
import { feedEvents, readFeed, DEFAULT_FEED_COLOR } from '../lib/feedEvents.js'
import webCalLib from '../../lib/webCalendars.js'

const { isFeedDue, normalizeFeedUrl } = webCalLib
export { feedEvents }

// Web calendar subscriptions (TODO #189 phase 2). Shared by the mobile and
// desktop UIs.
//
// The subscription list syncs between linked devices. Each device downloads
// the feeds itself, through the native shell (db.fetchCalendarUrl), and keeps
// the text locally. `events` are built from that text in memory: read-only,
// never saved, never shared with a group.
const CHECK_EVERY_MS = 15 * 60 * 1000
const COLORS = [DEFAULT_FEED_COLOR, '#A97FD4', '#F5C842', '#E07B54', '#6C9BF5', '#5DBF8A', '#E5864A', '#D45F7A']

// Ipc errors from Electron arrive wrapped; show only the reason.
function cleanError (e) {
  return String(e?.message ?? e ?? 'Download failed')
    .replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export function useWebCalendars (db, notifs, defaultReminders) {
  const [subs, setSubs] = useState([])
  const [feeds, setFeeds] = useState({}) // id -> { url, text, fetchedAt, attemptedAt, error }
  const [busy, setBusy] = useState({})   // id -> true while downloading
  const feedsRef = useRef(feeds)
  feedsRef.current = feeds
  const subsRef = useRef(subs)
  subsRef.current = subs
  const supported = !!db?.listSubscriptions

  const reload = useCallback(async () => {
    if (!supported) return
    try {
      const [s, f] = await Promise.all([db.listSubscriptions(), db.getSubscriptionFeeds()])
      setSubs(s ?? [])
      setFeeds(f ?? {})
    } catch { /* non-fatal */ }
  }, [db, supported])

  useEffect(() => { reload() }, [reload])

  useEffect(() => {
    const on = () => { reload() }
    window.addEventListener('pear:subscriptionsChanged', on)
    return () => window.removeEventListener('pear:subscriptionsChanged', on)
  }, [reload])

  // One download per feed at a time; a second caller waits for the first.
  const inflight = useRef(new Map())
  const refresh = useCallback((sub) => {
    if (!supported || !sub?.id) return Promise.resolve(null)
    const running = inflight.current.get(sub.id)
    if (running) return running
    const p = refreshOnce(sub).finally(() => inflight.current.delete(sub.id))
    inflight.current.set(sub.id, p)
    return p
  }, [supported]) // eslint-disable-line react-hooks/exhaustive-deps

  async function refreshOnce (sub) {
    setBusy(b => ({ ...b, [sub.id]: true }))
    let saved = null
    try {
      const text = await db.fetchCalendarUrl(sub.url, { checkForwards: !!sub.checkForwards })
      saved = { url: sub.url, text, fetchedAt: Date.now(), attemptedAt: Date.now() }
      await db.putSubscriptionFeed(sub.id, { url: sub.url, text, attemptedAt: saved.attemptedAt })
    } catch (e) {
      const prev = feedsRef.current[sub.id]
      saved = { url: sub.url, attemptedAt: Date.now(), error: cleanError(e),
        ...(prev?.text && prev.url === sub.url ? { text: prev.text, fetchedAt: prev.fetchedAt } : {}) }
      await db.putSubscriptionFeed(sub.id, { url: sub.url, error: saved.error, attemptedAt: saved.attemptedAt }).catch(() => {})
    } finally {
      setBusy(b => { const n = { ...b }; delete n[sub.id]; return n })
    }
    setFeeds(f => ({ ...f, [sub.id]: saved }))
    return saved
  }

  // Download whatever is due, now and every 15 minutes while the app is open.
  const refreshDue = useCallback(async () => {
    for (const s of subsRef.current) {
      if (isFeedDue(s, feedsRef.current[s.id])) await refresh(s)
    }
  }, [refresh])

  useEffect(() => {
    if (!supported || subs.length === 0) return
    refreshDue()
    const t = setInterval(refreshDue, CHECK_EVERY_MS)
    return () => clearInterval(t)
  }, [supported, subs, refreshDue])

  // `cut`: id -> true for a calendar too large to show completely.
  const { events, cut } = useMemo(() => {
    const today = new Date()
    const events = []
    const cut = {}
    for (const s of subs) {
      const feed = readFeed(s, feeds[s.id]?.text, today)
      for (const ev of feed.events) events.push(ev)
      if (feed.left) cut[s.id] = true
    }
    return { events, cut }
  }, [subs, feeds])

  // Schedule the alerts again when anything they are built from changes, and
  // once more when the last calendar with reminders is switched off.
  const hadReminders = useRef(false)
  useEffect(() => {
    const has = subs.some(s => s.reminders)
    if (has || hadReminders.current) notifs?.reconcile?.()
    hadReminders.current = has
  }, [subs, feeds, defaultReminders, notifs])

  // Adds the subscription, downloads it once, and names it from the file when
  // no name was given. Returns { sub, error }.
  const addSubscription = useCallback(async ({ url, name, color, reminders }) => {
    const clean = normalizeFeedUrl(url)
    let sub = await db.putSubscription({
      url: clean, name: (name ?? '').trim(),
      color: color || COLORS[subsRef.current.length % COLORS.length],
      reminders,
    })
    setSubs(prev => [...prev, sub])
    const feed = await refresh(sub)
    if (!sub.name) {
      const fromFile = feed?.text ? icsCalendarName(feed.text) : null
      const host = (() => { try { return new URL(clean).hostname } catch { return 'Web calendar' } })()
      sub = await db.putSubscription({ ...sub, name: fromFile || host })
    }
    await reload()
    return { sub, error: feed?.error ?? null }
  }, [db, refresh, reload])

  const updateSubscription = useCallback(async (id, patch) => {
    const cur = subsRef.current.find(s => s.id === id)
    if (!cur) return null
    const next = await db.putSubscription({ ...cur, ...patch })
    await reload()
    if (patch.url && next.url !== cur.url) await refresh(next)
    return next
  }, [db, reload, refresh])

  const removeSubscription = useCallback(async id => {
    await db.deleteSubscription(id)
    await reload()
  }, [db, reload])

  return {
    supported,
    subscriptions: subs,
    feeds,
    busy,
    events,
    cut,
    refresh,
    addSubscription,
    updateSubscription,
    removeSubscription,
  }
}
