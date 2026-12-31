// The app's main color and background, chosen per device in `profile.accent`
// and `profile.background` (TODO #247, proposals/2026-12-24-app-colors.md).
// Gold and Warm are the normal look: the colors in src/ui/theme.js and the
// desktop's token lists. A missing or unknown name means those.

// Light mode has white letters on `light`, dark mode has dark letters on `dark`.
// Both are readable as text too, on every background below.
export const ACCENTS = [
  { value: 'gold',   label: 'Gold',   dark: '#C8922A', light: '#8A6219' },
  { value: 'orange', label: 'Orange', dark: '#E97F44', light: '#A94D0C' },
  { value: 'pink',   label: 'Pink',   dark: '#EB759E', light: '#AE426A' },
  { value: 'purple', label: 'Purple', dark: '#AF89EF', light: '#7C51BC' },
  { value: 'blue',   label: 'Blue',   dark: '#5C9DF0', light: '#2E69B3' },
  { value: 'teal',   label: 'Teal',   dark: '#20ADAD', light: '#0D7475' },
  { value: 'green',  label: 'Green',  dark: '#55AD6B', light: '#21763C' },
]

export const BACKGROUNDS = [
  { value: 'warm', label: 'Warm' },
  { value: 'cool', label: 'Cool',
    dark:  { base: '#0B0D10', card: '#15181D', elevated: '#1F242B', border: '#272D35', divider: '#1D2228' },
    light: { base: '#F2F5F8', card: '#FFFFFF', elevated: '#E6EBF1', border: '#DAE0E7', divider: '#E6EAEF' } },
  { value: 'plain', label: 'Plain',
    dark:  { base: '#000000', card: '#121212', elevated: '#1E1E1E', border: '#2A2A2A', divider: '#1F1F1F' },
    light: { base: '#FFFFFF', card: '#F5F5F5', elevated: '#EBEBEB', border: '#DDDDDD', divider: '#E8E8E8' } },
]

export function accentOf (profile) {
  return ACCENTS.find(a => a.value === profile?.accent) ?? ACCENTS[0]
}

export function backgroundOf (profile) {
  return BACKGROUNDS.find(b => b.value === profile?.background) ?? BACKGROUNDS[0]
}

// CSS variables for phones. '' leaves the normal value from theme.js.
export function phoneColorVars (profile, isDark) {
  const accent = accentOf(profile)
  const main = accent === ACCENTS[0] ? '' : accent[isDark ? 'dark' : 'light']
  const bg = backgroundOf(profile)[isDark ? 'dark' : 'light']
  return {
    '--color-primary': main,
    // The last two digits are the opacity: 12% and 10%, as in theme.js.
    '--color-accent-faint': main && main + (isDark ? '1F' : '1A'),
    '--color-surface-base': bg?.base ?? '',
    '--color-surface-input': bg?.base ?? '',
    '--color-surface-card': bg?.card ?? '',
    '--color-surface-elevated': bg?.elevated ?? '',
    '--color-border': bg?.border ?? '',
    '--color-divider': bg?.divider ?? '',
  }
}

// What to change in the desktop's tokens. Its light mode is the other way
// round from phones: a white page with tinted panels.
export function desktopColorTokens (profile, isDark) {
  const accent = accentOf(profile)[isDark ? 'dark' : 'light']
  const bg = backgroundOf(profile)[isDark ? 'dark' : 'light']
  if (!bg) return { accent }
  const [page, panel] = isDark ? [bg.base, bg.card] : ['#FFFFFF', bg.base === '#FFFFFF' ? bg.card : bg.base]
  return { accent, bg: page, surface: panel, border: bg.border }
}
