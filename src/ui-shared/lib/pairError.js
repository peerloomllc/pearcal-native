// The pairing errors from bare.js in plain words. Takes an Error or the data
// of a pairingFailed event; returns the title and text of a pop-up, or null when
// the person stopped it on this device.
const BY_REASON = {
  update_needed: { title: 'The other device needs an update', text: 'Update PearCal on the other device first. Then make a new link here. Nothing was shared.' },
  update_other:  { title: 'Your other device needs an update', text: 'Update PearCal on your other device first. Then make a new link there. Nothing was shared.' },
  update_this:   { title: 'This device needs an update', text: 'Update PearCal here first. Then make a new link on your other device. Nothing was shared.' },
  closed:        { title: 'Link closed', text: 'Nothing was shared. Someone else may have seen the link, so it no longer works. Make a new one if you want to link a device.' },
  cancelled:     { title: 'Linking was cancelled', text: 'It was cancelled on your other device, so this link no longer works. Nothing was shared.' },
  busy:          { title: 'This link is already in use', text: 'Another device is linking with it. Make a new one on your other device.' },
  tries:         { title: 'This link was tried too many times', text: 'It no longer works. Make a new one and try again.' },
  unreachable:   { title: 'Could not find your other device', text: 'Keep PearCal open on both devices and check that both are online. Then make a new link and try again.' },
  lost:          { title: 'The connection was lost', text: 'If the devices do not finish by themselves in a minute, make a new link and try again.' },
}

export function pairErrorText (e) {
  // The desktop app puts its own text in front of the message.
  const reason = e?.reason ?? /\bpair_(\w+)$/.exec(e?.message ?? '')?.[1]
  if (reason === 'stopped') return null
  const t = [e?.reason, e?.message].filter(Boolean).join(' ')
  console.warn('[pair] failed:', t)
  if (BY_REASON[reason]) return BY_REASON[reason]
  if (/expired/.test(t)) return { title: 'This pairing link has expired', text: 'Make a new one on your other device.' }
  if (/invalid_|wrong_scheme|missing_params/.test(t)) return { title: 'This is not a PearCal pairing link', text: 'Copy it again from your other device.' }
  if (/in progress/.test(t)) return { title: 'PearCal is already pairing', text: 'Cancel that first.' }
  if (/already has calendars/.test(t)) return { title: 'This device already has calendars', text: 'Make the link on this device instead and open it on the other one, or reset PearCal here first.' }
  if (/not ready/.test(t)) return { title: 'PearCal is still starting', text: 'Try again in a moment.' }
  return { title: 'Pairing did not work', text: 'Make a new link and try again.' }
}
