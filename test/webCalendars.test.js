// TODO #189 phase 2: web calendar subscriptions (src/lib/webCalendars.js and
// the feed parser in src/ui-shared/hooks/useWebCalendars.js).
const test = require('node:test')
const assert = require('node:assert/strict')
const w = require('../src/lib/webCalendars.js')
const { visibilityKeys, isEventVisible } = require('../src/lib/calendars.js')

const ICS = [
  'BEGIN:VCALENDAR', 'X-WR-CALNAME:Jours fériés', 'BEGIN:VEVENT', 'UID:bastille@example',
  'DTSTART;VALUE=DATE:20260714', 'DTEND;VALUE=DATE:20260715', 'SUMMARY:Fête nationale',
  'RRULE:FREQ=YEARLY', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:noel@example',
  'DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261226', 'SUMMARY:Noël', 'END:VEVENT', 'END:VCALENDAR',
].join('\r\n')

test('normalizeFeedUrl turns webcal into https and rejects junk', () => {
  assert.equal(w.normalizeFeedUrl('webcal://example.com/a.ics'), 'https://example.com/a.ics')
  assert.equal(w.normalizeFeedUrl('  example.com/a.ics '), 'https://example.com/a.ics')
  assert.equal(w.normalizeFeedUrl('http://example.com/a.ics'), 'http://example.com/a.ics')
  assert.throws(() => w.normalizeFeedUrl(''))
  assert.throws(() => w.normalizeFeedUrl('ftp://example.com/a.ics'))
  assert.throws(() => w.normalizeFeedUrl('file:///etc/passwd'))
})

test('makeSubscriptionRecord validates, clamps and moves updatedAt forward', () => {
  const a = w.makeSubscriptionRecord({ id: 's1', url: 'webcal://x.org/c.ics', name: ' FR ', refreshHours: 0 }, null, 1000)
  assert.deepEqual(a, { id: 's1', url: 'https://x.org/c.ics', name: 'FR', color: null, refreshHours: 1, createdAt: 1000, updatedAt: 1000, checkForwards: true })
  const b = w.makeSubscriptionRecord({ id: 's1', name: 'France' }, a, 10)
  assert.equal(b.updatedAt, 1001)
  assert.equal(b.url, 'https://x.org/c.ics')
  const d = w.makeSubscriptionRecord({ id: 's1', deleted: true }, b, 2000)
  assert.equal(d.deleted, true)
  assert.throws(() => w.makeSubscriptionRecord({ id: 'a:b', url: 'x.org' }))
  assert.equal(w.makeSubscriptionRecord({ id: 's2', url: 'x.org', refreshHours: 9999 }).refreshHours, 168)
})

test('listSubscriptions keeps the newest version and drops deleted', () => {
  const list = w.listSubscriptions([
    { id: 'b', createdAt: 2, updatedAt: 2 }, { id: 'a', createdAt: 1, updatedAt: 1 },
    { id: 'a', createdAt: 1, updatedAt: 5, name: 'new' }, { id: 'c', createdAt: 3, updatedAt: 3, deleted: true },
  ])
  assert.deepEqual(list.map(x => [x.id, x.name]), [['a', 'new'], ['b', undefined]])
})

test('isFeedDue: never fetched, url changed, interval passed, failures back off', () => {
  const sub = { id: 's', url: 'https://x/a', refreshHours: 12 }
  const H = 3600 * 1000
  assert.equal(w.isFeedDue(sub, null, 0), true)
  assert.equal(w.isFeedDue(sub, { url: 'https://x/a', fetchedAt: 0 }, 11 * H), false)
  assert.equal(w.isFeedDue(sub, { url: 'https://x/a', fetchedAt: 0 }, 12 * H), true)
  assert.equal(w.isFeedDue(sub, { url: 'https://x/old', fetchedAt: 0 }, 1), true)
  assert.equal(w.isFeedDue(sub, { url: 'https://x/a', error: 'x', attemptedAt: 0 }, 2 * H), false)
  assert.equal(w.isFeedDue(sub, { url: 'https://x/a', error: 'x', attemptedAt: 0 }, 3 * H), true)
})

const fakeFetch = (status, body, headers = {}) => async () => ({
  ok: status >= 200 && status < 300, status,
  headers: { get: k => headers[k.toLowerCase()] ?? null },
  text: async () => body,
})

