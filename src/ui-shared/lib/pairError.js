// The pairing errors from bare.js in plain words. Takes an Error or the data
// of a pairingFailed event; returns the title and text of a pop-up.
export function pairErrorText (e) {
  const t = [e?.reason, e?.message].filter(Boolean).join(' ')
  console.warn('[pair] failed:', t)
  if (/update_needed/.test(t)) return { title: 'The other device needs an update', text: 'Update PearCal on the other device first. Then make a new link here.' }
  if (/expired/.test(t)) return { title: 'This pairing link has expired', text: 'Make a new one on your other device.' }
  if (/invalid_|wrong_scheme|missing_params/.test(t)) return { title: 'This is not a PearCal pairing link', text: 'Copy it again from your other device.' }
  if (/in progress/.test(t)) return { title: 'PearCal is already pairing', text: 'Cancel that first.' }
  if (/already has calendars/.test(t)) return { title: 'This device already has calendars', text: 'Make the link on this device instead and open it on the other one, or reset PearCal here first.' }
  if (/not ready/.test(t)) return { title: 'PearCal is still starting', text: 'Try again in a moment.' }
  return { title: 'Pairing did not work', text: 'Make a new link and try again.' }
}
