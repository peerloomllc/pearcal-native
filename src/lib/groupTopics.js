// The swarm topic each open group joined (bugfix/leave-group-leaves-topic).
//
// leaveGroup used to close the base and never leave the topic, so the device
// kept announcing and looking it up until the app restarted. Most callers
// delete the group record before they call leaveGroup, so the topic cannot be
// worked out again at leave time. It is remembered here at join instead.
//
// joined(groupId, topic) records the topic. leave(groupId, opts) forgets it and
// awaits swarm.leave(topic), catching errors. opts.fallback is the topic to
// leave when none was recorded (a group whose base never opened this session).
// opts.keepLookingUp re-joins it as client only, without announcing, the way
// startup does for a group with a member-left notice still to deliver: peers
// that come online later can still be found and told.

function createGroupTopics ({ getSwarm, log = null } = {}) {
  const topics = new Map() // groupId -> topic buffer

  function joined (groupId, topic) {
    if (groupId && topic) topics.set(groupId, topic)
  }

  function forget (groupId) {
    topics.delete(groupId)
  }

  async function leave (groupId, { fallback = null, keepLookingUp = false } = {}) {
    const topic = topics.get(groupId) || fallback
    topics.delete(groupId)
    const swarm = getSwarm && getSwarm()
    if (!topic || !swarm) return false
    try {
      await swarm.leave(topic)
    } catch (e) {
      if (log) log('leave failed: ' + groupId + ' ' + (e?.message || e))
    }
    if (keepLookingUp) {
      try { swarm.join(topic, { server: false, client: true }) } catch {}
    }
    return true
  }

  return { joined, forget, leave, topicOf: (groupId) => topics.get(groupId) || null, size: () => topics.size }
}

module.exports = { createGroupTopics }
