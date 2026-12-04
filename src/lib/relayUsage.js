// The usage line under the relay toggle, shared by the phone and desktop
// Settings. Takes the result of getRelayStatus and returns the text, or null
// when there is nothing to say yet.
//
// The failure code stays in the text on purpose: a user copying this line into
// an email tells us which direct attempt failed. Same as PearList (#272).

'use strict'

function relayUsageLine (s) {
  if (!s) return null
  // relayDials counts every dial this device sent through the relay. Older
  // backends only had offers, so fall back to it.
  const outgoing = Math.max(s.relayDials || 0, s.offers || 0)
  const incoming = (s.relaying && s.relaying.successes) || 0
  const code = s.lastDirectFailure && s.lastDirectFailure.code
  const why = code ? `Last direct try failed (${code}).` : ''
  if (outgoing === 0 && incoming === 0) return why || null
  const used = `Used since the app started: ${outgoing} outgoing${incoming > 0 ? `, ${incoming} incoming` : ''}.`
  return why ? `${used} ${why}` : used
}

module.exports = { relayUsageLine }
