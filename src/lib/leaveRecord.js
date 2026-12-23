// Leaving a calendar leaves it on every linked device (TODO #229,
// proposals/2026-12-22-leave-on-all-devices.md). The leave is a row in the
// personal base; the newest of joining and leaving wins on every device.

'use strict'

const LEFT_PREFIX = 'personalLeft:'

// Did this person leave the calendar they joined at `joinedAt`?
function hasLeft (leave, joinedAt) {
  return !!leave && (joinedAt ?? 0) <= (leave.leftAt ?? 0)
}

// Both take the other time into account: device clocks differ.
function leaveTime (joinedAt, now) {
  return Math.max(now, joinedAt ?? 0)
}
function joinTime (leave, joinedAt) {
  return Math.max(joinedAt, (leave?.leftAt ?? -1) + 1)
}

module.exports = { LEFT_PREFIX, hasLeft, leaveTime, joinTime }
