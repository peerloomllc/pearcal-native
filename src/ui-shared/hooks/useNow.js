import { useEffect, useState } from 'react'

// The current time, updated twice a minute so the current time line moves.
export function useNow () {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30 * 1000)
    return () => clearInterval(t)
  }, [])
  return now
}
