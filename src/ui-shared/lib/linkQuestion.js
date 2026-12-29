// Links that act on this device: what to ask first, and what an event may open.

export function isPairLink (url) {
  return /^(pearcal:\/\/pair|pear:\/\/pearcal\/pair)(?=[?/#]|$)/i.test((url ?? '').trim())
}

// Asked before every device link, also a scanned or pasted one.
export function linkQuestion (device) {
  return {
    title: `Link this ${device} to another device?`,
    text: 'Only continue if you made this link yourself on your own device. The two will then share everything in PearCal.',
    confirmLabel: 'Link',
    focusCancel: true,
  }
}

// The web page a link in an event opens, or null: events open nothing else.
export function webLink (text) {
  const url = (text ?? '').trim()
  return /^https?:\/\//i.test(url) ? url : null
}
