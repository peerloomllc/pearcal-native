import { useEffect } from 'react'

// A pairing problem, over whatever asked for the pairing.
export function PairErrorModal ({ tokens, error, onClose }) {
  useEffect(() => {
    // Before the window behind it, which closes on Escape too.
    function onKey (e) { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  return (
    <div role="alertdialog" aria-label={error.title} onClick={e => { e.stopPropagation(); onClose() }} style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200,
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: tokens.font,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: tokens.surface, border: `1px solid ${tokens.border}`,
        borderRadius: 10, padding: 24, width: 340, maxWidth: '92vw', boxSizing: 'border-box',
        boxShadow: '0 12px 40px rgba(0,0,0,0.5)', textAlign: 'center',
      }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: tokens.text, marginBottom: 8 }}>{error.title}</div>
        <div style={{ fontSize: 13, color: tokens.muted, lineHeight: 1.5, marginBottom: 18 }}>{error.text}</div>
        <button autoFocus onClick={onClose} style={{
          padding: '7px 14px', fontSize: 13, fontWeight: 500, minWidth: 140, borderRadius: 5, cursor: 'pointer',
          fontFamily: tokens.font, border: `1px solid ${tokens.accent}`, background: tokens.accent, color: tokens.bg,
        }}>OK</button>
      </div>
    </div>
  )
}
