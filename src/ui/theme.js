// PearCal design tokens. Matches the PeerLoom suite (PearList/PearPetal/
// PearCircle/PearGuard): Manrope, [data-theme] CSS variables, the shared
// spacing/radius scales. Body weight 300, headings 400, emphasis 500.
//
// PearCal keeps its own brand hue — a warm gold on warm neutrals — where the
// other apps are green/pink/blue. Only the *structure* is shared; the palette
// is deliberately ours.
//
// The exported colour values are the `var()` strings themselves, so any inline
// style referencing `colors.x` picks up the current theme automatically with no
// re-render: switching themes is one attribute flip on <html>.

import { FONT_CSS } from './fonts.js'

export const FONT = `'Manrope', -apple-system, BlinkMacSystemFont, sans-serif`
export const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace'

export const spacing = { xs: 4, sm: 8, md: 12, base: 16, lg: 20, xl: 24, xxl: 32, xxxl: 48 }
export const radius = { sm: 4, md: 8, lg: 10, xl: 14, sheet: 20, full: 9999 }

const v = (n) => `var(--color-${n})`
export const colors = {
  primary: v('primary'), primaryDark: v('primary-dark'), accent: v('accent'),
  error: v('error'), warn: v('warn'), success: v('success'),
  text: { primary: v('text-primary'), secondary: v('text-secondary'), muted: v('text-muted'), onPrimary: v('text-on-primary') },
  surface: { base: v('surface-base'), card: v('surface-card'), elevated: v('surface-elevated'), input: v('surface-input') },
  border: v('border'), divider: v('divider'),
  // Edges of fields, and switches that are off.
  edge: v('edge'),
  // Tinted washes for selected/active states on the two signal colours.
  accentFaint: v('accent-faint'), destructiveFaint: v('destructive-faint'),
}

// Dark is the default (plain :root), matching the suite.
//
// Every text color here reads at 4.5:1 or more on every surface of its theme, and
// `edge` stands out at 3:1 or more. `text-on-primary` is for letters on a filled
// button, also a red one: white in light mode, dark in dark mode.
const THEME_VARS = `
:root, :root[data-theme="dark"] {
  --color-primary:#C8922A; --color-primary-dark:#A5761F; --color-accent:var(--color-primary);
  --color-error:#CC726D; --color-warn:#E5864A; --color-success:#5DBF8A;
  --color-text-primary:#F2EFE8; --color-text-secondary:#B8B2A6; --color-text-muted:#9E988C; --color-text-on-primary:#1A1916;
  --color-surface-base:#0E0D0C; --color-surface-card:#1A1916; --color-surface-elevated:#252220; --color-surface-input:#0E0D0C;
  --color-border:#2C2A26; --color-divider:#232120; --color-edge:#746D64;
  --color-accent-faint:rgba(200,146,42,0.12); --color-destructive-faint:rgba(204,114,109,0.12);
}
:root[data-theme="light"] {
  --color-primary:#8A6219; --color-primary-dark:#6F4F14; --color-accent:var(--color-primary);
  --color-error:#B3443E; --color-warn:#9C581C; --color-success:#367451;
  --color-text-primary:#1A1916; --color-text-secondary:#55514A; --color-text-muted:#6E6A5E; --color-text-on-primary:#FFFFFF;
  --color-surface-base:#F7F5F0; --color-surface-card:#FFFFFF; --color-surface-elevated:#EFECE4; --color-surface-input:#F7F5F0;
  --color-border:#E5E1D8; --color-divider:#EDEAE3; --color-edge:#8F856D;
  --color-accent-faint:rgba(138,98,25,0.10); --color-destructive-faint:rgba(179,68,62,0.08);
}
/* Pre-suite names, kept as aliases of the tokens above so the ~7k lines of
   App.jsx that still say var(--color-bg) keep working while call sites migrate.
   One source of truth: edit the block above, never these. */
:root {
  --color-bg:var(--color-surface-base);
  --color-surface:var(--color-surface-card);
  --color-text:var(--color-text-primary);
  --color-muted:var(--color-text-muted);
  --color-destructive:var(--color-error);
}`

