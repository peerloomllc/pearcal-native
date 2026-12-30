// TODO #290: refreshing a web calendar that did not change does not make the
// storage grow, and the times and errors people see stay right, also after a restart.
//
//   node test/harness/web-calendar-storage.js

const fs = require('fs')
const path = require('path')
const { createEngines } = require('./engines.js')
const size = d => fs.readdirSync(d, { withFileTypes: true }).reduce((n, f) => n + (f.isDirectory() ? size(path.join(d, f.name)) : fs.statSync(path.join(d, f.name)).size), 0)

async function main () {
  const { peers, launch, stop, check, finish } = await createEngines({ prefix: 'feedsize' })
  const call = (...a) => peers.ana.call(...a)
  const one = i => ['BEGIN:VEVENT', 'DTSTAMP:STAMP', 'UID:' + i, 'DTSTART:20270105T100000Z', 'DTEND:20270105T110000Z', 'SUMMARY:' + require('crypto').randomBytes(200).toString('hex'), 'END:VEVENT'].join('\r\n')
  const body = 'BEGIN:VCALENDAR\r\n' + Array.from({ length: 2000 }, (_, i) => one(i)).join('\r\n') + '\r\nEND:VCALENDAR'
  const text = n => body.replaceAll('STAMP:STAMP', 'STAMP:20270101T0000' + String(n).padStart(2, '0') + 'Z')
  try {
    await launch('ana')
    const { id, url } = await call('putSubscription', { url: 'https://site.example/a.ics', name: 'Work' })
    const put = (t, feed) => call('putSubscriptionFeed', id, { url, attemptedAt: t, ...feed })
    const feed = async () => { const f = (await call('getSubscriptionFeeds'))[id]; return f && { fetchedAt: f.fetchedAt, attemptedAt: f.attemptedAt, error: f.error, chars: f.text?.length } }
    await put(1, { text: text(0) })
    await stop('ana'); const before = size(peers.ana.dir); await launch('ana')
    for (let i = 1; i <= 20; i++) await put(100 + i, { text: text(i) })
    await stop('ana'); const after = size(peers.ana.dir); await launch('ana')
    const mb = n => (n / 1e6).toFixed(1) + ' MB'
    check('20 refreshes of an unchanged calendar add almost nothing', after - before < text(0).length, `calendar ${mb(text(0).length)}, storage ${mb(before)} -> ${mb(after)}`)
    let f = await feed(); check('the last refresh is remembered after a restart', f.fetchedAt === 120 && f.attemptedAt === 120 && !f.error && f.chars > 1e6, JSON.stringify(f))
    await put(200, { error: 'offline' })
    f = await feed(); check('a failed refresh keeps the copy and says so', f.fetchedAt === 120 && f.attemptedAt === 200 && f.error === 'offline' && f.chars > 1e6, JSON.stringify(f))
    await put(300, { text: text(1) })
    f = await feed(); check('the next good one clears the error', f.fetchedAt === 300 && !f.error, JSON.stringify(f))
    await put(400, { text: text(1) + '\r\n' })
    f = await feed(); check('a changed calendar is stored', f.fetchedAt === 400 && f.chars === text(1).length + 2, JSON.stringify(f))
    await call('putSubscriptionFeed', id, { url: 'https://site.example/new.ics', attemptedAt: 500, error: 'offline' })
    f = await feed(); check('a new address that fails does not show the old calendar', f.attemptedAt === 500 && f.error === 'offline' && f.chars === undefined, JSON.stringify(f))
    await call('deleteSubscription', id)
    check('nothing is left after deleting it', !(await feed()))
  } finally { await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
