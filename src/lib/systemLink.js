// Where expo-router goes when the system hands the app a link.
//
// The only real screen is app/index.tsx, which owns the WebView and the
// worklet. `join` just redirects home and anything else lands on +not-found,
// which renders nothing.
//
// WARM link (the app is running): no navigation at all. Navigating to `join`
// mounts a second index screen with a fresh WebView, so the page that was
// running is gone along with any worklet call it was waiting on. Landing on
// +not-found puts a blank screen over the app (pearcal://pair on iOS). The
// shell gets the link by its own route instead: the native LinkModule stores
// it and app/index.tsx polls PearCalLink.getPendingLink(). expo-router 6
// skips navigation when this returns a falsy value.
//
// COLD link: nothing is running yet. A link for a known route (`/` or `join`)
// is left as it is. Anything else would open the blank +not-found and the
// shell would never mount, so it goes to `/` and the shell reads the link
// from LinkModule as usual.
'use strict'

const KNOWN_ROUTES = new Set(['', 'join'])

// The first path segment expo-router would route on. For a custom scheme the
// host is that segment (pearcal://pair -> "pair"); for http(s) the host is
// dropped (https://peerloomllc.com/join -> "join").
function firstSegment (path) {
  const s = String(path)
  const m = s.match(/^([a-z][a-z0-9+.-]*):\/\/([^?#]*)/i)
  let rest
  if (!m) rest = s.replace(/^\/+/, '')
  else if (/^https?$/i.test(m[1])) rest = m[2].replace(/^[^/]*\/?/, '')
  else rest = m[2]
  return rest.split(/[/?#]/)[0].toLowerCase()
}

function routeForSystemLink (path, initial) {
  if (!initial) return null
  return KNOWN_ROUTES.has(firstSegment(path)) ? path : '/'
}

module.exports = { routeForSystemLink, firstSegment }
