const { routeForSystemLink } = require('../src/lib/systemLink')

// expo-router calls this for every link the system opens the app with. A warm
// link returns null so the router stays put (see src/lib/systemLink.js).
export function redirectSystemPath ({ path, initial }: { path: string, initial: boolean }) {
  return routeForSystemLink(path, initial)
}
