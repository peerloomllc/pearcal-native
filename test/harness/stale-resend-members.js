// #207 - a device re-sending an out-of-date copy of a group removed a member
// for everyone. Proposal: proposals/2026-12-21-group-member-loss.md.
//
// Three REAL peers: the owner here, a member and a newcomer on another host
// (two peers on one host never meet - see member-invite-enc.js). The owner's
// local copy of the group is made stale (the member taken out of it), then the
// newcomer joins. Granting the newcomer used to re-send the owner's whole local
// copy 2 s later, which counts as the full member list, so the member vanished
// on every device. With the fix the re-send carries only the newcomer.
//
//   cd electron && node scripts/prepack.js && cd ..
//   ./scripts/mac-sync.sh
//   REMOTE_MEMBER=Tims-Mac-mini.local node test/harness/stale-resend-members.js

const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')

// The ROOT copy, not electron/vendor/src/bare.js. The two files are
// byte-identical; only dependency resolution differs, and the root install is
// the one that pins `hyperdht ^6.33.0` (electron/ does not list hyperdht at all
// and inherited 6.30.0 through hyperswarm's `^6.21.0`). That skew is real and
// worth fixing on its own, but it is NOT why the peers below fail to meet —
// tried both, same result. Recorded so nobody re-runs that experiment.
const BARE_ENTRY = require.resolve('../../src/bare.js')

// ── peer mode ─────────────────────────────────────────────────────────────
// One bare worklet, speaking JSON lines on stdio. bare.js is a module singleton
// so a peer has to be its own process; that is also what makes these two real
// Hyperswarm peers rather than one process talking to itself.
if (process.env.PEER_ROLE) {
  const { createBareKitShim } = require('../../electron/src/main/barekit-shim.js')
  const shim = createBareKitShim()
  const dataDir = process.env.PEER_DIR
  const mnemonicFile = path.join(dataDir, 'mnemonic.txt')

  shim.onBareOut(chunk => {
    for (const line of chunk.toString().split('\n')) {
      if (!line.trim()) continue
      let m; try { m = JSON.parse(line) } catch (e) { continue }
      if (m.type === 'nativeRequest') {
        const { nativeId, method, args } = m
        let result = null
        try {
          if (method === 'hasMnemonic') result = fs.existsSync(mnemonicFile)
          else if (method === 'getMnemonic') result = fs.existsSync(mnemonicFile) ? fs.readFileSync(mnemonicFile, 'utf8') : null
          else if (method === 'setMnemonic') { fs.writeFileSync(mnemonicFile, args[0]); result = true }
          else if (method === 'getBackupStatus') result = { enabled: false }
        } catch (e) {}
        shim.sendToBare(Buffer.from(JSON.stringify({ type: 'nativeResponse', nativeId, result }) + '\n'))
        continue
      }
      process.stdout.write(JSON.stringify(m) + '\n')
    }
  })

  let inbuf = ''
  process.stdin.on('data', d => {
    inbuf += d.toString()
    const lines = inbuf.split('\n')
    inbuf = lines.pop() ?? ''
    for (const l of lines) if (l.trim()) shim.sendToBare(Buffer.from(l + '\n'))
  })

  require(BARE_ENTRY)
  return
}

// ── driver ────────────────────────────────────────────────────────────────
const { buildInviteLink, parseInviteLink } = require('../../src/invite.js')
const { tmpDir } = require('../helpers/tmpdir')

const tmp = tmpDir('stale-resend-')
const sleep = ms => new Promise(r => setTimeout(r, ms))

// How long to wait for the two peers to find each other. Generous by default:
// on a real LAN with the relay off they have taken over two minutes, and the
// join watchdog's own 90s log line is NOT the deadline. A window that is too
// short reports a timer expiry as a sync failure, which is exactly how an
// earlier A/B of hyperdht 6.30.0 vs 6.33.0 (#165) produced a clean-looking
// result that did not reproduce.
const MEET_S = Number(process.env.MEET_TIMEOUT_S || 300)

// A peer runs here, or on another machine over ssh. The remote option exists
// because two peers on ONE host never find each other (see the header) — the
// member has to be a genuinely separate machine for the replication half of
// this harness to mean anything. The Mac Mini is the convenient one: it already
// has the repo and node_modules, so it needs no build and no device.
//
//   REMOTE_MEMBER=Tims-Mac-mini.local node test/harness/member-invite-enc.js
//
// Sync src/, test/harness/ and electron/src/main/barekit-shim.js there first.
const REMOTE_MEMBER = process.env.REMOTE_MEMBER || null
const REMOTE_REPO = process.env.REMOTE_REPO || '~/peerloomllc/pearcal-native'

