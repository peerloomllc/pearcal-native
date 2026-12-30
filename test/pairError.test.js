// TODO #254: pairing errors in plain words.
const test = require('node:test')
const assert = require('node:assert/strict')

const lib = import('../src/ui-shared/lib/pairError.js')

test('each pairing error gets its own plain text', async () => {
  const { pairErrorText } = await lib
  const cases = [
    [new Error('consumePairLink: link expired'), /has expired/],
    [new Error('pair_expired'), /has expired/],
    [{ reason: 'expired', handshake: 'ab' }, /has expired/],
    [new Error('consumePairLink: wrong_scheme'), /not a PearCal pairing link/],
    [new Error('consumePairLink: missing_params'), /not a PearCal pairing link/],
    [new Error('consumePairLink: invalid_expires'), /not a PearCal pairing link/],
    [new Error('startPairing: another pair session in progress (role=secondary)'), /already pairing/],
    [new Error('consumePairLink: swarm not ready'), /still starting/],
    [{ reason: 'primary_grant_error', message: 'no mnemonic on primary' }, /did not work/],
    [new Error('this device already has calendars under a different id'), /already has calendars/],
    [{ reason: 'update_needed' }, /needs an update/],
    [new Error('pair_update_other'), /Your other device needs an update/],
    [new Error('pair_update_this'), /This device needs an update/],
    [{ role: 'secondary', reason: 'cancelled' }, /was cancelled/],
    [new Error('pair_unreachable'), /Could not find/],
    [new Error('pair_busy'), /already in use/],
    [{ reason: 'tries' }, /too many times/],
    [{ reason: 'lost' }, /connection was lost/],
    [{ reason: 'closed' }, /Link closed/],
    [new Error('pair_identity'), /did not work/],
    [new Error('The corestore is closed'), /did not work/],
    [undefined, /did not work/],
  ]
  for (const [e, want] of cases) {
    const { title, text } = pairErrorText(e)
    assert.match(title, want)
    assert.ok(text)
  }
})

test('stopping it on this device shows nothing', async () => {
  const { pairErrorText } = await lib
  assert.equal(pairErrorText({ reason: 'stopped' }), null)
  assert.equal(pairErrorText(new Error('pair_stopped')), null)
  assert.equal(pairErrorText(new Error("Error invoking remote method 'bare-call': Error: pair_stopped")), null)
})
