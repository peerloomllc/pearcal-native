// An iPhone sync task that wakes the sleeping app (src/iosSleep.js). iOS runs one
// now and then; the native module says so with a "bgSyncTask" event. The
// worklet is woken, syncs, and goes back to sleep, or iOS would end the app.
// A task that comes with a cold start is not handled here: the shell asks
// checkPendingBGSync once it is ready.

function createBgSyncWake ({ isReady, isActive, resume, suspend, sync, complete }) {
  let busy = false
  function finish (ok) {
    if (!busy) return
    busy = false
    // Opened meanwhile: the person is using it. Sleep before telling iOS the
    // task is done: that asks it for the time to close the connections.
    if (!isActive()) suspend()
    complete(ok)
  }
  function onTask () {
    if (!isReady() || busy) return
    busy = true
    if (!isActive()) resume()
    sync()
  }
  // "bgSyncLimit": nobody answered in time.
  return { onTask, onLimit: () => finish(false), finish, running: () => busy }
}

module.exports = { createBgSyncWake }
