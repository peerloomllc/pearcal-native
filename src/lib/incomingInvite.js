// An invite link that cannot be read used to open an empty "Join a group"
// sheet. Every link that is not a day or event link reaches openPendingJoin in
// App.jsx, cold or warm, and that opened the sheet without looking at the link.
// The join itself then failed, after the person had typed a nickname.
//
// This decides first. A link parseInviteLink rejects gets a plain message; a
// link it accepts opens the sheet exactly as before.

'use strict'

const { parseInviteLink } = require('./inviteLink.js')

const BAD_LINK_TITLE = 'This link does not work'
const BAD_LINK_MESSAGE = 'Ask the person who sent it for a new invite.'

//   { ok: true }               open the join sheet as before
//   { ok: false, error }       show the bad-link message
function checkIncomingInvite (url) {
  let parsed
  try { parsed = parseInviteLink(url) } catch { return { ok: false, error: 'malformed_url' } }
  if (!parsed || !parsed.ok) return { ok: false, error: parsed?.error ?? 'invalid_url' }
  return { ok: true }
}

module.exports = { checkIncomingInvite, BAD_LINK_TITLE, BAD_LINK_MESSAGE }
