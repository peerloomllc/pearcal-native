// The current time line in DayView and WeekView. Draws nothing unless `day` is
// today.

import { useNow } from '../../ui-shared/hooks/useNow.js'

export function localDate (d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

// Where a view scrolls to when it opens: an hour above the line, or 7:00 when
// today is not in view.
export function openingScrollTop (showsToday, hourHeight) {
  return (showsToday ? Math.max(0, new Date().getHours() - 1) : 7) * hourHeight
}

export function NowLine ({ day, hourHeight }) {
  const now = useNow()
  if (day !== localDate(now)) return null
  return (
    <div data-now-line style={{
      position: 'absolute', left: 0, right: 0, top: (now.getHours() + now.getMinutes() / 60) * hourHeight,
      height: 2, background: '#ef4444', borderRadius: 1, zIndex: 20, pointerEvents: 'none',
    }}>
      <div style={{ position: 'absolute', left: -4, top: -3, width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} />
    </div>
  )
}
