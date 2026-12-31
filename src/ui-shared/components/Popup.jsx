import { useRef, useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useWindowKeys, windowProps } from '../hooks/useWindowKeys.js'

// The one kind of pop-up for questions, results and errors, on phone and desktop
// (DESIGN-RULES.md, 9 and 10): a centered card with a title, centered text and one
// button, or two of equal size with Cancel on the left. While busy it has none.
// tokens: { text, bg, surface, border, accent, muted, error, font }.
export function Popup ({ tokens, icon, title, text, error = false, busy = false, wide = false, confirmLabel, canConfirm = true, danger = false,
  onConfirm, onClose, closeLabel = onConfirm ? 'Cancel' : 'OK', haptic = 'medium', children }) {
  const box = useRef(null)
  useWindowKeys(box, () => { if (!busy) onClose?.() })
  const button = { flex: 1, minHeight: 44, padding: '8px 12px', fontSize: 14, fontWeight: 500, borderRadius: 10, cursor: 'pointer', fontFamily: tokens.font }
  const main = { ...button, border: `1px solid ${danger ? tokens.error : tokens.accent}`, background: danger ? tokens.error : tokens.accent, color: tokens.bg }
  return createPortal(
    <div data-popup-back onClick={e => e.stopPropagation()} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.55)', padding: 24, boxSizing: 'border-box',
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: tokens.font, animation: 'pearFadeIn 180ms ease' }}>
      <div ref={box} {...windowProps(title)} role={error ? 'alertdialog' : 'dialog'}
        onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget && !busy && closeLabel === 'OK' && !onConfirm) onClose?.() }} style={{
        background: tokens.surface, color: tokens.text, border: `1px solid ${tokens.border}`, borderRadius: 14, padding: 20, boxSizing: 'border-box', outline: 'none',
        width: '100%', maxWidth: wide ? 460 : 400, maxHeight: '100%', overflowY: 'auto', textAlign: 'center', animation: 'pearPopIn 200ms ease' }}>
        {icon && <div aria-hidden="true" style={{ marginBottom: 10 }}>{icon}</div>}
        <div style={{ fontSize: 17, fontWeight: 600, overflowWrap: 'anywhere' }}>{title}</div>
        {text && <div style={{ fontSize: 14, color: tokens.muted, lineHeight: 1.5, marginTop: 8, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{text}</div>}
        {children}
        {!busy && onClose && (
          <div style={{ marginTop: 18, display: 'flex', gap: 10 }}>
            <button onClick={onClose} style={onConfirm ? { ...button, border: `1px solid ${tokens.border}`, background: 'transparent', color: tokens.text } : main}>{closeLabel}</button>
            {onConfirm && <button data-haptic={haptic} disabled={!canConfirm} onClick={onConfirm} style={{ ...main, opacity: canConfirm ? 1 : 0.5 }}>{confirmLabel}</button>}
          </div>
        )}
      </div>
    </div>, document.body)
}

// Questions and errors from anywhere in the desktop app: await ask({ title, text,
// confirmLabel, danger }) is true or false, tell({ title, text }) shows an error.
let show = null
export const ask = question => new Promise(resolve => show({ ...question, resolve }))
export const tell = message => ask({ ...message, error: true })
export function PopupHost ({ tokens }) {
  const [now, setNow] = useState([])
  useEffect(() => { show = q => setNow(list => [...list, q]); return () => { show = null } }, [])
  if (!now.length) return null
  const { resolve, ...props } = now[0]
  const answer = yes => { setNow(list => list.slice(1)); resolve(yes) }
  return <Popup key={props.title} tokens={tokens} {...props} onConfirm={props.confirmLabel ? () => answer(true) : undefined} onClose={() => answer(false)} />
}
