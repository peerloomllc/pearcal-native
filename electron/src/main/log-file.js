// Keep the desktop app's output in a file (TODO #208).
//
// The worklet runs in this process, so everything it logs goes through
// process.stdout / process.stderr. After a self-update the relaunched app's
// output goes to /dev/null, which is how #207 (a group member lost for
// everyone) left no evidence. This copies every write into
// <userData>/logs/pearcal.log, with a time on each line. At 5 MB the file
// becomes pearcal.log.1 and a new one starts, so at most 10 MB is kept.

const fs = require('fs')
const path = require('path')

const MAX_BYTES = 5 * 1024 * 1024

function startLogFile (dir, { maxBytes = MAX_BYTES, now = () => new Date(), streams = [process.stdout, process.stderr] } = {}) {
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, 'pearcal.log')
  let size = 0
  try { size = fs.statSync(file).size } catch (e) {}
  let fd = fs.openSync(file, 'a')

  function append (chunk) {
    try {
      const text = Buffer.isBuffer(chunk) ? chunk.toString() : String(chunk)
      const stamped = Buffer.from(text.replace(/^(?=.)/gm, now().toISOString() + ' '))
      if (size > 0 && size + stamped.length > maxBytes) {
        fs.closeSync(fd)
        fs.renameSync(file, file + '.1')
        fd = fs.openSync(file, 'a')
        size = 0
      }
      fs.writeSync(fd, stamped)
      size += stamped.length
    } catch (e) {}
  }

  for (const stream of streams) {
    const original = stream.write.bind(stream)
    stream.write = (chunk, ...rest) => {
      append(chunk)
      try { return original(chunk, ...rest) } catch (e) { return true }
    }
  }
  return { file, append }
}

module.exports = { startLogFile }
