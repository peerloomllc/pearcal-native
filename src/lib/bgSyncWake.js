// An iPhone sync task that wakes the sleeping app (src/iosSleep.js). iOS runs one
// now and then; the native module says so with a "bgSyncTask" event. The
// worklet is woken, syncs, and goes back to sleep, or iOS would end the app.
// A task that comes with a cold start is not handled here: the shell asks
// checkPendingBGSync once it is ready.

const LIMIT_MS = 24000 // the native side gives up at 25 s

function createBgSyncWake ({ isReady, isActive, resume, suspend, sync, limitMs = LIMIT_MS }) {
  let timer = null
  const running = () => timer !== null
  function finish () {
    if (!running()) return
    clearTimeout(timer)
    timer = null
    // Opened meanwhile: the person is using it.
    if (!isActive()) suspend()
  }
  function onTask () {
    if (!isReady() || running()) return
    timer = setTimeout(finish, limitMs)
    if (!isActive()) resume()
    sync()
  }
  return { onTask, finish, running }
}

module.exports = { createBgSyncWake }
