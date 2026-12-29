const test = require('node:test')
const assert = require('node:assert/strict')

const lib = import('../src/ui-shared/lib/linkQuestion.js')

test('device links are recognised, invites and other links are not', async () => {
  const { isPairLink } = await lib
  for (const url of ['pearcal://pair?topic=ab', ' pearcal://pair?topic=ab', 'PEARCAL://pair?topic=ab', 'pear://pearcal/pair?topic=ab', 'pearcal://pair', 'pearcal://pair/?topic=ab']) {
    assert.equal(isPairLink(url), true, url)
  }
  for (const url of ['pearcal://join?group=ab', 'https://peerloomllc.com/join?group=ab', 'pearcal://day/2027-01-05', 'pearcal://pairing', 'pear://pearcal/join?x=pearcal://pair', '', null]) {
    assert.equal(isPairLink(url), false, String(url))
  }
})

test('events open web pages only', async () => {
  const { webLink } = await lib
  assert.equal(webLink(' https://meet.example.com/a '), 'https://meet.example.com/a')
  assert.equal(webLink('HTTP://example.com'), 'HTTP://example.com')
  for (const url of ['pearcal://pair?topic=ab', 'intent://x#Intent;end', 'file:///etc/hosts', 'javascript:alert(1)', 'tel:123', 'zoom.us/j/1', '', undefined]) {
    assert.equal(webLink(url), null, String(url))
  }
})

test('the question names the device and starts on Cancel', async () => {
  const { linkQuestion } = await lib
  const q = linkQuestion('computer')
  assert.equal(q.title, 'Link this computer to another device?')
  assert.equal(q.focusCancel, true)
})
