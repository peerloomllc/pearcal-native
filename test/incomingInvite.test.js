// An invite link that cannot be read opened an empty "Join a group" sheet.
// The decision now lives in src/lib/incomingInvite.js. (bugfix/bad-link-message)
const test = require('node:test')
const assert = require('node:assert/strict')
const { checkIncomingInvite } = require('../src/lib/incomingInvite.js')
const { buildInviteLink } = require('../src/lib/inviteLink.js')

const KEY = 'b0'.repeat(32)
const ME = 'd1'.repeat(16)
const good = buildInviteLink({ id: 'gry5nws', name: 'Hudgins', groupKey: KEY }, ME)
const query = good.split('?')[1]

test('a valid invite still opens the join sheet, in every scheme', () => {
  assert.equal(checkIncomingInvite(good).ok, true)
  assert.equal(checkIncomingInvite('pear://pearcal/join?' + query).ok, true)
  assert.equal(checkIncomingInvite('pearcal://join?' + query).ok, true)
})

test('a pear://pearcal path that is not a known kind gets the message', () => {
  assert.equal(checkIncomingInvite('pear://pearcal/somethingelse?x=1').ok, false)
  assert.equal(checkIncomingInvite('pear://pearcal/').ok, false)
  assert.equal(checkIncomingInvite('pearcal://event/bad').ok, false)
})

test('a join link whose invite does not parse gets the message', () => {
  assert.equal(checkIncomingInvite('pear://pearcal/join').ok, false)
  assert.equal(checkIncomingInvite('pear://pearcal/join#garbage').ok, false)
  assert.equal(checkIncomingInvite('pear://pearcal/join?group=abc&name=x&key=zz&inviter=zz').ok, false)
  assert.equal(checkIncomingInvite(good.replace(/key=[0-9a-f]+/, 'key=nothex')).ok, false)
})

test('junk that is not even a link gets the message and does not throw', () => {
  assert.equal(checkIncomingInvite('').ok, false)
  assert.equal(checkIncomingInvite(null).ok, false)
  assert.equal(checkIncomingInvite('not a url').ok, false)
  // parseInviteLink calls decodeURIComponent on the name, which throws on a
  // stray "%". That must read as a bad link too.
  assert.equal(checkIncomingInvite(good.replace('name=Hudgins', 'name=100%25')).ok, false)
})