test('fetchCalendarText returns a calendar and explains failures', async () => {
  assert.equal(await w.fetchCalendarText('webcal://x.org/c.ics', { fetchImpl: fakeFetch(200, ICS) }), ICS)
  await assert.rejects(w.fetchCalendarText('x.org', { fetchImpl: fakeFetch(404, '') }), /error 404/)
  await assert.rejects(w.fetchCalendarText('x.org', { fetchImpl: fakeFetch(200, '<html>') }), /did not return a calendar/)
  await assert.rejects(w.fetchCalendarText('x.org', { fetchImpl: fakeFetch(200, ICS, { 'content-length': '99999999' }) }), /too large/)
  await assert.rejects(w.fetchCalendarText('x.org', { fetchImpl: async () => { throw new Error('ENOTFOUND') } }), /Could not reach/)
})

// A web made of { address: calendar text, or [status, where to] }. Remembers what was asked.
function fakeWeb (pages) {
  const asked = []
  const fetchImpl = async (url, { redirect }) => {
    for (;;) {
      asked.push(url)
      const page = pages[url]
      if (page === undefined) throw new Error('ENOTFOUND')
      if (typeof page === 'string') return fakeFetch(200, page)()
      if (redirect === 'manual') return fakeFetch(page[0], '', { location: page[1] })()
      url = new URL(page[1], url).toString()
    }
  }
  return { asked, fetchImpl }
}
const DNS = { 'site.example': ['93.184.216.34'], 'other.example': ['2606:2800:220:1::1'], 'my-nas.example': ['192.168.1.20'], 'sneaky.example': ['127.0.0.1'] }
const resolve = async h => { if (!DNS[h]) throw new Error('ENOTFOUND'); return DNS[h] }

test('http on the internet is tried as https first, home addresses are used as entered', async () => {
  const both = fakeWeb({ 'https://site.example/a.ics': ICS, 'http://site.example/a.ics': 'x' })
  assert.equal(await w.fetchCalendarText('http://site.example/a.ics', { ...both, resolve }), ICS)
  assert.deepEqual(both.asked, ['https://site.example/a.ics'])
  const plain = fakeWeb({ 'https://site.example/a.ics': '<html>', 'http://site.example/a.ics': ICS })
  assert.equal(await w.fetchCalendarText('http://site.example/a.ics', { ...plain, resolve }), ICS)
  for (const at of ['http://192.168.1.20:5000/a.ics', 'http://nas.local/a.ics', 'http://localhost:8080/a.ics', 'http://my-nas.example/a.ics']) {
    const home = fakeWeb({ [at]: ICS })
    assert.equal(await w.fetchCalendarText(at, { ...home, resolve, checkForwards: true }), ICS)
    assert.deepEqual(home.asked, [at])
  }
})

test('a new calendar is not followed from the internet into the home network', async () => {
  const go = (to, checkForwards) => {
    const web = fakeWeb({ 'https://site.example/a.ics': [302, to], [new URL(to, 'https://site.example/').toString()]: ICS })
    return w.fetchCalendarText('https://site.example/a.ics', { ...web, resolve, checkForwards })
  }
  for (const to of ['http://127.0.0.1/a.ics', 'http://192.168.1.20:5000/a.ics', 'http://nas.local/a.ics', 'http://nas/a.ics', 'http://[::1]/a.ics', 'http://[::ffff:10.0.0.1]/a.ics', 'https://my-nas.example/a.ics', 'https://sneaky.example/a.ics']) {
    await assert.rejects(go(to, true), /forwards to .* home network/, to)
    assert.equal(await go(to, false), ICS, to + ' keeps working for a calendar from before')
  }
  assert.equal(await go('/b.ics', true), ICS)
  assert.equal(await go('https://other.example/b.ics', true), ICS)
})

test('a home server may forward, also to its own https address', async () => {
  const web = fakeWeb({ 'http://my-nas.example/a.ics': [301, 'https://my-nas.example/a.ics'], 'https://my-nas.example/a.ics': [302, 'http://192.168.1.20/b.ics'], 'http://192.168.1.20/b.ics': ICS })
  assert.equal(await w.fetchCalendarText('http://my-nas.example/a.ics', { ...web, resolve, checkForwards: true }), ICS)
})

test('forwards in a circle and a stuck download end', async () => {
  const web = fakeWeb({ 'https://site.example/a.ics': [302, '/a.ics'] })
  await assert.rejects(w.fetchCalendarText('https://site.example/a.ics', { ...web, resolve, checkForwards: true }), /too often/)
  const stuck = async (_u, { signal }) => ({ ok: true, status: 200, headers: { get: () => null }, text: () => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))) })
  await assert.rejects(w.fetchCalendarText('https://site.example/a.ics', { fetchImpl: stuck, downloadMs: 20 }), /too long/)
})

