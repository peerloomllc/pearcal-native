// Do calendars reach your other devices through the seeder when the two are
// never open together? (proposals/2026-12-04-new-calendars-via-seeder.md)
//
// Real PearCal engines (engines.js) and peerloom-seeder's own createSeeder, on
// a local DHT, as in keyring-e2e.js. Needs the sibling checkout
// ../peerloom-seeder and runs several processes, so it stays out of npm test.
// Run from the repo root:
//
//   node test/harness/new-calendars-via-seeder.js
//
// Part 1, linked devices. A pairs the seeder; B restores from A's words and
// is paired too. B leaves one calendar, then stops. A makes a calendar with an
// event, waits until the seeder's keyring lists it, and stops. B starts alone
// with the seeder:
//   1. the new calendar is listed on B with its key;
//   2. it shows the event;
//   3. it reads 'waiting', not 'copy';
//   4. the calendar B left is not brought back.
//
// Part 2, joining. Ana (another person, no seeder) makes a calendar; A joins:
//   5. once A can write, Ana's copy has a pseeder row for A's seeder, added by A;
//   6. the seeder holds the calendar;
//   7. with Ana and A off, B opens it from the keyring and shows its event;
//   8. A leaves: the row is turned off and the seeder is asked to drop it;
//   9. Ana removes A from a second calendar: Ana's device turns A's row off.

const path = require('path')
const fs = require('fs')
const b4a = require('b4a')
const { createEngines, BARE_ENTRY } = require('./engines.js')
const keyring = require('../../src/lib/keyring.js')
const plsClient = require('../../src/peerloom-seeder/client.js')

const SEEDER_REPO = path.join(__dirname, '..', '..', '..', 'peerloom-seeder')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

main().catch(e => { console.error('harness error:', e.stack); process.exit(1) })

