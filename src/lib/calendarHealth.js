// Classify a shared calendar's health into one actionable state (#156).
//
// Precedence:
//   1. keyless        - encrypted group missing its local encryptionKey
//   2. broken-local   - local Autobase failed to open on disk
//   3. quorum-stalled - majority of signing devices unreachable or stuck
//   4. stale          - base is open but nothing has arrived for 48h+
//   5. healthy        - normal operation

const { classifyIndexerNotice } = require('./indexerHealth.js')

/**
 * @param {object} args
 * @param {object|null} args.group       enriched or raw group record
 * @param {object|null} [args.indexers]  from indexerInfoFor() (defaults to group.indexers)
 * @param {object|null} [args.syncHealth] from syncHealthFor() (defaults to group.syncHealth)
 * @param {boolean|null} [args.writable] base.writable when base is open
 * @returns {{ state: 'healthy'|'keyless'|'broken-local'|'quorum-stalled'|'stale', reason: string, [k: string]: any }}
 */
function classifyCalendarHealth ({ group, indexers, syncHealth, writable } = {}) {
  if (!group) return { state: 'healthy', reason: 'no-group' }

  if (group.keyless) {
    return { state: 'keyless', reason: group.keyless.certainty || 'keyless' }
  }

  if (group.brokenAt != null) {
    return { state: 'broken-local', reason: group.brokenError || 'corrupted' }
  }

  const idx = indexers !== undefined ? indexers : (group.indexers ?? null)
  const sync = syncHealth !== undefined ? syncHealth : (group.syncHealth ?? null)
  const memberCount = Array.isArray(group.members) ? group.members.length : 0

  if (memberCount > 1) {
    const notice = classifyIndexerNotice(idx)
    if (notice.kind === 'behind' && (idx?.policy === 'quorum unreachable' || sync?.state === 'stale')) {
      return {
        state: 'quorum-stalled',
        reason: 'behind-quorum',
        behindPct: notice.behindPct,
        count: notice.count,
        majority: notice.majority,
      }
    }
    if (writable === false && !group.recovery && sync?.state === 'stale') {
      return { state: 'quorum-stalled', reason: 'not-writable' }
    }
  }

  if (sync?.state === 'stale') {
    return {
      state: 'stale',
      reason: sync.reason || 'stale',
      sinceMs: sync.sinceMs ?? null,
    }
  }

  return { state: 'healthy', reason: 'ok' }
}

module.exports = { classifyCalendarHealth }