const SCALES = `
:root {
  --space-xs:4px; --space-sm:8px; --space-md:12px; --space-base:16px;
  --space-lg:20px; --space-xl:24px; --space-xxl:32px; --space-xxxl:48px;
  --radius-sm:4px; --radius-md:8px; --radius-lg:10px; --radius-xl:14px;
  --radius-sheet:20px; --radius-full:9999px;
  --font-sans:${FONT};
  --duration-fast:120ms; --duration-normal:200ms; --duration-slow:280ms;
  --easing:cubic-bezier(0.2, 0, 0, 1);
  --safe-area-top:env(safe-area-inset-top, 0px);
  --safe-area-bottom:env(safe-area-inset-bottom, 0px);
}`

const RESET = `
*, *::before, *::after { box-sizing: border-box; }
* { -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; -webkit-overflow-scrolling: touch; }
html, body, #root { height: 100%; margin: 0; background: var(--color-surface-base); }
/* Body owns the family and the 400 weight, so text nodes inherit it instead of
   each re-declaring it inline. Headings step up to 500, emphasis to 600; fonts.js
   ships 300-600. PearCal moved off the suite's lighter 300 body on 2026-12-15
   (TODO #199): the thin text read washed out next to other calendar apps. */
body {
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  font-weight: 400;
  -webkit-font-smoothing: antialiased;
}
input, textarea { -webkit-user-select: text; user-select: text; }
input, textarea, select, button { font-family: var(--font-sans); }
input, textarea { font-size: 16px; font-weight: 400; }  /* 16px is the iOS "don't zoom on focus" floor */
button { transition: transform var(--duration-fast) var(--easing); }
button:active { transform: scale(0.97); }
/* A button takes taps on at least 44 by 44 px, also when it looks smaller. */
button { position: relative; }
button::after { content: ''; position: absolute; left: 50%; top: 50%; width: max(100%, 44px); height: max(100%, 44px); transform: translate(-50%, -50%); }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 1ms !important; transition-duration: 1ms !important; } }
input:focus, textarea:focus { border-color: var(--color-primary) !important; }
@keyframes pearFadeUp { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes pearFadeIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes pearPopIn { from { opacity: 0; transform: scale(0.96); } to { opacity: 1; transform: scale(1); } }
@keyframes pearFadeOut { from { opacity: 1; } to { opacity: 0; } }
@keyframes pearPulse { 0%, 100% { opacity: 0.3; } 50% { opacity: 0.7; } }
@keyframes pearShake { 0%, 100% { transform: translateX(0); } 20%, 60% { transform: translateX(-4px); } 40%, 80% { transform: translateX(4px); } }
@keyframes pearSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@keyframes pearSlideInRight { from { opacity: 0; transform: translateX(32px) } to { opacity: 1; transform: translateX(0) } }
@keyframes pearSlideInLeft { from { opacity: 0; transform: translateX(-32px) } to { opacity: 1; transform: translateX(0) } }
@keyframes pearSkeletonPulse { 0%, 100% { opacity: 0.4 } 50% { opacity: 0.8 } }
`

export function injectGlobalStyles () {
  if (typeof document === 'undefined') return
  if (document.getElementById('pear-styles')) return
  const el = document.createElement('style')
  el.id = 'pear-styles'
  el.textContent = FONT_CSS + THEME_VARS + SCALES + RESET
  document.head.appendChild(el)
}

// `vars` are the CSS variables of a chosen color; '' goes back to the ones above.
export function setTheme (mode, vars = {}) {
  if (typeof document === 'undefined') return
  const m = mode === 'light' ? 'light' : 'dark'
  for (const [k, val] of Object.entries(vars)) document.documentElement.style.setProperty(k, val)
  document.documentElement.setAttribute('data-theme', m)
  document.documentElement.style.colorScheme = m
}
