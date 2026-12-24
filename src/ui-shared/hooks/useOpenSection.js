import { useState } from 'react'

const KEY = 'pearcal:settingsOpen'

// Which section of Settings is unfolded: one at a time, as in the other
// PeerLoom apps. This device remembers it. `first` is the one open the first
// time. Returns section(id) => { open, onToggle }.
export function useOpenSection (first) {
  const [openId, setOpenId] = useState(() => {
    try { return localStorage.getItem(KEY) ?? first } catch { return first }
  })
  return id => ({
    open: openId === id,
    onToggle: () => {
      const next = openId === id ? '' : id
      setOpenId(next)
      try { localStorage.setItem(KEY, next) } catch {}
    },
  })
}
