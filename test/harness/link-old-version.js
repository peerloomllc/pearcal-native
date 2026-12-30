// A device on an older release and one on this code do not link: both sides hear
// which one to update, and nothing is shared (TODO #304). Two devices on this code
// link the first time, also when one is slower and refuses our channel (TODO #230).
//
//   PEARCAL_OLD_BARE=<release worktree, npm ci>/src/bare.js node test/harness/link-old-version.js
//
// The slow device is a copy of bare.js that opens its channels 200 ms late.

const fs = require('fs')
const path = require('path')
const { createEngines } = require('./engines.js')
const OLD = path.resolve(process.env.PEARCAL_OLD_BARE)
const NEW = path.resolve(__dirname, '../../src/bare.js')
const slowCopy = bare => path.join(path.dirname(bare), 'bare-slow-' + process.pid + '.js')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function main () {
  const opened = /await stream\.noiseStream\.opened\n[^]*?return\n {6}\}\n/
  for (const bare of [OLD, NEW]) {
    const source = fs.readFileSync(bare, 'utf8')
    if (!opened.test(source)) throw new Error('no place for the delay in ' + bare)
    fs.writeFileSync(slowCopy(bare), source.replace(opened, m => m + '      await new Promise(r => setTimeout(r, 200))\n'))
  }
  const env = {
    new: {}, slow: { PEARCAL_E2E_BARE: slowCopy(NEW) },
    old: { PEARCAL_E2E_BARE: OLD }, 'slow old': { PEARCAL_E2E_BARE: slowCopy(OLD) },
  }
  const { peers, launch, check, finish, failures } = await createEngines({ prefix: 'linkold' })
  try {
    for (const [host, joiner] of [['new', 'new'], ['new', 'slow'], ['slow', 'new'], ['new', 'old'], ['new', 'slow old'], ['old', 'new'], ['slow old', 'new']]) {
      const label = host + ' hosts, ' + joiner + ' joins'
      const [h, j] = [label + ' (host)', label + ' (joiner)']
      await launch(h, env[host])
      await peers[h].call('updateProfile', { name: 'Ben', onboardingComplete: true })
      await peers[h].call('enablePersonalSync')
      await launch(j, env[joiner])
      const before = (await peers[j].call('getProfile')).id
      const { url } = await peers[h].call('startPairing')
      const result = await Promise.race([peers[j].call('consumePairLink', url).then(() => 'linked', e => e.message), sleep(20000).then(() => 'no answer')])
      if (!/old/.test(host + joiner)) { check(label, result === 'linked', result); continue }
      if (/old/.test(host)) check(label + ': update the host', result === 'pair_update_other', result)
      else {
        const failed = await peers[h].ctl('lastData', { event: 'pairingFailed' })
        check(label + ': update the joiner', result === 'Update PearCal on this device first.' && failed?.reason === 'update_needed', result + ' / ' + failed?.reason)
        check(label + ': the code is closed', !(await peers[h].call('getPairingStatus')).active)
      }
      check(label + ': nothing shared', !(await peers[j].call('getPersonalSyncStatus')).enabled && (await peers[j].call('getProfile')).id === before)
    }
  } catch (e) { check('no error', false, e.stack) } finally {
    for (const bare of [OLD, NEW]) fs.rmSync(slowCopy(bare), { force: true })
    await finish(failures() ? 1 : 0)
  }
}
main().catch(e => { console.error(e); process.exit(1) })
