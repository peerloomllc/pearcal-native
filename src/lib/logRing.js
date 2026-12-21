// Keep the phone worklet's output in app storage (TODO #152).
//
// The worklet's console output only reaches logcat / the iOS console, whose
// buffers roll over within hours, so a field report always arrives after the
// evidence is gone. This copies console.log / warn / error into
// <dataDir>/logs/worklet.log with a time on each line. At `maxBytes` the file
// becomes worklet.log.1 and a new one starts. `fs` is passed in so the same
// code runs on bare-fs in the app and node's fs in tests.
//
// The desktop app has its own file (electron/src/main/log-file.js), which
// already catches the worklet, so bare.js skips this there.

const MAX_BYTES = 2 * 1024 * 1024

function startLogRing (fs, dir, { maxBytes = MAX_BYTES, now = () => new Date(), target = console } = {}) {
  try { fs.mkdirSync(dir, { recursive: true }) } catch (e) {}
  const file = dir + '/worklet.log'
  let size = 0
  try { size = fs.statSync(file).size } catch (e) {}
  let fd = fs.openSync(file, 'a')

  function append (line) {
    try {
      const buf = Buffer.from(now().toISOString() + ' ' + line + '\n')
      if (size > 0 && size + buf.length > maxBytes) {
        fs.closeSync(fd)
        fs.renameSync(file, file + '.1')
        fd = fs.openSync(file, 'a')
        size = 0
      }
      fs.writeSync(fd, buf)
      size += buf.length
    } catch (e) {}
  }

  for (const level of ['log', 'warn', 'error']) {
    const original = target[level].bind(target)
    target[level] = (...args) => {
      append((level === 'log' ? '' : level.toUpperCase() + ' ') + args.map(fmt).join(' '))
      return original(...args)
    }
  }
  return { file, append }
}

function fmt (a) {
  if (typeof a === 'string') return a
  if (a instanceof Error) return a.stack || a.message
  try { return JSON.stringify(a) } catch (e) { return String(a) }
}

// The newest lines of the log (older file first), at most `maxChars`
// characters, cut at a line start. For "Send log" in Settings.
function readLogTail (fs, dir, maxChars = 150000) {
  let text = ''
  for (const f of [dir + '/worklet.log.1', dir + '/worklet.log']) {
    try { text += fs.readFileSync(f).toString() } catch (e) {}
  }
  if (text.length <= maxChars) return text
  const cut = text.slice(text.length - maxChars)
  const nl = cut.indexOf('\n')
  return nl === -1 ? cut : cut.slice(nl + 1)
}

module.exports = { startLogRing, readLogTail }
