// The relay line in Settings: counts plus the code of the newest failed direct
// dial, so a field report says what happened.
const test = require('node:test')
const assert = require('node:assert/strict')
const { relayUsageLine } = require('../src/lib/relayUsage.js')

test('nothing to say before the relay or a failure', () => {
  assert.equal(relayUsageLine(null), null)
  assert.equal(relayUsageLine({ offers: 0, relayDials: 0, relaying: null, lastDirectFailure: null }), null)
})

test('counts outgoing and incoming relay use', () => {
  assert.equal(relayUsageLine({ relayDials: 3, offers: 1, relaying: { successes: 2 } }), 'Used since the app started: 3 outgoing, 2 incoming.')
  assert.equal(relayUsageLine({ offers: 2 }), 'Used since the app started: 2 outgoing.')
})

test('keeps the failure code in the text', () => {
  const lastDirectFailure = { code: 'CANNOT_HOLEPUNCH', at: 1 }
  assert.equal(relayUsageLine({ relayDials: 1, lastDirectFailure }), 'Used since the app started: 1 outgoing. Last direct try failed (CANNOT_HOLEPUNCH).')
  assert.equal(relayUsageLine({ relayDials: 0, lastDirectFailure }), 'Last direct try failed (CANNOT_HOLEPUNCH).')
})
