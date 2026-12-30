// Web calendar subscriptions (TODO #189 phase 2, proposal
// proposals/2026-11-04-personal-calendars.md).
//
// A subscription row lives at `subscription:{id}` and syncs to linked devices
// through the personal base (type 'subscription', last-write-wins by
// `updatedAt`, soft delete), so every device follows the same feeds.
//
// The downloaded feed is per device. Each device fetches the URL itself (the RN
// shell on phones, the Electron main process on desktop) and stores the text at
// `subFeed:{id}`, which never syncs. The UI parses it into read-only events.
//
// Plain CommonJS, no dependencies: required by bare.js, the RN shell and the
// Electron main process.

const SUBSCRIPTION_KEY_PREFIX = 'subscription:'
const FEED_KEY_PREFIX = 'subFeed:'
const FEED_CHECKED_PREFIX = 'subFeedChecked:'
const DEFAULT_REFRESH_HOURS = 12
const MIN_REFRESH_HOURS = 1
const MAX_REFRESH_HOURS = 24 * 7
const MAX_FEED_BYTES = 5 * 1024 * 1024
const FETCH_TIMEOUT_MS = 20000
const DOWNLOAD_TIMEOUT_MS = 2 * 60 * 1000
const MAX_FORWARDS = 10
const NAME_MAX = 60

function subscriptionKey (id) { return SUBSCRIPTION_KEY_PREFIX + id }
function feedKey (id) { return FEED_KEY_PREFIX + id }
function feedCheckedKey (id) { return FEED_CHECKED_PREFIX + id }

// The stored download, with the time and result of a later check that brought
// nothing new.
function withLastCheck (feed, checked) {
  if (!feed || !checked) return feed ?? null
  const { error, ...rest } = feed
  return { ...rest, ...checked }
}

// Google and others write the time of the download into DTSTAMP, and PearCal does
// not use it.
function sameFeedText (a, b) {
  const plain = t => t.replace(/^DTSTAMP[:;].*$/gm, '')
  return a === b || plain(a) === plain(b)
}

// webcal:// is how most sites publish a subscribable calendar; it is plain
// HTTPS underneath. Only http(s) is fetched.
function normalizeFeedUrl (input) {
  let s = String(input ?? '').trim()
  if (!s) throw new Error('Enter the calendar\'s web address.')
  s = s.replace(/^webcals?:\/\//i, 'https://')
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s
  let u
  try { u = new URL(s) } catch { throw new Error('That is not a web address.') }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Only http, https and webcal addresses work.')
  if (!u.hostname) throw new Error('That is not a web address.')
  return u.toString()
}

function clampRefresh (h) {
  const n = Number(h)
  if (!Number.isFinite(n)) return DEFAULT_REFRESH_HOURS
  return Math.min(MAX_REFRESH_HOURS, Math.max(MIN_REFRESH_HOURS, Math.round(n)))
}

function cleanName (name) {
  return String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
}

function makeSubscriptionRecord (input, prev, now = Date.now()) {
  const id = String(input?.id ?? '').trim()
  if (!id) throw new Error('subscription id required')
  if (id.includes(':')) throw new Error('subscription id must not contain ":"')
  const rec = {
    id,
    url: input.deleted ? (prev?.url ?? input.url ?? '') : normalizeFeedUrl(input.url ?? prev?.url),
    name: cleanName(input.name ?? prev?.name),
    color: typeof input.color === 'string' ? input.color : (prev?.color ?? null),
    refreshHours: clampRefresh(input.refreshHours ?? prev?.refreshHours),
    createdAt: prev?.createdAt ?? input.createdAt ?? now,
    updatedAt: Math.max(now, (prev?.updatedAt ?? 0) + 1),
  }
  if (input.deleted) rec.deleted = true
  // Alerts for this calendar's events, off unless switched on (proposal
  // proposals/2026-12-24-web-calendar-reminders.md).
  else if (input.reminders ?? prev?.reminders) rec.reminders = true
  // An address entered from this version on is not followed from the internet into
  // the home network. Calendars from before have no mark and work as they did.
  if (!input.deleted && (!prev || prev.checkForwards || rec.url !== prev.url)) rec.checkForwards = true
  return rec
}

function newerSubscription (prev, next) {
  if (!next) return prev ?? null
  if (!prev) return next
  return (next.updatedAt ?? 0) > (prev.updatedAt ?? 0) ? next : prev
}

function listSubscriptions (rows) {
  const byId = new Map()
  for (const r of rows ?? []) {
    if (!r?.id) continue
    byId.set(r.id, newerSubscription(byId.get(r.id), r))
  }
  return [...byId.values()]
    .filter(r => !r.deleted)
    .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id))
}

// Due for a download: never fetched, the URL changed since, or older than its
// refresh interval. A failed attempt waits a quarter of the interval before
// trying again so an unreachable site is not hammered.
function isFeedDue (sub, feed, now = Date.now()) {
  if (!sub) return false
  if (!feed) return true
  if (feed.url && feed.url !== sub.url) return true
  const every = clampRefresh(sub.refreshHours) * 3600 * 1000
  const last = feed.error ? (feed.attemptedAt ?? 0) : (feed.fetchedAt ?? 0)
  return now - last >= (feed.error ? every / 4 : every)
}

