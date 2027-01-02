// TODO #263: a secondary linked device killed inside Autobase apply before
// _flush finishes must not leave its own event, reminder or note marked as
// published while missing from its log.
//
//   node test/harness/linked-kill-mid-save.js

if (process.env.KILL_MID_SAVE_KEYS) {
  const targets = new Set(process.env.KILL_MID_SAVE_KEYS.split(','))
  const fs = require('fs')
  const ApplyState = require('autobase/lib/apply-state.js')
  const origFlush = ApplyState.prototype._flush
  ApplyState.prototype._flush = function (localNodes, migrated) {
    if (localNodes && localNodes.some(n => n.value && n.value.op === 'put' && targets.has(n.value.key))) {
      const hit = localNodes.find(n => n.value && n.value.op === 'put' && targets.has(n.value.key)).value.key
      fs.writeSync(2, '[kill-mid-save] killing before _flush for ' + hit + '\n')
      process.kill(process.pid, 'SIGKILL')
    }
    return origFlush.call(this, localNodes, migrated)
  }
} else {
  const fs = require('fs')
  const path = require('path')
  const Hypercore = require('hypercore')
  const Hyperbee = require('hyperbee')
  const { createEngines } = require('./engines.js')
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

  async function readLocal (dir, keys) {
    const core = new Hypercore(path.join(dir, 'core'), { valueEncoding: 'json' })
    await core.ready()
    const db = new Hyperbee(core, { keyEncoding: 'utf-8', valueEncoding: 'json' })
    await db.ready()
    const out = {}
    for (const k of keys) out[k] = (await db.get(k))?.value ?? null
    await db.close()
    await core.close()
    return out
  }

  async function main () {
    const E = await createEngines({ prefix: 'kill-mid-save' })
    const { peers, launch, stop, check, until, finish, failures } = E
    const ev = id => ({
      id, title: id, date: '2026-12-22', allDay: false, start: '10:00', end: '11:00',
      groups: [], invitees: [], color: '#5DBF8A', creatorId: 'tim', recurrence: 'none', updatedAt: Date.now()
    })
    const noteText = async (name, id) => {
      const v = await peers[name].call('getPrivateNote', id).catch(() => null)
      return typeof v === 'string' ? v : v?.text ?? v?.note ?? null
    }
    const link = async () => {
      for (let i = 0; i < 4; i++) {
        const url = (await peers.first.call('startPairing')).url
        const linked = peers.second.call('consumePairLink', url).then(() => true, () => false)
        if (await Promise.race([linked, sleep(12000)])) return
        await stop('second')
        await launch('second')
      }
      throw new Error('second never linked')
    }

    try {
      await launch('first')
      await peers.first.call('updateProfile', { name: 'Tim', onboardingComplete: true })
      await peers.first.call('enablePersonalSync')
      await launch('second')
      await peers.second.call('updateProfile', { name: 'Tim', onboardingComplete: true })
      await link()
      check('second became writable', !!await until(async () => (await peers.second.call('getPersonalSyncStatus'))?.writable, 30000))

      // Sibling writes still stamp markers immediately on second (#220).
      await peers.first.call('putEvent', ev('sib1'))
      await peers.first.call('putReminders', 'sib1', [{ minutes: 15 }])
      await peers.first.call('putPrivateNote', 'sib1', 'from first')
      check('second received sibling event', !!await until(async () => ((await peers.second.call('listEvents')) ?? []).some(e => e.id === 'sib1'), 20000))
      check('second received sibling reminder', !!await until(async () => JSON.stringify(await peers.second.call('getReminders', 'sib1') ?? null).includes('15'), 10000))
      check('second received sibling note', !!await until(async () => await noteText('second', 'sib1') === 'from first', 10000))
      await stop('second')
      const sibMarks = await readLocal(peers.second.dir, ['consolidated:sib1', 'cons:rem:sib1', 'cons:note:sib1'])
      check('sibling event marked on second', !!sibMarks['consolidated:sib1'], JSON.stringify(sibMarks['consolidated:sib1']))
      check('sibling reminder marked on second', !!sibMarks['cons:rem:sib1'], JSON.stringify(sibMarks['cons:rem:sib1']))
      check('sibling note marked on second', !!sibMarks['cons:note:sib1'], JSON.stringify(sibMarks['cons:note:sib1']))

      // Test each personal row type killed inside apply before _flush finishes.
      const cases = [
        {
          label: 'event',
          killKey: 'events:2026-12-22:k1',
          markerKey: 'consolidated:k1',
          write: () => peers.second.call('putEvent', ev('k1')),
          arrived: async () => ((await peers.first.call('listEvents')) ?? []).some(e => e.id === 'k1'),
        },
        {
          label: 'reminders',
          killKey: 'reminders:k1',
          markerKey: 'cons:rem:k1',
          write: () => peers.second.call('putReminders', 'k1', [{ minutes: 20 }]),
          arrived: async () => JSON.stringify(await peers.first.call('getReminders', 'k1') ?? null).includes('20'),
        },
        {
          label: 'note',
          killKey: 'privateNotes:k1',
          markerKey: 'cons:note:k1',
          write: () => peers.second.call('putPrivateNote', 'k1', 'kept after kill'),
          arrived: async () => await noteText('first', 'k1') === 'kept after kill',
        },
      ]

      for (const c of cases) {
        await launch('second', {
          NODE_OPTIONS: '--require ' + __filename,
          KILL_MID_SAVE_KEYS: c.killKey,
        })
        check(c.label + ': second writable before kill', !!await until(async () => (await peers.second.call('getPersonalSyncStatus'))?.writable, 30000))
        const exited = new Promise(resolve => peers.second.proc.once('exit', (code, signal) => resolve({ code, signal })))
        c.write().catch(() => {})
        const exit = await Promise.race([exited, sleep(15000).then(() => null)])
        const log = fs.readFileSync(peers.second.dir + '.log', 'utf8')
        check(c.label + ': killed before _flush', exit?.signal === 'SIGKILL' && log.includes('killing before _flush for ' + c.killKey), JSON.stringify(exit))

        const snap = await readLocal(peers.second.dir, [c.killKey, c.markerKey])
        check(c.label + ': local row saved', snap[c.killKey] !== null)
        check(c.label + ': local row NOT marked yet', snap[c.markerKey] === null, JSON.stringify(snap[c.markerKey]))
        check(c.label + ': first does not have it yet', !(await c.arrived()))

        await launch('second')
        check(c.label + ': arrives on first after restart', !!await until(c.arrived, 30000))
        await stop('second')
      }
    } finally {
      await finish(failures() ? 1 : 0)
    }
  }

  main().catch(e => { console.error(e); process.exit(1) })
}
