// TODO #194 - default calendar view on startup (month, week or day).
// Stored on this device's profile only (profile syncs just name and avatar).
// Unset or unknown values fall back to the platform default (month on phone,
// day on desktop).
export const STARTUP_VIEWS = [
  { value: 'month', label: 'Month' },
  { value: 'week',  label: 'Week' },
  { value: 'day',   label: 'Day' },
]

const VALID_VIEWS = new Set(STARTUP_VIEWS.map(v => v.value))

export function defaultStartupView (profile, fallback = 'month') {
  const v = profile?.defaultView
  if (typeof v === 'string' && VALID_VIEWS.has(v)) return v
  return VALID_VIEWS.has(fallback) ? fallback : 'month'
}
