// The swarm topic for a held "member left" notice (bugfix/pending-leave-encrypted-topic).
//
// When someone leaves a calendar, syncMemberLeft keeps a `pendingLeave:` row in
// the local DB so peers that connect later still hear about it. At startup the
// app re-joins that calendar's topic as client only to find those peers. It used
// to build the topic from the raw groupKey, which is only right for a keyless
// group. An encrypted group joins hash('pearcal-enc-topic-v1:' + groupKey)
// instead (groupSwarmTopic in src/bare.js), so after a restart the notice was
// looked for on a topic nobody used and never delivered.
//
// The row now carries the topic itself, hex encoded, so the encryption key never
// has to be copied. Order of preference:
//   1. row.topicHex (rows written by this version)
//   2. the `pendingLeaveKey:<groupId>` row's topicHex (written alongside since
//      before this fix, so most older rows can still be repaired)
//   3. the raw groupKey topic (the old behaviour, correct for keyless groups)

const b4a = require('b4a')

function legacyTopicHex (groupKey) {
  if (typeof groupKey !== 'string' || !groupKey) return null
  return b4a.toString(b4a.from(groupKey.slice(0, 64).padEnd(64, '0'), 'hex'), 'hex')
}

function pendingLeaveTopicHex (row, keyEntry) {
  if (row && typeof row.topicHex === 'string' && row.topicHex) return row.topicHex
  if (keyEntry && typeof keyEntry.topicHex === 'string' && keyEntry.topicHex) return keyEntry.topicHex
  return legacyTopicHex(row && row.groupKey)
}

// Startup pass: reload every pendingLeave: row into `pending` and re-join the
// topic, client only, for groups whose base is not open. Returns the topics
// joined as hex strings.
async function rejoinPendingLeaves ({ db, swarm, hasBase = () => false, pending = null, watch = null }) {
  const joined = []
  for await (const entry of db.createReadStream({ gt: 'pendingLeave:', lt: 'pendingLeave:~' })) {
    const row = entry.value || {}
    const { groupId, memberId } = row
    if (pending) pending.add(JSON.stringify({ groupId, memberId }))
    if (!groupId || hasBase(groupId)) continue
    let keyEntry = null
    if (!row.topicHex) keyEntry = (await db.get('pendingLeaveKey:' + groupId).catch(() => null))?.value || null
    const topicHex = pendingLeaveTopicHex(row, keyEntry)
    if (!topicHex) continue
    try {
      swarm.join(b4a.from(topicHex, 'hex'), { server: false, client: true })
      joined.push(topicHex)
      if (watch && row.groupKey) await watch(groupId, row.groupKey)
    } catch (e) {}
  }
  return joined
}

module.exports = { pendingLeaveTopicHex, legacyTopicHex, rejoinPendingLeaves }
