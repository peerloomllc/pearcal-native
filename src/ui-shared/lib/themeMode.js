// TODO #196 - Auto (follow system), Dark or Light theme preference.
// Stored per device on profile.themeMode (profile syncs just name and avatar).
// Existing installs only carry boolean profile.dark: false -> 'light',
// true/unset -> 'dark'.
export const THEME_MODES = [
  { value: 'auto',  label: 'Auto' },
  { value: 'dark',  label: 'Dark' },
  { value: 'light', label: 'Light' },
]

const VALID_MODES = new Set(THEME_MODES.map(m => m.value))

export function themeModeFromProfile (profile) {
  const m = profile?.themeMode
  if (typeof m === 'string' && VALID_MODES.has(m)) return m
  if (profile?.dark === false) return 'light'
  return 'dark'
}

export function resolveIsDark (mode, systemDark) {
  if (mode === 'auto') return !!systemDark
  return mode !== 'light'
}

export function readSystemDark () {
  try {
    const s = typeof window !== 'undefined' ? window.__pearColorScheme : null
    if (s === 'dark' || s === 'light') return s === 'dark'
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches
    }
  } catch {}
  return true
}

export function subscribeSystemDark (cb) {
  const cleanups = []
  try {
    if (typeof window !== 'undefined') {
      const onShell = () => {
        const s = window.__pearColorScheme
        if (s === 'dark' || s === 'light') cb(s === 'dark')
      }
      window.addEventListener('pearcolorscheme', onShell)
      cleanups.push(() => window.removeEventListener('pearcolorscheme', onShell))
    }
  } catch {}
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      const onMedia = () => {
        // Prefer the RN shell's injected scheme on Android where WebView
        // prefers-color-scheme can lag or ignore OS night mode.
        const s = window.__pearColorScheme
        if (s === 'dark' || s === 'light') return
        cb(!!mq.matches)
      }
      if (mq.addEventListener) mq.addEventListener('change', onMedia)
      else if (mq.addListener) mq.addListener(onMedia)
      cleanups.push(() => {
        if (mq.removeEventListener) mq.removeEventListener('change', onMedia)
        else if (mq.removeListener) mq.removeListener(onMedia)
      })
    }
  } catch {}
  return () => { for (const fn of cleanups) fn() }
}