test('isHomeIp knows home, this computer and Tailscale', () => {
  for (const ip of ['10.1.2.3', '172.16.0.1', '172.31.255.1', '192.168.0.1', '169.254.1.1', '100.64.0.1', '100.127.0.1', '127.0.0.1', '0.0.0.0', '::1', '::', 'fd12:3456::1', 'fe80::1', '::ffff:192.168.1.1', '::ffff:c0a8:101']) assert.equal(w.isHomeIp(ip), true, ip)
  for (const ip of ['8.8.8.8', '172.15.0.1', '172.32.0.1', '192.169.0.1', '100.63.0.1', '100.128.0.1', '2606:4700::1111', '::ffff:8.8.8.8']) assert.equal(w.isHomeIp(ip), false, ip)
})

test('only calendars added or readdressed from now on carry the mark', () => {
  const old = { id: 's1', url: 'https://x.org/c.ics', name: 'FR', createdAt: 1, updatedAt: 1 }
  assert.equal('checkForwards' in w.makeSubscriptionRecord({ ...old, name: 'France' }, old), false)
  assert.equal(w.makeSubscriptionRecord({ ...old, url: 'https://y.org/c.ics' }, old).checkForwards, true)
  const fresh = w.makeSubscriptionRecord({ id: 's2', url: 'x.org' }, null)
  assert.equal(w.makeSubscriptionRecord({ ...fresh, name: 'New' }, fresh).checkForwards, true)
  assert.equal('checkForwards' in w.makeSubscriptionRecord({ id: 's2', deleted: true }, fresh), false)
})

test('a download that only differs in DTSTAMP is the same calendar', () => {
  const at = t => ICS.replaceAll('BEGIN:VEVENT', 'BEGIN:VEVENT\r\nDTSTAMP:' + t)
  assert.equal(w.sameFeedText(at('20261230T151854Z'), at('20261230T151857Z')), true)
  assert.equal(w.sameFeedText(ICS, ICS.replace('Noël', 'Noel')), false)
})

test('withLastCheck: the last check counts for time and error, the text stays', () => {
  const feed = { url: 'u', text: ICS, fetchedAt: 1, attemptedAt: 1 }
  assert.equal(w.withLastCheck(undefined, { fetchedAt: 2 }), null)
  assert.equal(w.withLastCheck(feed, undefined), feed)
  assert.deepEqual(w.withLastCheck(feed, { url: 'u', fetchedAt: 1, attemptedAt: 5, error: 'x' }), { url: 'u', text: ICS, fetchedAt: 1, attemptedAt: 5, error: 'x' })
  assert.deepEqual(w.withLastCheck({ ...feed, error: 'old' }, { url: 'u', fetchedAt: 9, attemptedAt: 9 }), { url: 'u', text: ICS, fetchedAt: 9, attemptedAt: 9 })
})

test('web calendar events have their own show/hide key', () => {
  const ev = { id: 'web-s1-x', groups: [], subscriptionId: 's1' }
  assert.deepEqual(visibilityKeys(ev), ['sub:s1'])
  assert.equal(isEventVisible(ev, new Set(['sub:s1'])), false)
  assert.equal(isEventVisible(ev, new Set(['personal:default'])), true)
})

test('feedEvents builds read-only events and expands yearly rules', async () => {
  const { feedEvents } = await import('../src/ui-shared/hooks/useWebCalendars.js')
  const evs = feedEvents({ id: 's1', color: '#4BBDCC' }, ICS, new Date(2026, 0, 1))
  const bastille = evs.filter(e => e.title === 'Fête nationale')
  assert.ok(bastille.length >= 2, 'yearly rule expands to more than one year')
  assert.ok(evs.some(e => e.title === 'Noël' && e.date === '2026-12-25'))
  for (const e of evs) {
    assert.equal(e.subscriptionId, 's1')
    assert.equal(e.readOnly, true)
    assert.deepEqual(e.groups, [])
    assert.equal(e.color, '#4BBDCC')
    assert.equal(e.editPermission, 'creator')
  }
  assert.equal(new Set(evs.map(e => e.id)).size, evs.length, 'ids are unique')
  assert.deepEqual(feedEvents({ id: 's1' }, '', new Date()), [])
})
