// A link opened while the app runs must not make expo-router navigate: `join`
// remounts the shell and drops the running page and the call it was waiting
// on, and anything else opens the blank +not-found over the app. A cold link
// for an unknown route goes home so the shell mounts and reads the link.
// Plain values only.

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { routeForSystemLink } = require('../src/lib/systemLink')

const HTTPS_JOIN = 'https://peerloomllc.com/join?group=Zw%3D%3D&name=Family&key=' + 'a'.repeat(64)
const LEGACY_JOIN = 'pearcal://join?group=Zw%3D%3D&name=Family'
const PAIR = 'pearcal://pair?topic=aa&secret=bb'
const EVENT = 'pearcal://event/abc123'
const DAY = 'pearcal://day/2026-12-04'
const PEAR_JOIN = 'pear://pearcal/join?group=Zw%3D%3D'

test('a warm link does not navigate', () => {
  for (const url of [HTTPS_JOIN, LEGACY_JOIN, PAIR, EVENT, DAY, PEAR_JOIN, 'https://peerloomllc.com/other']) {
    assert.equal(routeForSystemLink(url, false), null, url)
  }
})

test('a cold link for a known route is left as it is', () => {
  assert.equal(routeForSystemLink(HTTPS_JOIN, true), HTTPS_JOIN)
  assert.equal(routeForSystemLink(LEGACY_JOIN, true), LEGACY_JOIN)
  assert.equal(routeForSystemLink('pearcal://', true), 'pearcal://')
  assert.equal(routeForSystemLink('/join?group=x', true), '/join?group=x')
})

test('a cold link that would open the blank +not-found goes home', () => {
  for (const url of [PAIR, EVENT, DAY, PEAR_JOIN, 'pearcal://pearcal/x', 'https://peerloomllc.com/joinx']) {
    assert.equal(routeForSystemLink(url, true), '/', url)
  }
})

test('expo-router picks the rule up from app/+native-intent.tsx', () => {
  const file = path.join(__dirname, '../app/+native-intent.tsx')
  assert.equal(fs.existsSync(file), true)
  const src = fs.readFileSync(file, 'utf8')
  assert.equal(/export function redirectSystemPath[^\n]*\n[^\n]*routeForSystemLink\(path, initial\)/.test(src), true)
})