function startPeer (label, remoteHost, fixedDir) {
  let dir = fixedDir || path.join(tmp, label)
  let child
  if (remoteHost) {
    // `bash -lc` so the remote login profile puts node on PATH (Homebrew node
    // is not on a non-interactive ssh PATH by default).
    const remoteDir = fixedDir || ('/tmp/pearcal-harness-' + label + '-' + process.pid)
    dir = remoteDir   // the dataDir `init` is told must be the REMOTE path
    const cmd = 'mkdir -p ' + remoteDir + ' && cd ' + REMOTE_REPO +
      ' && PEER_ROLE=' + label + ' PEER_DIR=' + remoteDir +
      ' node test/harness/stale-resend-members.js'
    child = spawn('ssh', ['-o', 'BatchMode=yes', remoteHost, 'bash -lc ' + JSON.stringify(cmd)], {
      stdio: ['pipe', 'pipe', 'pipe'],
    })
  } else {
    fs.mkdirSync(dir, { recursive: true })
    child = spawn(process.execPath, [__filename], {
      env: { ...process.env, PEER_ROLE: label, PEER_DIR: dir },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
  }
  const peer = { label, dir, child, events: [], pending: new Map(), nextId: 1, log: [] }
  child.stderr.on('data', d => peer.log.push(d.toString()))
  let buf = ''
  child.stdout.on('data', d => {
    buf += d.toString()
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.trim()) continue
      let m; try { m = JSON.parse(line) } catch (e) { peer.log.push(line); continue }
      if (m.type === 'response' && peer.pending.has(m.id)) {
        const p = peer.pending.get(m.id); peer.pending.delete(m.id)
        m.error ? p.reject(new Error(m.error)) : p.resolve(m.result)
      } else if (m.type === 'event') peer.events.push(m)
    }
  })
  peer.send = o => child.stdin.write(JSON.stringify(o) + '\n')
  peer.call = (method, args = []) => new Promise((resolve, reject) => {
    const id = peer.nextId++
    peer.pending.set(id, { resolve, reject })
    peer.send({ id, method, args })
    setTimeout(() => { if (peer.pending.delete(id)) reject(new Error('timeout: ' + method)) }, 60000)
  })
  peer.waitEvent = (name, ms = 60000) => new Promise((resolve, reject) => {
    const start = Date.now()
    const iv = setInterval(() => {
      if (peer.events.some(e => e.event === name)) { clearInterval(iv); resolve() }
      else if (Date.now() - start > ms) { clearInterval(iv); reject(new Error(peer.label + ': no ' + name)) }
    }, 100)
  })
  return peer
}

let failures = 0
function check (name, actual, expected) {
  const ok = actual === expected
  if (!ok) failures++
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name.padEnd(58) + 'got ' + actual + (ok ? '' : ', wanted ' + expected))
}

async function boot (peer) {
  peer.events.length = 0
  peer.send({ method: 'init', dataDir: peer.dir, platform: 'desktop' })
  await peer.waitEvent('ready')
  // NO_RELAY=1 turns the blind relay off on both peers. Without it a peer that
  // cannot reach another over the LAN still connects THROUGH the relay, so the
  // run passes and proves nothing about local connectivity - the control this
  // harness needs when it is being used to test hyperdht's same-LAN behaviour
  // (#165). See [[feedback_relay_token_patience_and_controls]].
  if (process.env.NO_RELAY) await peer.call('setUseRelay', [false]).catch(() => {})
}

// What the UI actually does with a pasted link (src/invite.js handleInviteLink):
// build a local record from the parsed params, persist it, join the swarm.
async function joinFromLink (peer, link) {
  const p = parseInviteLink(link)
  if (!p.ok) throw new Error('parse failed: ' + p.error)
  const profile = await peer.call('getProfile')
  const group = {
    id: p.groupId,
    name: p.groupName,
    color: '#6C9BF5',
    emoji: '👥',
    icon: null,
    ownerId: p.inviterKey,
    groupKey: p.groupKey,
    ...(p.encryptionKey ? { encryptionKey: p.encryptionKey } : {}),
    members: [
      { id: profile.id, name: profile.name, avatar: 'B', publicKey: profile.publicKey,
        ...(profile.identityPublicKey ? { identityPublicKey: profile.identityPublicKey } : {}) },
      { id: p.inviterKey, name: 'Inviter', avatar: '?' },
    ],
    joinedAt: Date.now(),
  }
  await peer.call('putGroup', [group])
  await peer.call('joinGroup', [group])
  return group
}