// Is this IP address in a home network, or this computer?
function isHomeIp (ip) {
  const s = String(ip).toLowerCase()
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(s) // how URL writes ::ffff:192.168.1.2
  const v4 = hex
    ? hex.slice(1).flatMap(h => [parseInt(h, 16) >> 8, parseInt(h, 16) & 255])
    : /^(::ffff:)?\d+\.\d+\.\d+\.\d+$/.test(s) ? s.replace('::ffff:', '').split('.').map(Number) : null
  if (v4) {
    const [a, b] = v4
    return a === 0 || a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) // 100.64/10: Tailscale
  }
  return s === '::' || s === '::1' || /^f[cd][0-9a-f]{2}:/.test(s) || /^fe[89ab][0-9a-f]:/.test(s)
}

// The same for the host of an address. `resolve` gives the IP addresses of a name
// (desktop only); without it a name counts by its form.
async function isHomeHost (hostname, resolve) {
  const host = String(hostname).toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return isHomeIp(host)
  if (!host.includes('.') || /\.(local|localhost|lan|home|internal|home\.arpa)$/.test(host)) return true
  if (!resolve) return false
  return (await resolve(host).catch(() => [])).some(isHomeIp)
}

// Download one feed. `fetchImpl` is the platform's fetch. Throws with a short,
// readable message on any failure.
//
// http on the internet is tried as https first. With `checkForwards` and `resolve`
// a website cannot send the download on into the home network. An address that is
// in the home network itself always works.
async function fetchCalendarText (url, opts = {}) {
  const target = normalizeFeedUrl(url)
  if (/^http:/i.test(target) && !await isHomeHost(new URL(target).hostname, opts.resolve)) {
    try { return await downloadCalendar(target.replace(/^http:/i, 'https:'), opts) } catch { /* http, as entered */ }
  }
  return downloadCalendar(target, opts)
}

async function downloadCalendar (target, { fetchImpl, resolve, checkForwards = false, timeoutMs = FETCH_TIMEOUT_MS, downloadMs = DOWNLOAD_TIMEOUT_MS, maxBytes = MAX_FEED_BYTES } = {}) {
  const f = fetchImpl ?? (typeof fetch === 'function' ? fetch : null)
  if (!f) throw new Error('No way to download on this device.')
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null
  const check = checkForwards && resolve && !await isHomeHost(new URL(target).hostname, resolve)
  let timer = setTimeout(() => ctrl?.abort(), timeoutMs)
  const failed = () => new Error(ctrl?.signal?.aborted ? 'The website took too long to answer.' : 'Could not reach that website.')
  try {
    let res
    for (let n = 0, at = target; ; n++) {
      try {
        res = await f(at, {
          signal: ctrl?.signal,
          headers: { Accept: 'text/calendar, text/plain;q=0.9, */*;q=0.5' },
          redirect: check ? 'manual' : 'follow',
          credentials: 'omit',
        })
      } catch (e) { throw failed() }
      const to = check && res.status >= 300 && res.status < 400 && res.headers.get('location')
      if (!to) break
      if (n === MAX_FORWARDS) throw new Error('That address forwards too often.')
      let next
      try { next = new URL(to, at) } catch { throw failed() }
      if (await isHomeHost(next.hostname, resolve)) {
        throw new Error('That address forwards to ' + next.host + ', which is in your home network. If this is your calendar, enter that address.')
      }
      at = next.toString()
    }
    if (!res.ok) throw new Error('The website answered with error ' + res.status + '.')
    const len = Number(res.headers?.get?.('content-length') ?? 0)
    if (len > maxBytes) throw new Error('That calendar is too large.')
    clearTimeout(timer)
    timer = setTimeout(() => ctrl?.abort(), downloadMs)
    let text
    try { text = await res.text() } catch (e) { throw failed() }
    if (text.length > maxBytes) throw new Error('That calendar is too large.')
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('That address did not return a calendar file.')
    return text
  } finally {
    clearTimeout(timer)
  }
}

function newSubscriptionId (rand = Math.random) {
  return 'sub' + Date.now().toString(36) + rand().toString(36).slice(2, 8)
}

module.exports = {
  SUBSCRIPTION_KEY_PREFIX,
  FEED_KEY_PREFIX,
  DEFAULT_REFRESH_HOURS,
  MAX_FEED_BYTES,
  subscriptionKey,
  feedKey,
  feedCheckedKey,
  withLastCheck,
  sameFeedText,
  normalizeFeedUrl,
  clampRefresh,
  makeSubscriptionRecord,
  newerSubscription,
  listSubscriptions,
  isFeedDue,
  isHomeIp,
  isHomeHost,
  fetchCalendarText,
  newSubscriptionId,
}
