import { useRef } from 'react'
import { useWindowKeys, windowProps } from '../../ui-shared/index.js'

// Which events of a series an edit or a delete applies to.
export function ScopePrompt ({ tokens, title, danger = false, onChoose, onCancel }) {
  const box = useRef(null)
  useWindowKeys(box, onCancel)
  const btn = { padding: '9px 12px', borderRadius: 5, cursor: 'pointer', fontSize: 13, fontFamily: tokens.font,
    background: tokens.bg, color: danger ? tokens.error : tokens.text, border: `1px solid ${tokens.border}` }
  return (
    <div onClick={onCancel}
         style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 110,
                  display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div ref={box} {...windowProps(title)} onClick={e => e.stopPropagation()}
           style={{ outline: 'none', background: tokens.surface, border: `1px solid ${tokens.border}`, color: tokens.text,
                    borderRadius: 10, padding: 20, width: 320, maxWidth: '90vw', textAlign: 'center',
                    boxShadow: '0 12px 40px rgba(0,0,0,0.5)' }}>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>{title}</div>
        <div style={{ fontSize: 12, color: tokens.muted, marginBottom: 14 }}>
          This is a repeating event.
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[['one', 'This event only'], ['future', 'This and following events'], ['all', 'All events in the series']].map(([s, lbl]) => (
            <button key={s} onClick={() => onChoose(s)} style={btn}>{lbl}</button>
          ))}
          <button onClick={onCancel}
                  style={{ ...btn, color: tokens.text, marginTop: 4 }}>Cancel</button>
        </div>
      </div>
    </div>
  )
}
