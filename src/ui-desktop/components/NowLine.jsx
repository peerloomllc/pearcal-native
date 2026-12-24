// The current time line in DayView and WeekView. Draws nothing unless `day` is
// today.

import { useNow } from '../../ui-shared/hooks/useNow.js'

export function NowLine ({ day, hourHeight }) {
  const now = useNow()
  const today = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0')
  if (day !== today) return null
  return (
    <div data-now-line style={{
      position: 'absolute', left: 0, right: 0, top: (now.getHours() + now.getMinutes() / 60) * hourHeight,
      height: 2, background: '#ef4444', borderRadius: 1, zIndex: 20, pointerEvents: 'none',
    }}>
      <div style={{ position: 'absolute', left: -4, top: -3, width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} />
    </div>
  )
}
