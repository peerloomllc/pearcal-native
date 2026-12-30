'use strict'

// "I left this calendar", signed by the person who leaves (TODO #296). The
// signature is for one connection only, so nobody can pass it on. Older
// versions ignore the extra fields.

const b4a = require('b4a')
const { signMessage, verifySignature } = require('./sign.js')

const text = (groupId, memberId, connection) =>
  ({ memberLeft: memberId, groupId, connection: b4a.toString(connection, 'hex') })

function signedLeave ({ groupId, memberId, connection, identityKeyPair, old }) {
  return {
    memberLeft: memberId,
    groupId,
    identityPublicKey: b4a.toString(identityKeyPair.publicKey, 'hex'),
    sig: signMessage(text(groupId, memberId, connection), b4a.toString(identityKeyPair.secretKey, 'hex')),
    ...(old && { old }),
  }
}

// The identity that signed it on this connection, or null.
function leaveSigner (msg, connection) {
  const { memberLeft, groupId, identityPublicKey, sig } = msg
  return verifySignature(text(groupId, memberLeft, connection), sig, identityPublicKey) ? identityPublicKey : null
}

module.exports = { signedLeave, leaveSigner }
