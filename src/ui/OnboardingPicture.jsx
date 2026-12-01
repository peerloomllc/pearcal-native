// The picture on the onboarding "No servers. No accounts." slide (mockup
// approved by Tim 2026-12-01: https://claude.ai/artifact/4zjnUAhJLAoYWLXNjS26YP).
// An event added on one phone appears on the group's phones with no server in
// between. Theme variables, so light and dark both work; the keyframes are
// injected once and stand still under Reduce motion.

const P = 'var(--color-primary)'
const CARD = 'var(--color-surface-card)'
const BASE = 'var(--color-surface-base)'
const ELEV = 'var(--color-surface-elevated)'
const BORDER = 'var(--color-border)'
const TRACK = 'var(--color-track)'
const T2 = 'var(--color-text-secondary)'
const MUTED = 'var(--color-text-muted)'
const ERROR = 'var(--color-error)'

const CSS = `
.pkpic { display: block; width: 100%; max-width: 342px; height: auto; }
.pkpic-ev { transform-box: fill-box; transform-origin: center; animation: pkpic-ev 5s ease-out infinite; }
.pkpic-ev2 { transform-box: fill-box; transform-origin: center; animation: pkpic-ev2 5s ease-out infinite; }
.pkpic-go { animation: pkpic-go 5s ease-in-out infinite; }
.pkpic-go2 { animation: pkpic-go2 5s ease-in-out infinite; }
@keyframes pkpic-ev { 0%, 15% { transform: scale(0); opacity: 0; } 25% { transform: scale(1.1); opacity: 1; } 30%, 100% { transform: scale(1); opacity: 1; } }
@keyframes pkpic-ev2 { 0%, 45% { transform: scale(0); opacity: 0; } 55% { transform: scale(1.1); opacity: 1; } 60%, 100% { transform: scale(1); opacity: 1; } }
@keyframes pkpic-go { 0%, 3% { transform: translateX(0); opacity: 0; } 6% { opacity: 1; } 15% { transform: translateX(38px); opacity: 1; } 18%, 100% { transform: translateX(38px); opacity: 0; } }
@keyframes pkpic-go2 { 0%, 33% { transform: translateX(0); opacity: 0; } 36% { opacity: 1; } 45% { transform: translateX(38px); opacity: 1; } 48%, 100% { transform: translateX(38px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .pkpic-ev, .pkpic-ev2, .pkpic-go, .pkpic-go2 { animation: none; }
  .pkpic-go, .pkpic-go2 { opacity: 0; }
}
`

if (typeof document !== 'undefined' && !document.getElementById('pearcal-onboarding-picture')) {
  const styleEl = document.createElement('style')
  styleEl.id = 'pearcal-onboarding-picture'
  styleEl.textContent = CSS
  document.head.appendChild(styleEl)
}

function Phone ({ x, eventClass }) {
  const cells = []
  for (const y of [94, 112]) for (const dx of [8, 29, 50]) cells.push(<rect key={y + '-' + dx} x={x + dx} y={y} width='16' height='14' rx='2' style={{ fill: BORDER }} />)
  return (
    <g>
      <rect x={x} y='60' width='74' height='122' rx='12' style={{ fill: BASE, stroke: P }} strokeWidth='2' />
      <rect x={x + 8} y='80' width='58' height='8' rx='2' style={{ fill: ELEV }} />
      {cells}
      <rect className={eventClass} x={x + 8} y='136' width='58' height='12' rx='3' style={{ fill: P }} />
    </g>
  )
}

export function NoServersPicture () {
  const label = { fill: T2, fontSize: 11, fontFamily: 'inherit' }
  return (
    <svg className='pkpic' viewBox='0 0 342 200' role='img' aria-label='An event added on one phone appears on the other phones straight away, with no server in between'>
      <rect width='342' height='200' rx='16' style={{ fill: CARD }} />
      <g opacity='.6'>
        <path d='M150 22 a12 12 0 0 1 22 -5 a10 10 0 0 1 17 7 a9 9 0 0 1 -2 18 h-36 a10 10 0 0 1 -1 -20 z' fill='none' style={{ stroke: MUTED }} strokeWidth='2' />
        <line x1='148' y1='18' x2='194' y2='46' style={{ stroke: ERROR }} strokeWidth='2.5' strokeLinecap='round' />
      </g>
      <Phone x={20} eventClass='' />
      <Phone x={134} eventClass='pkpic-ev' />
      <Phone x={248} eventClass='pkpic-ev2' />
      <line x1='96' y1='142' x2='132' y2='142' style={{ stroke: TRACK }} strokeWidth='2' strokeDasharray='3 5' />
      <line x1='210' y1='142' x2='246' y2='142' style={{ stroke: TRACK }} strokeWidth='2' strokeDasharray='3 5' />
      <circle className='pkpic-go' cx='94' cy='142' r='5' style={{ fill: P }} />
      <circle className='pkpic-go2' cx='208' cy='142' r='5' style={{ fill: P }} />
      <text x='57' y='196' textAnchor='middle' style={label}>You add it</text>
      <text x='228' y='196' textAnchor='middle' style={label}>Your group sees it</text>
    </svg>
  )
}