async function main () {
  if (!fs.existsSync(path.join(SEEDER_REPO, 'src', 'seeder.js'))) {
    console.log('SKIP: no ../peerloom-seeder checkout')
    process.exit(0)
  }
  const { createSeeder } = require(path.join(SEEDER_REPO, 'src', 'seeder.js'))
  const E = await createEngines({ prefix: 'new-cals-via-seeder' })
  const { peers, launch, check, until, finish } = E
  const only = process.env.PART || 'all'

  const seederDir = path.join(E.root, 'seeder')
  fs.mkdirSync(seederDir, { recursive: true })
  const seeder = await createSeeder({ dataDir: seederDir, bootstrap: E.testnet.bootstrap })
  const seederHex = typeof seeder.seederKey === 'string' ? seeder.seederKey : b4a.toString(seeder.seederKey, 'hex')

  const DHT = require(require.resolve('hyperdht', { paths: [path.dirname(BARE_ENTRY)] }))
  const dht = new DHT({ bootstrap: E.testnet.bootstrap })
  const reader = plsClient.createAsker({ dht: () => dht, keyPair: DHT.keyPair() })
  const done = async () => { await dht.destroy().catch(() => {}); await seeder.close().catch(() => {}); return finish(E.failures() ? 1 : 0) }

  // --- setup: A paired, B restored from A's words ----------------------------
  await launch('a')
  const aProfile = await peers.a.call('getProfile')
  const { link } = seeder.openPairing()
  const paired = await peers.a.call('pairPeerloomSeeder', link)
  console.log('      A paired with the seeder:', paired?.seederKey === seederHex)
  const aWords = fs.readFileSync(path.join(peers.a.dir, 'mnemonic.txt'), 'utf8')
  const aKeys = keyring.deriveKeys(aWords)
  const listed = async (pred, ms = 150000) => until(async () => {
    const r = await reader.ask(seederHex, { t: 'keyring-get', locator: b4a.toString(aKeys.locator, 'hex') }, 15000).catch(() => null)
    const k = r?.rec && keyring.open(r.rec, aKeys)
    return k && pred(k) ? k : null
  }, ms, 3000)

  const left = await peers.a.call('createGroup', 'Left on B', {})
  await listed(k => keyring.groups(k).some(e => e.groupId === left.id))

  await launch('b')
  await peers.b.call('restoreFromPhrase', aWords)
  const rs = await until(async () => { const s = await peers.b.call('restoreStatus'); return s && s.state !== 'looking' && s.state !== 'opening' ? s : null }, 150000, 3000)
  console.log('      B restored:', JSON.stringify(rs))
  // B leaves the calendar, as the app's Leave does.
  await peers.b.call('deleteGroup', left.id)
  await peers.b.call('leaveGroup', left.id)
  await listed(k => k.groups[left.id] && !k.groups[left.id].removed ? null : true, 90000)
  // Let B's keyring settle (its write marking the calendar removed), then stop.
  await sleep(8000)
  await E.stop('b')
  console.log('      B stopped')

  let joined = null
  if (only === 'all' || only === '1') {
    // --- part 1 ----------------------------------------------------------------
    const fresh = await peers.a.call('createGroup', 'Made while B was off', {})
    const ev = { id: 'e-fresh-1', date: '2026-12-10', title: 'Fresh marker event', groups: [fresh.id] }
    await peers.a.call('putEvent', ev)
    await peers.a.call('putEvent:sync', fresh.id, ev)
    const k1 = await listed(k => keyring.groups(k).some(e => e.groupId === fresh.id))
    console.log('      seeder keyring lists the new calendar:', !!k1)
    await sleep(20000) // the calendar's data to the seeder
    await E.stop('a')
    console.log('      A stopped; B starts alone with the seeder')

    await launch('b')
    const got = await until(async () => peers.b.call('getGroup', fresh.id), 120000, 3000)
    check('1. the new calendar is listed on B with its key', got?.encryptionKey === fresh.encryptionKey && got?.groupKey === fresh.groupKey,
      got ? got.name : 'not listed')
    const shown = await until(async () => {
      const evs = await peers.b.call('listEvents', {})
      return (Array.isArray(evs) ? evs : []).find(e => e.id === ev.id) || null
    }, 120000, 3000)
    check('2. it shows the event', shown?.title === ev.title, shown ? JSON.stringify(shown.groups) : 'no event')
    const g = (await peers.b.call('listGroups')).find(x => x.id === fresh.id)
    check("3. it reads 'waiting', not 'copy'", g?.recovery === 'waiting', String(g?.recovery))
    await sleep(5000)
    const back = (await peers.b.call('listGroups')).find(x => x.id === left.id)
    check('4. the calendar B left is not brought back', !back, back ? 'reopened' : '')
    await E.stop('b')
    await launch('a')
  }

  if (only === 'all' || only === '2') {
    // --- part 2 ----------------------------------------------------------------
    await launch('ana')
    const anaRows = async (gid) => {
      const list = await peers.ana.call('listPeerloomSeeders')
      return (list.find(s => s.seederKey === seederHex)?.groups || []).find(x => x.groupId === gid) || null
    }
    joined = await peers.ana.call('createGroup', 'Ana invites A', {})
    const jev = { id: 'e-joined-1', date: '2026-12-11', title: 'Joined marker event', groups: [joined.id] }
    await peers.ana.call('putEvent', jev)
    await peers.ana.call('putEvent:sync', joined.id, jev)
    await peers.a.call('putGroup', joined)
    await peers.a.call('joinGroup', joined)

    const row = await until(async () => { const r = await anaRows(joined.id); return r?.on ? r : null }, 180000, 3000)
    check("5. Ana's copy has a row for A's seeder, added by A", row?.on && row.addedBy === aProfile.publicKey,
      JSON.stringify(row || await anaRows(joined.id)))
    const held = await until(async () => seeder.allowedSpaces().includes(joined.groupKey) || null, 120000, 3000)
    check('6. the seeder holds the calendar', !!held)

    await listed(k => keyring.groups(k).some(e => e.groupId === joined.id))
    await sleep(20000)
    await E.stop('ana')
    await E.stop('a')
    await launch('b')
    const bj = await until(async () => {
      const evs = await peers.b.call('listEvents', {})
      return (Array.isArray(evs) ? evs : []).find(e => e.id === jev.id) || null
    }, 150000, 3000)
    const bg = await peers.b.call('getGroup', joined.id)
    check('7. with Ana and A off, B opens it and shows its event', !!bj && bg?.encryptionKey === joined.encryptionKey, bj ? '' : 'group=' + !!bg)
    await E.stop('b')

    await launch('ana')
    await launch('a')
    // A back in before it leaves.
    await until(async () => (await peers.a.call('listGroups')).find(x => x.id === joined.id && !x.recovery) || null, 120000, 3000)
    const ga = await peers.a.call('getGroup', joined.id)
    const updated = { ...ga, members: (ga.members || []).filter(m => m.id !== aProfile.id), updatedAt: Date.now() }
    await peers.a.call('putGroup', updated)
    await peers.a.call('memberLeft:sync', joined.id, aProfile.id)
    await peers.a.call('deleteGroup', joined.id)
    await peers.a.call('leaveGroup', joined.id)
    // Settings leaves out a seeder no calendar uses and this device is not
    // paired with, so a turned-off row can also show as no entry at all.
    const off = await until(async () => { const r = await anaRows(joined.id); return !r || !r.on ? (r || 'gone') : null }, 120000, 3000)
    const dropAsked = await until(async () => (await seeder.drops()).some(d => d.space === joined.groupKey) || null, 60000, 2000)
    check('8. A leaves: the row is turned off and the seeder asked to drop it', !!off && !!dropAsked,
      JSON.stringify({ row: await anaRows(joined.id), drop: !!dropAsked }))

    // Removed by the owner instead.
    const second = await peers.ana.call('createGroup', 'Ana removes A', {})
    await peers.a.call('putGroup', second)
    await peers.a.call('joinGroup', second)
    const row2 = await until(async () => { const r = await anaRows(second.id); return r?.on ? r : null }, 180000, 3000)
    console.log('      A added its seeder to the second calendar:', !!row2)
    // What App.jsx removeMember does on the owner's device.
    const g2 = await peers.ana.call('getGroup', second.id)
    const removed = (g2.members || []).find(m => m.id === aProfile.id) || { id: aProfile.id, name: 'Member', avatar: '?' }
    const g2u = { ...g2, members: (g2.members || []).filter(m => m.id !== aProfile.id), removedMembers: [...(g2.removedMembers || []), removed], updatedAt: Date.now() }
    await peers.ana.call('putGroup', g2u)
    await peers.ana.call('putGroup:sync', g2u)
    await peers.ana.call('memberLeft:sync', second.id, aProfile.id)
    const off2 = await until(async () => { const r = await anaRows(second.id); return !r || !r.on ? (r || 'gone') : null }, 60000, 2000)
    check("9. Ana removes A: Ana's device turns A's row off", !!row2 && !!off2, JSON.stringify(await anaRows(second.id)))
  }

  await done()
}
