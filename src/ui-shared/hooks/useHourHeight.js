import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// How tall an hour is drawn in the day and week views (TODO #242). Pinch with
// two fingers, or hold Ctrl (Cmd) and scroll, which is also what a trackpad
// pinch sends. Both views share the zoom, and this device remembers it.
const KEY = 'pearcal:hourZoom'

export function clampZoom (z) {
  return z > 0 ? Math.min(3, Math.max(0.5, z)) : 1
}

function savedZoom () {
  try { return clampZoom(Number(localStorage.getItem(KEY))) } catch { return 1 }
}

// `base` is the height at normal zoom, `scrollRef` the scrolling box, whose
// content must start at midnight.
export function useHourHeight (base, scrollRef) {
  const [zoom, setZoom] = useState(savedZoom)
  const hourH = Math.round(base * zoom)
  const cur = useRef({})
  cur.current.zoom = zoom
  cur.current.hourH = hourH

  // Keep the time under the fingers or the pointer where it is.
  useLayoutEffect(() => {
    const { hold } = cur.current
    cur.current.hold = null
    if (hold) scrollRef.current.scrollTop = hold.hour * hourH - hold.y
  }, [zoom])

  useEffect(() => { try { localStorage.setItem(KEY, String(zoom)) } catch {} }, [zoom])

  // On the document and always there: iOS only lets a listener that existed
  // before the touch stop the scrolling, and the week view replaces its
  // scrolling box when the week changes.
  useEffect(() => {
    let pinch = null
    let swallow = false // until every finger of a pinch is up
    const inside = t => !!scrollRef.current?.contains(t.target)
    const yOf = clientY => clientY - scrollRef.current.getBoundingClientRect().top
    const hourAt = y => (scrollRef.current.scrollTop + y) / cur.current.hourH
    const read = ([a, b]) => ({
      dist: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
      y: yOf((a.clientY + b.clientY) / 2),
    })
    const apply = (z, hour, y) => {
      cur.current.hold = { hour, y }
      setZoom(clampZoom(z))
    }
    const start = e => {
      // Zoomed in, a pinch belongs to the page, or there would be no way back out.
      if (e.touches.length !== 2 || window.visualViewport?.scale > 1.01 || !inside(e.touches[0]) || !inside(e.touches[1])) { pinch = null; return }
      if (e.cancelable) e.preventDefault()
      const { dist, y } = read(e.touches)
      pinch = { dist, hour: hourAt(y), zoom: cur.current.zoom }
      swallow = true
    }
    const move = e => {
      if (!pinch) return
      if (e.cancelable) e.preventDefault()
      const { dist, y } = read(e.touches)
      apply(pinch.zoom * dist / pinch.dist, pinch.hour, y)
    }
    // Capture phase, so a pinch does not also swipe to another day or week.
    const end = e => {
      pinch = null
      if (swallow) e.stopPropagation()
      if (e.touches.length === 0) swallow = false
    }
    const wheel = e => {
      if (!(e.ctrlKey || e.metaKey) || !inside(e)) return
      e.preventDefault()
      const y = yOf(e.clientY)
      const step = Math.max(-20, Math.min(20, e.deltaY))
      apply(cur.current.zoom * Math.exp(-step / 100), hourAt(y), y)
    }
    const active = { passive: false }
    document.addEventListener('touchstart', start, active)
    document.addEventListener('touchmove', move, active)
    document.addEventListener('touchend', end, true)
    document.addEventListener('touchcancel', end, true)
    document.addEventListener('wheel', wheel, active)
    return () => {
      document.removeEventListener('touchstart', start, active)
      document.removeEventListener('touchmove', move, active)
      document.removeEventListener('touchend', end, true)
      document.removeEventListener('touchcancel', end, true)
      document.removeEventListener('wheel', wheel, active)
    }
  }, [])

  return hourH
}
