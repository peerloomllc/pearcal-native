// The pairing errors from bare.js in plain words. Takes an Error or the data
// of a pairingFailed event.
export function pairErrorText (e) {
  const t = [e?.reason, e?.message].filter(Boolean).join(' ')
  console.warn('[pair] failed:', t)
  if (/expired/.test(t)) return 'This pairing link has expired. Make a new one on your other device.'
  if (/invalid_|wrong_scheme|missing_params/.test(t)) return 'This is not a PearCal pairing link. Copy it again from your other device.'
  if (/in progress/.test(t)) return 'PearCal is already pairing. Cancel that first.'
  if (/not ready/.test(t)) return 'PearCal is still starting. Try again in a moment.'
  return 'Pairing did not work. Make a new link and try again.'
}
