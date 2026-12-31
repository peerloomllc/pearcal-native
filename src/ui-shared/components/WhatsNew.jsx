// What's new (../proposals/2026-12-22-whats-new.md in the suite folder): the
// notes since the last version this device saw, once after an update, and every
// version from About. whats-new.json is written by scripts/release.sh,
// lib/whatsNew.js decides what to show. The version seen stays on this device:
// the profile is shared with linked devices, which update on their own.

import { useEffect } from 'react'
import { whatsNew, boldParts } from '../lib/whatsNew.js'
import RELEASE_NOTES from '../../../whats-new.json'

const KEY = 'pearcal:whatsNewSeen'

// The sections to show after an update, or null. used: whether this device was
// set up before now.
export function readWhatsNew (version, used) {
  try {
    const seen = localStorage.getItem(KEY)
    const next = whatsNew(RELEASE_NOTES, { version, seen, used })
    if (!next.sections && next.seen) localStorage.setItem(KEY, next.seen)
    return next.sections
  } catch { return null }
}

function Sections ({ tokens, sections }) {
  return sections.map((s) => (
    <div key={s.title}>
      <div style={{ fontSize: 14, fontWeight: 500, color: tokens.accent, textAlign: 'center', margin: '14px 0 6px' }}>{s.title}</div>
      <ul style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: 1.5, color: tokens.muted }}>
        {s.items.map((item, i) => (
          <li key={i} style={{ marginBottom: 8 }}>
            {boldParts(item).map((p, j) => (p.bold ? <b key={j} style={{ fontWeight: 600, color: tokens.text }}>{p.text}</b> : p.text))}
          </li>
        ))}
      </ul>
    </div>
  ))
}

// Without sections: every version, for About.
export function WhatsNew ({ tokens, version, sections, onClose }) {
  // Seen once it is on screen.
  useEffect(() => { try { localStorage.setItem(KEY, version) } catch {} }, [])
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  return (
    <div onClick={(e) => { e.stopPropagation(); onClose() }} style={{
      position: 'fixed', inset: 0, zIndex: 490, background: 'rgba(0,0,0,0.6)', padding: 24, boxSizing: 'border-box',
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: tokens.font,
    }}>
      <div role="dialog" aria-label="What's new in PearCal" onClick={(e) => e.stopPropagation()} style={{
        background: tokens.surface, color: tokens.text, border: `1px solid ${tokens.border}`, borderRadius: 16,
        width: '100%', maxWidth: 420, maxHeight: '80vh', padding: 20, boxSizing: 'border-box',
        display: 'flex', flexDirection: 'column',
      }}>
        <div style={{ fontSize: 18, fontWeight: 600, textAlign: 'center' }}>What's new in PearCal</div>
        <div style={{ overflowY: 'auto', minHeight: 0 }}>
          {sections
            ? <Sections tokens={tokens} sections={sections} />
            : RELEASE_NOTES.map((e) => (
              <div key={e.version} style={{ marginTop: 18 }}>
                <div style={{ fontSize: 16, fontWeight: 600, textAlign: 'center' }}>{e.version}</div>
                <Sections tokens={tokens} sections={e.sections} />
              </div>
            ))}
        </div>
        <button onClick={onClose} style={{
          flex: 'none', marginTop: 14, padding: 12, fontSize: 15, fontWeight: 500, fontFamily: 'inherit',
          border: 'none', borderRadius: 10, background: tokens.accent, color: tokens.bg, cursor: 'pointer',
        }}>OK</button>
      </div>
    </div>
  )
}
