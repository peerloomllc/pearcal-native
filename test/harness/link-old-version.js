// TODO #230: linking to a 1.0.65 device must work the first time, also when that
// device is the slower one and refuses our channel.
//
//   PEARCAL_OLD_BARE=<1.0.65 worktree, npm ci>/src/bare.js node test/harness/link-old-version.js
//
// Every host made its store on the old version and then updated: an old device
// cannot link to a store that a new version made (linked-encrypted.js).
//
// The slow device is a copy of the old bare.js that opens its channels 200 ms late.

const fs = require('fs')
const path = require('path')
const { createEngines } = require('./engines.js')
const OLD = path.resolve(process.env.PEARCAL_OLD_BARE)
const SLOW = path.join(path.dirname(OLD), 'bare-slow-' + process.pid + '.js')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function main () {
  const opened = /await stream\.noiseStream\.opened\n[^]*?return\n {6}\}\n/
  const source = fs.readFileSync(OLD, 'utf8')
  if (!opened.test(source)) throw new Error('no place for the delay in ' + OLD)
  fs.writeFileSync(SLOW, source.replace(opened, m => m + '      await new Promise(r => setTimeout(r, 200))\n'))
  const { peers, launch, stop, check, finish } = await createEngines({ prefix: 'linkold' })
  try {
    for (const [host, joiner] of [['new', 'slow'], ['slow', 'new'], ['new', 'old'], ['old', 'new'], ['new', 'new']]) {
      const label = host + ' hosts, ' + joiner + ' joins'
      const env = v => v === 'new' ? {} : { PEARCAL_E2E_BARE: v === 'old' ? OLD : SLOW }
      const [h, j] = [label + ' (host)', label + ' (joiner)']
      await launch(h, env('old'))
      await peers[h].call('updateProfile', { name: 'Ben', onboardingComplete: true })
      await peers[h].call('enablePersonalSync')
      await stop(h); await launch(h, env(host))
      await launch(j, env(joiner))
      const { url } = await peers[h].call('startPairing')
      const result = await Promise.race([peers[j].call('consumePairLink', url).then(() => 'linked', e => e.message), sleep(10000).then(() => 'no answer')])
      check(label, result === 'linked', result)
    }
  } finally { fs.rmSync(SLOW, { force: true }); await finish() }
}
main().catch(e => { console.error(e); process.exit(1) })