async function members (peer, gid) {
  const g = await peer.call('getGroup', [gid]).catch(() => null)
  return (g?.members ?? []).map(m => m.name).sort().join(',')
}

async function waitFor (fn, s = MEET_S) {
  for (let i = 0; i < s; i++) { if (await fn().catch(() => false)) return true; await sleep(1000) }
  return false
}

async function main () {
  const owner = startPeer('owner')
  const member = startPeer('member', REMOTE_MEMBER)
  const newcomer = startPeer('newcomer', REMOTE_MEMBER)
  console.log('member and newcomer run on: ' + (REMOTE_MEMBER || 'this host (peers will NOT meet)') + '\n')
  try {
    await boot(owner); await boot(member); await boot(newcomer)
    await owner.call('updateProfile', [{ name: 'Owner' }])
    await member.call('updateProfile', [{ name: 'Member' }])
    await newcomer.call('updateProfile', [{ name: 'Newcomer' }])
    const ownerProfile = await owner.call('getProfile')
    const created = await owner.call('createGroup', ['Fam', { name: 'Owner', avatar: 'O' }])
    const gid = created.id
    const link = buildInviteLink(await owner.call('getGroup', [gid]), ownerProfile.id)

    await joinFromLink(member, link)
    console.log('... waiting for owner and member to meet')
    check('owner sees the member', await waitFor(async () => (await members(owner, gid)) === 'Member,Owner'), true)
    check('member sees itself and the owner', await waitFor(async () => (await members(member, gid)) === 'Member,Owner'), true)

    // The newcomer starts joining, then the owner's local copy goes stale, as
    // on a device that is behind. Nothing here writes to the group's log.
    await joinFromLink(newcomer, link)
    const g = await owner.call('getGroup', [gid])
    await owner.call('putGroup', [{ ...g, members: g.members.filter(m => m.name !== 'Member') }])
    console.log('owner local copy now: ' + await members(owner, gid))

    console.log('... waiting for the owner to grant the newcomer and settle')
    check('member sees the newcomer', await waitFor(async () => (await members(member, gid)).includes('Newcomer')), true)
    await sleep(15000)
    check('member still listed on the member device', (await members(member, gid)).includes('Member'), true)
    check('member still listed on the newcomer device', await waitFor(async () => (await members(newcomer, gid)).includes('Member'), 30), true)
    console.log('final lists: owner=' + await members(owner, gid) + ' member=' + await members(member, gid) + ' newcomer=' + await members(newcomer, gid))

    // Self-repair: only reachable when the member was dropped, i.e. the owner
    // runs the old code. Reopening the member's app should bring it back.
    if (!(await members(newcomer, gid)).includes('Member')) {
      console.log('\n... member was dropped; restarting the member device to test self-repair')
      failures -= 2   // the two drops above are expected in this mode
      try { member.send({ method: 'shutdown' }) } catch (e) {}
      await sleep(3000)
      try { member.child.kill() } catch (e) {}
      const revived = startPeer('member', REMOTE_MEMBER, member.dir)
      await boot(revived)
      // init reopens the member's groups by itself, as the app does on launch.
      check('self-repair: member back on the newcomer device', await waitFor(async () => (await members(newcomer, gid)).includes('Member'), 180), true)
      check('self-repair: member back on the owner device', await waitFor(async () => (await members(owner, gid)).includes('Member'), 60), true)
      try { revived.send({ method: 'shutdown' }) } catch (e) {}
      await sleep(2000)
      try { revived.child.kill() } catch (e) {}
    }
  } catch (e) {
    failures++
    console.log('ERROR ' + e.message)
  } finally {
    for (const p of [owner, member, newcomer]) { try { p.send({ method: 'shutdown' }) } catch (e) {} }
    await sleep(2000)
    for (const p of [owner, member, newcomer]) { try { p.child.kill() } catch (e) {} }
    if (REMOTE_MEMBER) {
      try { require('child_process').execSync('ssh -o BatchMode=yes ' + REMOTE_MEMBER + " 'rm -rf /tmp/pearcal-harness-member-* /tmp/pearcal-harness-newcomer-*'") } catch (e) {}
    }
    console.log('\n' + (failures ? failures + ' FAILED' : 'ALL PASS'))
    process.exit(failures ? 1 : 0)
  }
}

main()
